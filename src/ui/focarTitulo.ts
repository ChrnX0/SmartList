/** O título da tela. No celular, o índice das listas não tem título: vale o nome do app, no alto dele. */
export const titulo = () => document.getElementById('titulo') ?? document.querySelector<HTMLElement>('#lateral .casa');

const ESPERA = 15_000;
let parar = () => {};

/**
 * Leva o foco ao título. Na abertura do app a tela ainda troca ("Procurando sua empresa…", "Carregando as listas…"),
 * e o foco sumiria com a tela que sai: enquanto a pessoa não toca nem digita, ele passa para o título da que entra.
 */
export function focarTitulo() {
  parar();
  let com = titulo();
  com?.focus();
  const seguir = () => {
    if (com?.isConnected || document.activeElement !== document.body) return;
    com = titulo();
    com?.focus();
  };
  const vigia = new MutationObserver(seguir);
  vigia.observe(document.body, { childList: true, subtree: true });
  const relogio = setTimeout(() => parar(), ESPERA);
  const gestos = ['pointerdown', 'keydown'] as const;
  parar = () => {
    vigia.disconnect();
    clearTimeout(relogio);
    for (const g of gestos) document.removeEventListener(g, parar, true);
    parar = () => {};
  };
  for (const g of gestos) document.addEventListener(g, parar, true);
}
