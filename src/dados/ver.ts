// Como a pessoa deixou cada lista neste aparelho: filtro, ordem, grupos, tabela ou quadro, e a visão aberta.
import { verDe, type Ver } from '../dominio/ver';
import { auth } from './firebase';

export interface Guardado {
  /** Nulo: como a lista é. Com uma visão aberta, a última cópia dela: a lista abre certa antes de o banco responder. */
  ver: Ver | null;
  visao: string | null; // o código da visão aberta
  mexida: boolean; // a pessoa mudou algo depois de abrir a visão, e ainda não guardou nela
}
const NADA: Guardado = { ver: null, visao: null, mexida: false };

const chaveDe = (listaId: string) => `smartlist:ver:${auth.currentUser?.uid ?? ''}:${listaId}`;

export function lerVer(listaId: string): Guardado {
  try {
    const v = JSON.parse(localStorage.getItem(chaveDe(listaId)) ?? 'null') as (Partial<Guardado> & Partial<Ver>) | null;
    if (!v || typeof v !== 'object' || !v.so) return NADA;
    const visao = typeof v.visao === 'string' ? v.visao : null;
    return { ver: verDe(v), visao, mexida: !!visao && v.mexida === true };
  } catch { return NADA; }
}

export function lembrarVer(listaId: string, { ver, visao, mexida }: Guardado): void {
  try {
    if (!ver) localStorage.removeItem(chaveDe(listaId));
    else localStorage.setItem(chaveDe(listaId), JSON.stringify({ ...ver, ...(visao && { visao, mexida }) }));
  } catch { /* vale até sair da tela */ }
}
