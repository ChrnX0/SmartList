import type { Lista, Membro, Papel } from './tipos';

const FORCA: Record<Papel, number> = { leitor: 1, baixa: 2, editor: 3 };

export function papelNaLista(lista: Lista, membro: Membro): Papel | 'organizador' | null {
  if (membro.organizador) return 'organizador';
  const direto = lista.papeis[membro.uid];
  const doEspaco = lista.papeisEspaco[membro.uid];
  if (direto && doEspaco) return FORCA[direto] >= FORCA[doEspaco] ? direto : doEspaco;
  return direto ?? doEspaco ?? null;
}
