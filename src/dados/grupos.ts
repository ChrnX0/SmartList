// Quais grupos de cada lista a pessoa deixou fechados neste aparelho.
import { auth } from './firebase';

const chaveDe = (listaId: string) => `smartlist:grupos:${auth.currentUser?.uid ?? ''}:${listaId}`;

/** Um número curto no lugar do nome do grupo: o que é da empresa não fica no aparelho depois que a pessoa sai. */
function resumo(texto: string): string {
  let n = 5381;
  for (const letra of texto) n = (Math.imul(n, 33) ^ letra.codePointAt(0)!) >>> 0;
  return n.toString(36);
}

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
