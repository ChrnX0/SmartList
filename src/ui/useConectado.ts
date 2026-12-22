import { useSyncExternalStore } from 'react';

function observar(avisar: () => void) {
  window.addEventListener('online', avisar);
  window.addEventListener('offline', avisar);
  return () => {
    window.removeEventListener('online', avisar);
    window.removeEventListener('offline', avisar);
  };
}

/** Diz se o aparelho tem conexão e atualiza a tela quando isso muda. */
export function useConectado(): boolean {
  return useSyncExternalStore(observar, () => navigator.onLine);
}
