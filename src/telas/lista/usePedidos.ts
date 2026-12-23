import { useEffect, useRef, useState } from 'react';
import { somarPedido, type Ref } from '../../dados/itens';
import { situacao } from '../../dominio/item';
import { MAXIMO_MILESIMOS } from '../../dominio/quantidade';
import type { Item } from '../../dominio/tipos';

/** Tempo depois do último toque em [−] ou [+] para gravar: vários toques viram uma mudança só no histórico. */
const ESPERA = 800;

interface Ajuste {
  soma: number; // tocado e ainda não gravado
  /** Gravado, mas a tela ainda não recebeu: vale enquanto `ultimo.id` do item for este. */
  enviado: { soma: number; antes: string } | null;
  relogio: ReturnType<typeof setTimeout> | undefined;
}

/** O pedido depois da soma, sem passar dos limites. Os botões param em 1; quem já está abaixo disso fica como está. */
const somar = (pedida: number, soma: number) =>
  (soma < 0 ? Math.max(Math.min(pedida, 1000), pedida + soma) : Math.min(MAXIMO_MILESIMOS, pedida + soma));

/**
 * Os toques em [−] e [+] que ainda não foram gravados. Guarda a soma, não o número final: se outra pessoa mudar o
 * pedido nesse meio tempo, as duas mudanças valem.
 * `aoConcluir`: a gravação deixou o pedido igual ou menor que o que já saiu. Recebe o item de antes e a soma gravada.
 */
export function usePedidos(ref: Ref, achar: (id: string) => Item | undefined, aoConcluir: (antes: Item, soma: number) => void) {
  const ajustes = useRef(new Map<string, Ajuste>());
  const vistos = useRef(new WeakMap<Item, Item>()); // o mesmo objeto enquanto nada muda, para não redesenhar a linha
  const [, redesenhar] = useState(0);

  /** O item com o pedido que a pessoa espera ver. */
  function comAjuste(i: Item): Item {
    const a = ajustes.current.get(i.id);
    if (!a) return i;
    const pedida = somar(somar(i.pedida, a.enviado?.antes === i.ultimo.id ? a.enviado.soma : 0), a.soma);
    if (pedida === i.pedida) return i;
    const antes = vistos.current.get(i);
    if (antes?.pedida === pedida) return antes;
    const novo = { ...i, pedida };
    vistos.current.set(i, novo);
    return novo;
  }

  /** Grava já o que estiver esperando neste item. Devolve o item como ficou. */
  function gravar(id: string, avisar = true): Item | undefined {
    const i = achar(id);
    const a = ajustes.current.get(id);
    if (!a || !i) {
      clearTimeout(a?.relogio);
      ajustes.current.delete(id); // excluído enquanto isso: não há o que mudar
      return i;
    }
    clearTimeout(a.relogio);
    const base = a.enviado?.antes === i.ultimo.id ? { ...i, pedida: somar(i.pedida, a.enviado.soma) } : i;
    const depois = { ...base, pedida: somar(base.pedida, a.soma) };
    const soma = depois.pedida - base.pedida;
    a.soma = 0;
    if (soma !== 0) {
      somarPedido(ref, base, soma);
      a.enviado = { soma: depois.pedida - i.pedida, antes: i.ultimo.id };
      if (avisar && situacao(depois).concluido && !situacao(base).concluido) aoConcluir(base, soma);
    }
    redesenhar((n) => n + 1);
    return depois;
  }

  function tocar(id: string, passo: 1 | -1) {
    const i = achar(id);
    if (!i) return;
    const a = ajustes.current.get(id) ?? { soma: 0, enviado: null, relogio: undefined };
    ajustes.current.set(id, a);
    const base = somar(i.pedida, a.enviado?.antes === i.ultimo.id ? a.enviado.soma : 0);
    a.soma = somar(somar(base, a.soma), passo * 1000) - base; // toque além do limite não se acumula
    clearTimeout(a.relogio);
    a.relogio = setTimeout(() => ultima.current(id), ESPERA);
    redesenhar((n) => n + 1);
  }

  const ultima = useRef(gravar);
  useEffect(() => { ultima.current = gravar; });
  useEffect(() => {
    const todos = (avisar: boolean) => {
      for (const id of [...ajustes.current.keys()]) {
        // Quem saiu da conta não grava mais; os outros itens ainda precisam da vez deles.
        try { ultima.current(id, avisar); } catch (erro) { console.error(erro); }
      }
    };
    const aoEsconder = () => { if (document.visibilityState === 'hidden') todos(true); };
    const aoFecharPagina = () => todos(true);
    document.addEventListener('visibilitychange', aoEsconder);
    window.addEventListener('pagehide', aoFecharPagina);
    return () => {
      document.removeEventListener('visibilitychange', aoEsconder);
      window.removeEventListener('pagehide', aoFecharPagina);
      todos(false);
    };
  }, []);

  return { comAjuste, gravar, tocar };
}
