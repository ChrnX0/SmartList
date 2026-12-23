import { useEffect, useRef, type FocusEvent, type RefObject } from 'react';

const LINHAS = '[data-item], [data-outro]'; // em aberto; concluída ou excluída
/** Quanto esperar o item reaparecer depois de "Desfazer" ou "Restaurar" antes de desistir e ir ao título. */
const ESPERA = 1500;

const idDe = (l: HTMLElement) => l.dataset.item ?? l.dataset.outro!;
const naVista = (l: HTMLElement) => !l.closest('[inert]');
const irAoTitulo = (opcoes?: FocusOptions) => document.getElementById('titulo')?.focus(opcoes);
/** O nome, e não o ✓: apertar Enter de novo por engano só abre a folha. */
const focar = (l: HTMLElement, opcoes?: FocusOptions) => (l.querySelector<HTMLElement>('[data-foco]') ?? l.querySelector<HTMLElement>('button'))?.focus(opcoes);

/**
 * Quando a linha em que está o foco sai da tela, por quem usa ou por outra pessoa, leva o foco à linha seguinte, à anterior ou
 * ao título. Sem isto, o teclado e o leitor de tela voltariam ao começo da página a cada baixa. A linha `inert` conta como fora.
 * `rolar`: se a página acompanha o foco. Com o dedo, não: a lista andaria debaixo dele.
 */
export function useFocoNaLista(raiz: RefObject<HTMLElement | null>, rolar: () => boolean) {
  const lugar = useRef<{ linha: HTMLElement; id: string; vizinhos: string[]; aberta: boolean } | null>(null);
  const destino = useRef<{ id: string; de: Element | null } | null>(null);
  const relogio = useRef<ReturnType<typeof setTimeout>>(undefined);

  function anotar() {
    const foco = document.activeElement;
    if (!foco || foco === document.body || foco.closest('dialog')) return; // a folha devolve o foco à linha ao fechar
    const linha = foco.closest<HTMLElement>(LINHAS);
    if (!linha) { lugar.current = null; return; }
    const aberta = linha.dataset.item !== undefined;
    const iguais = [...raiz.current!.querySelectorAll<HTMLElement>(aberta ? '[data-item]' : '[data-outro]')].filter(naVista).map(idDe);
    const aqui = iguais.indexOf(idDe(linha));
    lugar.current = { linha, id: idDe(linha), aberta, vizinhos: [...iguais.slice(aqui + 1), ...iguais.slice(0, aqui).reverse()] };
  }

  useEffect(() => {
    if (document.querySelector('dialog[open]')) return;
    const foco = document.activeElement;
    const perdido = !foco || foco === document.body || !!foco.closest('li[inert]');
    const linhas = (tipo: string) => [...raiz.current!.querySelectorAll<HTMLElement>(tipo)];
    if (destino.current) {
      const { id, de } = destino.current;
      if (!perdido && foco !== de) { destino.current = null; return anotar(); } // a pessoa já foi para outro lugar
      const linha = linhas('[data-item]:not([inert])').find((l) => idDe(l) === id);
      if (!linha) return; // ainda não chegou
      destino.current = null;
      if (naVista(linha)) focar(linha);
      else irAoTitulo();
      return;
    }
    if (!perdido || !lugar.current || (lugar.current.linha.isConnected && !lugar.current.linha.matches('[inert]'))) return anotar();
    const { id, vizinhos, aberta } = lugar.current;
    lugar.current = null;
    const agora = new Map(linhas(aberta ? '[data-item]' : '[data-outro]').filter(naVista).map((l) => [idDe(l), l]));
    const vai = [id, ...vizinhos].find((x) => agora.has(x));
    const opcoes = { preventScroll: !rolar() };
    if (vai) focar(agora.get(vai)!, opcoes);
    else irAoTitulo(opcoes);
  });
  useEffect(() => () => clearTimeout(relogio.current), []);

  return {
    /** Para a raiz da tela. No React, chega também o foco dos avisos e das folhas. */
    aoFocar: (_: FocusEvent) => anotar(),
    /** O item vai aparecer em aberto: o foco vai com ele. Não tira a pessoa de onde ela já estiver. */
    seguir(id: string) {
      const marcado = { id, de: document.activeElement };
      destino.current = marcado;
      clearTimeout(relogio.current);
      relogio.current = setTimeout(() => {
        if (destino.current !== marcado) return;
        destino.current = null;
        if (document.activeElement === document.body) irAoTitulo();
      }, ESPERA);
    },
  };
}
