const TEMPO = 500;
const PERTO = 48; // px

export interface Ponto { x: number; y: number }
/** Onde foi o toque; nulo se veio do teclado, que não tem segundo toque sem querer. */
export const pontoDe = (e: { detail: number; clientX: number; clientY: number }): Ponto | null => (e.detail === 0 ? null : { x: e.clientX, y: e.clientY });

/**
 * O que foi tocado acabou de dar lugar a outra coisa: por meio segundo, outro toque perto dali não faz nada.
 * Não vale para folhas abertas. `onde`: só para o que está dentro deste seletor.
 */
export function ignorarSegundoToque(ponto: Ponto, onde = '*') {
  const ate = Date.now() + TEMPO;
  // Em `window`, e não no React: precisa chegar antes de qualquer botão, também dos avisos. Sai sozinho no primeiro toque depois do prazo.
  const ouvir = (e: MouseEvent) => {
    if (Date.now() >= ate) return window.removeEventListener('click', ouvir, true);
    const alvo = e.target as Element;
    const p = pontoDe(e);
    if (!p || Math.hypot(p.x - ponto.x, p.y - ponto.y) > PERTO || alvo.closest('dialog') || !alvo.closest(onde)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  window.addEventListener('click', ouvir, true);
}
