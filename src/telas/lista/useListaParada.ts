import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { situacao } from '../../dominio/item';
import type { Item } from '../../dominio/tipos';

/** Sem toque na lista por este tempo, as linhas concluídas saem. */
const SOSSEGO = 1000;
/** Depois que a lista anda, um toque já a caminho ainda mira o lugar antigo. */
const A_CAMINHO = 300;
/** O que muda de lugar e faz algo ao ser tocado. */
const MOVEIS = 'li, tr, h2, h3, h4, h5, h6, ul ~ button, a';

/** Item que esta pessoa acabou de concluir e continua no lugar, com a mesma altura. */
export interface Parada {
  item: Item; // como fica depois da mudança
  /** Já tinha saído uma parte: embaixo do nome havia números, e não só a unidade. */
  comecada: boolean;
  altura: number | undefined;
  antes: string[]; // `ultimo.id` de quando a mudança ainda não apareceu
}
const NENHUMA: ReadonlyMap<string, Parada> = new Map();
const topo = (e: Element) => e.getBoundingClientRect().top;

/**
 * A lista não anda debaixo do dedo: quem dá baixa de cima para baixo mira o ✓ seguinte onde ele estava. Então a linha
 * concluída fica no lugar até a pessoa parar de tocar, e aí todas saem juntas.
 */
export function useListaParada(raiz: RefObject<HTMLElement | null>, porId: ReadonlyMap<string, Item>, secao: { concluidos: Item[]; haMais: boolean }) {
  const [paradas, setParadas] = useState(NENHUMA);
  /** A seção Concluídos de quando a primeira linha parou. */
  const [secaoAntes, setSecaoAntes] = useState(secao);
  const vistas = useRef(new Set<string>()); // já apareceram concluídas
  const relogio = useRef<ReturnType<typeof setTimeout>>(undefined);
  const comDedo = useRef(false);
  /** Onde cada coisa estava antes de a lista andar. `item`: quem vai mudar de parte da tela; sem ele, são as linhas paradas. `ate` 0: ainda não andou. */
  const foto = useRef<{ onde: Map<Element, number>; item?: { id: string; lugar: string }; ate: number } | null>(null);

  const lugar = (id: string) => { const i = porId.get(id); return !i || i.excluidoEm ? 'fora' : situacao(i).concluido ? 'concluído' : 'aberto'; };
  function fotografar(id?: string) {
    foto.current = { onde: new Map([...raiz.current!.querySelectorAll(MOVEIS)].map((e) => [e, topo(e)])), item: id === undefined ? undefined : { id, lugar: lugar(id) }, ate: 0 };
  }

  function contar() {
    clearTimeout(relogio.current);
    relogio.current = setTimeout(() => {
      if (comDedo.current) return contar();
      relogio.current = undefined;
      fotografar();
      vistas.current.clear();
      setParadas(NENHUMA);
    }, SOSSEGO);
  }
  const recontar = () => { if (relogio.current !== undefined) contar(); };

  useEffect(() => {
    const soltou = () => { comDedo.current = false; recontar(); };
    window.addEventListener('pointerup', soltou);
    window.addEventListener('pointercancel', soltou);
    return () => {
      window.removeEventListener('pointerup', soltou);
      window.removeEventListener('pointercancel', soltou);
      clearTimeout(relogio.current);
      relogio.current = undefined;
    };
  }, []);

  // O banco manda: desfeita, recusada ou restaurada, a linha volta ao normal ali mesmo.
  useLayoutEffect(() => {
    const voltaram = [...paradas].filter(([id, p]) => {
      const agora = lugar(id);
      if (agora === 'concluído') vistas.current.add(id);
      return agora === 'aberto' && (vistas.current.has(id) || !p.antes.includes(porId.get(id)!.ultimo.id));
    }).map(([id]) => id);
    if (voltaram.length === 0) return;
    voltaram.forEach((id) => vistas.current.delete(id));
    setParadas((m) => new Map([...m].filter(([id]) => !voltaram.includes(id))));
  }, [porId, paradas]);

  useLayoutEffect(() => {
    const f = foto.current;
    if (f && f.ate === 0 && (f.item ? lugar(f.item.id) !== f.item.lugar : paradas.size === 0)) f.ate = Date.now() + A_CAMINHO;
  }, [porId, paradas]);

  return {
    paradas,
    concluidos: paradas.size === 0 ? secao.concluidos : [
      ...secao.concluidos.filter((i) => !paradas.has(i.id)),
      // Com a página cheia, a baixa nova empurra o mais antigo para fora dela.
      ...(secao.haMais ? secaoAntes.concluidos.filter((i) => !porId.has(i.id) && !paradas.has(i.id)) : []),
    ],
    haMais: paradas.size === 0 ? secao.haMais : secaoAntes.haMais,
    /** `item`: como estava na tela; `depois`: já concluído. Chame antes de a tela mudar. */
    parar(item: Item, depois: Item, ...antes: string[]) {
      const linha = [...raiz.current!.querySelectorAll<HTMLElement>('[data-item]')].find((l) => l.dataset.item === item.id);
      if (paradas.size === 0) setSecaoAntes(secao);
      vistas.current.delete(item.id);
      setParadas((m) => new Map(m).set(item.id, { item: depois, comecada: item.baixada > 0, altura: linha?.getBoundingClientRect().height, antes: [item.ultimo.id, ...antes] }));
      contar();
    },
    /** Este item vai trocar de parte da tela na hora, e a lista vai andar. */
    vaiAndar: (id: string) => fotografar(id),
    aoEncostar() { comDedo.current = true; recontar(); },
    /** Todo toque na tela passa por aqui antes de chegar ao botão. */
    aoTocar(e: MouseEvent) {
      comDedo.current = false;
      recontar();
      const f = foto.current;
      const alvo = e.target as Element;
      if (!f || Date.now() >= f.ate || e.detail === 0 || !raiz.current!.contains(alvo) || alvo.closest('dialog')) return;
      const movel = alvo.closest('li, tr') ?? alvo.closest(MOVEIS);
      if (!movel || Math.abs(topo(movel) - (f.onde.get(movel) ?? Infinity)) < 1) return;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}
