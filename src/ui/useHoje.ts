import { useSyncExternalStore } from 'react';

function observar(avisar: () => void) {
  document.addEventListener('visibilitychange', avisar);
  return () => document.removeEventListener('visibilitychange', avisar);
}

/** O dia de hoje. O app pode ficar aberto de um dia para o outro: ao voltar para ele, as datas da tela se acertam. */
export const useHoje = (): Date => new Date(useSyncExternalStore(observar, () => new Date().toDateString()));
