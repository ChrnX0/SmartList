// Quais grupos de cada lista a pessoa deixou fechados neste aparelho.
import { resumo } from '../dominio/ver'; // o que é da empresa não fica no aparelho depois que a pessoa sai
import { auth } from './firebase';

const chaveDe = (listaId: string) => `smartlist:grupos:${auth.currentUser?.uid ?? ''}:${listaId}`;

function ler(listaId: string): string[] {
  try {
    const lidos: unknown = JSON.parse(localStorage.getItem(chaveDe(listaId)) ?? '[]');
    return Array.isArray(lidos) ? lidos as string[] : [];
  } catch { return []; }
}

/** Diz, pela `chave` do grupo, se ele estava fechado. */
export function gruposFechados(listaId: string): (chave: string) => boolean {
  const fechados = new Set(ler(listaId));
  return (chave) => fechados.has(resumo(chave));
}

export function lembrarGrupo(listaId: string, chave: string, aberto: boolean): void {
  const outros = ler(listaId).filter((c) => c !== resumo(chave));
  const fechados = aberto ? outros : [...outros, resumo(chave)];
  try {
    if (fechados.length > 0) localStorage.setItem(chaveDe(listaId), JSON.stringify(fechados));
    else localStorage.removeItem(chaveDe(listaId));
  } catch { /* na próxima vez começa aberto */ }
}
