// O jeito de uma pessoa ver uma lista: o que mostrar, em que ordem, dividido por quais campos. Não muda a lista nem os itens.
import { estaVazio } from './nome';
import type { Campo, Item, Lista, NivelGrupo } from './tipos';

export interface Ver {
  /** Por campo de escolha, as opções que aparecem, em `resumo`: assim o que é da empresa não fica escrito no aparelho. */
  so: Record<string, string[]>;
  ordem: { campoId: string; desc: boolean } | null; // nulo: pelo nome, de A a Z
  esconde: string[]; // campos que não aparecem na linha do item
  grupos: string[] | null; // `chaveNivel`, de fora para dentro; nulo: os da lista
}
export const TUDO: Ver = { so: {}, ordem: null, esconde: [], grupos: null };

/** O que veio do aparelho ou do banco. Estragado ou de outro formato: mostra tudo. */
export function verDe(x: unknown): Ver {
  const v = x as Partial<Ver> | null;
  const textos = (t: unknown) => Array.isArray(t) && t.every((y) => typeof y === 'string');
  if (!v || typeof v.so !== 'object' || !v.so || !Object.values(v.so).every(textos) || !textos(v.esconde) || (v.grupos && !textos(v.grupos))) return TUDO;
  const ordem = typeof v.ordem?.campoId === 'string' ? { campoId: v.ordem.campoId, desc: v.ordem.desc === true } : null;
  return { so: v.so, ordem, esconde: v.esconde!, grupos: v.grupos ?? null };
}

/** Um número curto no lugar do texto. */
export function resumo(texto: string): string {
  let n = 5381;
  for (const letra of texto) n = (Math.imul(n, 33) ^ letra.codePointAt(0)!) >>> 0;
  return n.toString(36);
}

const textoDe = (i: Pick<Item, 'valores'>, id: string) => { const v = i.valores[id]; return v === null || v === undefined || estaVazio(String(v)) ? '' : String(v).trim(); };
export const chaveNivel = (n: NivelGrupo) => `${n.campoId}/${n.campoRefId ?? ''}`;
const valem = (lista: Pick<Lista, 'campos'>) => new Map(lista.campos.filter((c) => !c.removido).map((c) => [c.id, c]));

/** Tira o que se refere a um campo que já não existe: um filtro invisível esconderia itens sem ninguém saber por quê. */
export function arrumarVer(ver: Ver, lista: Pick<Lista, 'campos'>): Ver {
  const campos = valem(lista);
  return {
    so: Object.fromEntries(Object.entries(ver.so).filter(([id, o]) => o.length > 0 && campos.get(id)?.tipo === 'escolha')),
    ordem: ver.ordem && campos.has(ver.ordem.campoId) ? ver.ordem : null,
    esconde: ver.esconde.filter((id) => campos.has(id)),
    grupos: ver.grupos?.filter((g) => campos.has(g.split('/')[0]!)) ?? null,
  };
}

/** Os grupos que dá para usar: os da lista e os outros campos de escolha. */
export function niveisParaVer(lista: Pick<Lista, 'campos' | 'agrupamento'>): NivelGrupo[] {
  const daLista = new Set(lista.agrupamento.map(chaveNivel));
  return [...lista.agrupamento, ...[...valem(lista).values()].filter((c) => c.tipo === 'escolha').map((c) => ({ campoId: c.id })).filter((n) => !daLista.has(chaveNivel(n)))];
}

export function niveisDe(ver: Ver, lista: Pick<Lista, 'campos' | 'agrupamento'>): NivelGrupo[] {
  if (!ver.grupos) return lista.agrupamento;
  const possiveis = niveisParaVer(lista);
  return ver.grupos.flatMap((g) => possiveis.find((n) => chaveNivel(n) === g) ?? []);
}

export const passa = (ver: Ver, i: Pick<Item, 'valores'>): boolean =>
  Object.entries(ver.so).every(([id, opcoes]) => opcoes.includes(resumo(textoDe(i, id))));

/** Compara dois itens pelo campo escolhido. Zero se empatam. Quem não tem valor fica no fim, nas duas direções. */
export function comparador(ver: Ver, lista: Pick<Lista, 'campos'>): (a: Item, b: Item) => number {
  const campo = lista.campos.find((c) => c.id === ver.ordem?.campoId);
  if (!campo) return () => 0;
  const vezes = ver.ordem!.desc ? -1 : 1;
  const lugar = (o: string) => { const n = (campo.opcoes ?? []).indexOf(o); return n < 0 ? Infinity : n; };
  return (a, b) => {
    const [x, y] = [textoDe(a, campo.id), textoDe(b, campo.id)];
    if (!x || !y) return Number(!x) - Number(!y);
    // Na escolha vale a ordem das opções, como Alta, Média e Baixa.
    if (campo.tipo === 'escolha' && lugar(x) !== lugar(y)) return (lugar(x) < lugar(y) ? -1 : 1) * vezes;
    return (campo.tipo === 'numero' ? Number(x) - Number(y) : x.localeCompare(y, 'pt-BR', { numeric: true })) * vezes;
  };
}

/** Os campos que servem para ordenar. Pessoa e itens de outra lista guardam um código; a quantidade muda enquanto se toca em [−] e [+]. */
export const servePraOrdenar = (c: Campo) => !c.removido && ['texto', 'numero', 'escolha', 'data'].includes(c.tipo);
export const mudado = (ver: Ver) => Object.keys(ver.so).length > 0 || !!ver.ordem || ver.esconde.length > 0 || !!ver.grupos;
