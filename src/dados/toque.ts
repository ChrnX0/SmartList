// O toque num aviso do celular, que chega do service worker: a lista a abrir. Ver src/sw.ts.
import { useSyncExternalStore } from 'react';

export interface Toque { empresaId: string; listaId: string }

let toque: Toque | null = null;
const observadores = new Set<() => void>();
function mudar(novo: Toque | null) {
  toque = novo;
  observadores.forEach((avisar) => avisar());
}

// Desde a abertura da página, e não só depois de entrar: o toque pode chegar enquanto o app ainda carrega.
navigator.serviceWorker?.addEventListener('message', ({ data }: MessageEvent<{ tipo?: string } & Toque>) => {
  if (data?.tipo === 'abrir-lista') mudar({ empresaId: data.empresaId, listaId: data.listaId });
});

/** Com o app fechado, a empresa vem no endereço. Sai dele logo: a pessoa pode compartilhar ou recarregar a página. */
export function toqueDoEndereco(): void {
  const { pathname, searchParams } = new URL(window.location.href);
  const [, onde, listaId] = pathname.split('/');
  const empresaId = searchParams.get('empresa');
  if (!empresaId || onde !== 'lista' || !listaId) return;
  window.history.replaceState(window.history.state, '', pathname);
  mudar({ empresaId, listaId });
}

export const useToque = (): Toque | null =>
  useSyncExternalStore((avisar) => { observadores.add(avisar); return () => void observadores.delete(avisar); }, () => toque);
export const esquecerToque = (): void => mudar(null);
