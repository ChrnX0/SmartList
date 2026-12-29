// O que as telas da mesa dividem: a empresa, a janela aberta e o que está sendo arrastado.
import { createContext, useContext } from 'react';
import type { EmpresaAtual } from '../../dados/empresa';
import type { MeuDia } from '../../dados/meuDia';
import type { Campo, Espaco, Item, Lista } from '../../dominio/tipos';
import type { Faixa } from '../../ui/useFaixa';
import type { Armazem } from './Fontes';
import type { Uso } from './useUso';

/** As visões prontas, que juntam itens de todas as listas. */
export type Pronta = 'dia' | 'importante' | 'planejado' | 'mim';

/** Janela: uma por vez. As de lista abrem dentro da lista `lista`, que é quem tem os dados dela. */
export type Jan =
  | { qual: 'item'; lista: string; id: string | null; comeca?: Record<string, string>; vem?: Pronta }
  | { qual: 'colunas'; lista: string }
  | { qual: 'coluna'; lista: string; id: string | null; volta?: Jan; rascunho?: RascunhoDeColuna }
  | { qual: 'gente'; lista: string }
  | { qual: 'levar'; lista: string; leva: Leva }
  | { qual: 'duplicar'; lista: string }
  | { qual: 'planilha'; lista: string }
  | { qual: 'pasta-gente'; pasta: string }
  | { qual: 'nova'; pasta?: string }
  | { qual: 'pasta' };

/** Janelinha ao lado do botão que a abriu. */
export type Pop = { el: HTMLElement } & (
  | { qual: 'lista'; lista: string; so?: 'acoes' } // `acoes`: sem nome, cor e o resto que configura
  | { qual: 'filtrar' | 'organizar' | 'visao'; lista: string }
  | { qual: 'coluna'; lista: string; id: string }
  | { qual: 'celula'; lista: string; id: string; item: string }
  | { qual: 'baixa'; lista: string; item: string }
  | { qual: 'acoes'; lista: string; item: string; ponto?: { x: number; y: number } }
  | { qual: 'pasta'; id: string });

/** Um item a caminho de outra lista. `sobra`: o que está preenchido e a outra lista não tem onde guardar. */
export interface Leva { item: Item; de: Lista; para: Lista; nome: string; valores: Item['valores']; sobra: { id: string; nome: string; texto: string }[] }

export interface Acao { rotulo: string; fazer: () => void }
export interface Mesa {
  atual: EmpresaAtual;
  faixa: Faixa;
  cel: boolean;
  /** As que a pessoa vê, sem as arquivadas, na ordem do quadro: por pasta e pelo lugar. */
  listas: Lista[];
  pastas: { pasta: Pick<Espaco, 'id' | 'nome' | 'arquivado'>; listas: Lista[]; podeCriar: boolean }[];
  jan: Jan | null;
  abrirJan: (j: Jan | null) => void;
  pop: Pop | null;
  abrirPop: (p: Pop | null) => void;
  avisar: (texto: string, acao?: Acao) => void;
  dia: MeuDia;
  /** O que se procura em todas as listas, na busca do menu. */
  busca: string;
  setBusca: (q: string) => void;
  /** Os itens de todas as listas, para as visões prontas, as contagens e a busca. */
  armazem: Armazem;
  /** Onde a janela fica presa, no computador. Nulo nas outras telas. */
  dock: HTMLElement | null;
}
export const CtxMesa = createContext<Mesa>(null!);
export const useMesa = () => useContext(CtxMesa);
export const CtxUso = createContext<Uso>(null!);
export const useUso = () => useContext(CtxUso);

/** O que se mudava numa coluna e ainda não foi salvo. */
export interface RascunhoDeColuna { c: Campo; unidades: string[]; trocas: Record<string, string>; nova: string }
export type Arrasto = { tipo: 'item'; item: Item; uso: Uso } | { tipo: 'lista'; id: string } | { tipo: 'coluna'; id: string; lista: string };
/** O navegador só deixa ler o que foi arrastado ao soltar; para acender o lugar certo é preciso saber antes. */
export const arrasto: { agora: Arrasto | null } = { agora: null };
export function comecarArrasto(e: React.DragEvent, a: Arrasto): void {
  e.stopPropagation();
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', ''); // o Firefox só arrasta se houver algo
  arrasto.agora = a;
  document.body.classList.add('arrastando');
}
export const pararArrasto = () => { arrasto.agora = null; document.body.classList.remove('arrastando'); };

/** A lista que acabou de ser criada: ao abrir, o cursor já fica em "Novo item". */
export const recem: { lista: string | null } = { lista: null };
