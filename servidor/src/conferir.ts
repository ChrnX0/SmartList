// Conferência do que o aparelho gravou. As regras olham só o tipo de listas e mapas, não o conteúdo:
// aqui, o que não tem o formato certo é ignorado, e nunca vira acesso nem erro.
import { isDeepStrictEqual } from 'node:util';
import type { DocumentData } from './banco.js';

export type Papel = 'editor' | 'baixa' | 'leitor';
export const PAPEIS: readonly Papel[] = ['editor', 'baixa', 'leitor'];

/** Serve como nome de documento. Com "/" apontaria para outro lugar do banco. */
export const idValido = (v: unknown): v is string =>
  typeof v === 'string' && v !== '' && v !== '.' && v !== '..' && !v.includes('/') && !/^__.*__$/.test(v) && Buffer.byteLength(v) <= 1500;

const ehMapa = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Só as pessoas com papel que existe. */
export function papeisDe(v: unknown): Map<string, Papel> {
  if (!ehMapa(v)) return new Map();
  return new Map(Object.entries(v).filter((par): par is [string, Papel] => idValido(par[0]) && PAPEIS.includes(par[1] as Papel)));
}

export const textos = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** Os campos da lista que são mapas; o resto não tem como ser referência. */
export const camposDe = (lista: DocumentData): Record<string, unknown>[] => (Array.isArray(lista.campos) ? lista.campos.filter(ehMapa) : []);

/**
 * Os campos com uma versão só de cada. Duas gravações feitas sem uma saber da outra podem deixar o mesmo campo em duas
 * versões: vale a última, no lugar da primeira. O que não é mapa ou não tem `id` de texto fica como está.
 * É a mesma regra de `versoesQueValem` do app (src/dominio/estrutura.ts); um teste compara as duas.
 */
export function versoesQueValem(campos: unknown[]): unknown[] {
  const idDe = (c: unknown) => (ehMapa(c) && typeof c.id === 'string' && c.id !== '' ? c.id : null);
  const ultimas = new Map(campos.map((c) => [idDe(c), c]));
  const postos = new Set<string>();
  return campos.flatMap((c) => {
    const id = idDe(c);
    if (id === null) return [c];
    if (postos.has(id)) return [];
    postos.add(id);
    return [ultimas.get(id)];
  });
}

/** Tem alguma coisa em `listaRef`? Vazio e nulo contam como "não aponta para nada". */
export const aponta = (campo: Record<string, unknown>) => campo.listaRef !== undefined && campo.listaRef !== null && campo.listaRef !== '';

/**
 * Quem lê a lista: todo mundo de `papeis` mais todo mundo de `papeisEspaco`, em ordem alfabética.
 * Organizador não entra só por ser organizador: as regras já o deixam ler tudo.
 */
export const leitoresDe = (papeis: Map<string, Papel>, papeisEspaco: Map<string, Papel>) => [...new Set([...papeis.keys(), ...papeisEspaco.keys()])].sort();

/** Nome, ordem e arquivamento do espaço não mexem em acesso. */
export const mudouNoEspaco = (antes: DocumentData | undefined, depois: DocumentData | undefined) =>
  !antes || !depois || ['papeis', 'criadores'].some((c) => !isDeepStrictEqual(antes[c], depois[c]));
