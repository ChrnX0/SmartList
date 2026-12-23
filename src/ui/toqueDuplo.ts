import { useLayoutEffect, useRef, type MouseEvent as CliqueReact } from 'react';

const TEMPO = 500;
const PERTO = 48; // px

export interface Ponto { x: number; y: number }
/** Onde foi o toque; nulo se veio do teclado, que não tem segundo toque sem querer. */
export const pontoDe = (e: { detail: number; clientX: number; clientY: number }): Ponto | null => (e.detail === 0 ? null : { x: e.clientX, y: e.clientY });

/**
 * O que foi tocado acabou de dar lugar a outra coisa: por meio segundo, outro toque perto dali não faz nada.
 * Vale também dentro de uma folha. `onde`: só para o que está dentro deste seletor.
 * Devolve como parar antes do prazo.
 */
export function ignorarSegundoToque(ponto: Ponto, onde = '*') {
  const ate = Date.now() + TEMPO;
  // Em `window`, e não no React: precisa chegar antes de qualquer botão, também dos avisos. Sai sozinho no primeiro toque depois do prazo.
  const parar = () => window.removeEventListener('click', ouvir, true);
  const ouvir = (e: MouseEvent) => {
    if (Date.now() >= ate) return parar();
    const alvo = e.target as Element;
    const p = pontoDe(e);
    if (!p || Math.hypot(p.x - ponto.x, p.y - ponto.y) > PERTO || !alvo.closest(onde)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  window.addEventListener('click', ouvir, true);
  return parar;
}

/** Para o `onClick` de quem muda o que está debaixo do dedo, como abrir outra tela: o segundo toque ali não faz nada. */
export function segurarToque(e: CliqueReact): void {
  const ponto = pontoDe(e);
  if (ponto) ignorarSegundoToque(ponto);
}

/**
 * O mesmo para uma tela com folhas: vale quando um toque muda `oQueAparece`. Pelo Esc, ou por outra pessoa, não há segundo
 * toque. O que esta função devolve vai no elemento de fora da tela.
 */
export function useToqueDuplo(oQueAparece: string) {
  const ponto = useRef<Ponto | null>(null);
  useLayoutEffect(() => (ponto.current ? ignorarSegundoToque(ponto.current) : undefined), [oQueAparece]);
  return {
    onClickCapture(e: CliqueReact) {
      ponto.current = pontoDe(e);
      setTimeout(() => { ponto.current = null; }); // o React já terá desenhado a resposta
    },
  };
}
