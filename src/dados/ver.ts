// Como a pessoa deixou cada lista neste aparelho: filtro, ordem, grupos e campos escondidos.
import { TUDO, type Ver } from '../dominio/ver';
import { auth } from './firebase';

const chaveDe = (listaId: string) => `smartlist:ver:${auth.currentUser?.uid ?? ''}:${listaId}`;

export function lerVer(listaId: string): Ver {
  try {
    const v = JSON.parse(localStorage.getItem(chaveDe(listaId)) ?? 'null') as Partial<Ver> | null;
    const textos = (x: unknown) => Array.isArray(x) && x.every((t) => typeof t === 'string');
    if (!v || typeof v.so !== 'object' || !v.so || !Object.values(v.so).every(textos) || !textos(v.esconde) || (v.grupos && !textos(v.grupos))) return TUDO;
    return { ...TUDO, ...v };
  } catch { return TUDO; }
}

export function lembrarVer(listaId: string, ver: Ver): void {
  try {
    if (ver === TUDO) localStorage.removeItem(chaveDe(listaId));
    else localStorage.setItem(chaveDe(listaId), JSON.stringify(ver));
  } catch { /* vale até sair da tela */ }
}
