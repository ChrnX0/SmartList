// Os itens de uma lista, sempre atualizados, com o que falta para dar nome a eles, e o histórico de cada um.
import { collection, limit, orderBy, query, Timestamp, where, type Query, type QueryConstraint } from 'firebase/firestore';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { referenciasDe, referenciaSuspensa } from '../dominio/estrutura';
import { horaDaConclusao, situacao } from '../dominio/item';
import type { Historico, Item, Lista } from '../dominio/tipos';
import { empresaAberta, useEmpresa, type EmpresaAtual } from './empresa';
import { db } from './firebase';
import type { Ref } from './itens';
import { useListas, useListasRef } from './listas';
import { observarPendentes, operacoesDaPessoa } from './pendentes';
import { useBuscas, type Busca, type Resposta, type SituacaoBusca } from './useBuscas';

export type { SituacaoBusca } from './useBuscas';

const PAGINA = 50;
/** Quanto a tela espera, depois que os itens chegam, pelos nomes que vêm de outra lista. Sem internet, só a cópia do aparelho. */
const ESPERA_NOMES = 2000;
const ESPERA_NOMES_SEM_INTERNET = 500;

export interface Itens {
  /** Com algo a baixar, sem ordem. */
  abertos: Item[];
  /** Do concluído por último ao mais antigo. */
  concluidos: Item[];
  /** Há concluídos mais antigos que não foram buscados: ver `buscarMais`. */
  haMais: boolean;
  buscarMais: () => void;
  /** Do excluído por último ao mais antigo. Vazio enquanto não for pedido. */
  excluidos: Item[];
  /** Itens das listas puxadas, por lista e por item. Traz também os excluídos, que ainda dão nome a pedidos antigos. */
  refs: Map<string, Map<string, Item>>;
  listasRef: Map<string, Lista>;
  /** Listas puxadas sem acesso, ou com a ligação suspensa: os dados delas não estão em `refs`. */
  semAcesso: Set<string>;
  /** Listas puxadas que ainda não chegaram a este aparelho. */
  faltando: Set<string>;
  /** Os itens chegaram, mas os nomes que vêm de outra lista ainda não: melhor não desenhar. Só ao abrir, e por pouco tempo. */
  esperandoNomes: boolean;
  situacao: SituacaoBusca;
  situacaoExcluidos: SituacaoBusca;
}

const ORDEM: SituacaoBusca[] = ['negada', 'falhou', 'carregando', 'copia', 'pronta'];
const pior = (...s: SituacaoBusca[]) => ORDEM.find((x) => s.includes(x))!;
const noFim = (a: { toMillis(): number } | null, b: { toMillis(): number } | null) => (b?.toMillis() ?? 0) - (a?.toMillis() ?? 0);
const caminhoDe = (empresaId: string, listaId: string) => `empresas/${empresaId}/listas/${listaId}`;

/** De quem são os dados e de que lista. Vazio se a empresa do `ref` não é a que está aberta. */
function donoDe(atual: EmpresaAtual | null, ref: Ref): string {
  return atual?.empresa.id === ref.empresaId ? `${atual.eu.uid}/${atual.eu.organizador}/${caminhoDe(ref.empresaId, ref.listaId)}` : '';
}
const useDono = (ref: Ref): string => donoDe(useEmpresa(), ref);

/** A criação da lista ainda não chegou ao servidor? Até lá ele recusaria a busca, e a cópia do aparelho tem tudo. */
export function useSoNoAparelho(caminho: string): boolean {
  return useSyncExternalStore(observarPendentes, () => operacoesDaPessoa().some((op) => !op.recusada && op.caminho === caminho && op.descricao.startsWith('Criação')));
}

/** Quantos mostrar. Volta ao começo quando `dono` muda. */
function usePaginas(dono: string): [quantos: number, mais: () => void] {
  const [p, setP] = useState({ dono, quantos: PAGINA });
  const quantos = p.dono === dono ? p.quantos : PAGINA;
  return [quantos, () => setP({ dono, quantos: quantos + PAGINA })];
}

const NADA: Resposta<never> = { docs: [], situacao: 'carregando' };
const daBusca = <T,>(respostas: ReadonlyMap<string, Resposta<T>>, nome: string): Resposta<T> => respostas.get(nome) ?? NADA;

/** Enquanto o conteúdo for o mesmo, devolve o mesmo mapa: a tela não refaz os nomes e os grupos à toa. */
function useEstavel<V>(novo: Map<string, V>): Map<string, V> {
  const guardado = useRef(novo);
  const antes = guardado.current;
  if (antes.size !== novo.size || [...novo].some(([c, v]) => antes.get(c) !== v)) guardado.current = novo;
  return guardado.current;
}

const mapas = new WeakMap<Item[], Map<string, Item>>();
function porId(docs: Item[]): Map<string, Item> {
  if (!mapas.has(docs)) mapas.set(docs, new Map(docs.map((i) => [i.id, i])));
  return mapas.get(docs)!;
}

/** `verExcluidos` e `verConcluidos`: só então eles são buscados. */
export function useItens(ref: Ref, { verExcluidos = false, verConcluidos = true }: { verExcluidos?: boolean; verConcluidos?: boolean } = {}): Itens {
  const dono = useDono(ref);
  const caminho = caminhoDe(ref.empresaId, ref.listaId);
  const soDoAparelho = useSoNoAparelho(caminho);
  const [quantos, buscarMais] = usePaginas(dono);
  const lista = useListas().find((l) => l.id === ref.listaId) ?? null;
  const { listas, negadas } = useListasRef(lista);
  const listasRef = useEstavel(listas);

  // Suspensa: quem ligou o campo perdeu o acesso. Os dados somem para todos, também para quem ainda lê a outra lista.
  const suspensas = lista ? lista.campos.filter((c) => !c.removido && referenciaSuspensa(c, lista)).map((c) => c.listaRef!) : [];
  const puxadas = lista ? referenciasDe(lista.campos) : [];
  const podeLer = puxadas.filter((id) => listasRef.has(id) && !negadas.has(id) && !suspensas.includes(id));

  const itens = (onde: string, ...filtros: QueryConstraint[]) => (): Query => query(collection(db, `${onde}/itens`), ...filtros);
  const versao = soDoAparelho ? 'aparelho' : 'servidor';
  const zero = new Timestamp(0, 0); // "tem data": os sem data ficam de fora da comparação
  const buscas: Busca[] = [
    { nome: 'abertos', versao, soDoAparelho, montar: itens(caminho, where('excluidoEm', '==', null), where('concluidoEm', '==', null)) },
    ...(verConcluidos ? [{
      // Um a mais, para saber se há outros.
      nome: 'concluidos', versao: `${versao}${quantos}`, soDoAparelho,
      montar: itens(caminho, where('excluidoEm', '==', null), where('concluidoEm', '>', zero), orderBy('concluidoEm', 'desc'), limit(quantos + 1)),
    }] : []),
    ...(verExcluidos ? [{ nome: 'excluidos', versao, soDoAparelho, montar: itens(caminho, where('excluidoEm', '>', zero), orderBy('excluidoEm', 'desc')) }] : []),
    ...podeLer.map((id) => ({ nome: `ref:${id}`, versao: 'servidor', montar: itens(caminhoDe(ref.empresaId, id)) })),
  ];
  const respostas = useBuscas<Item>(dono, buscas, () => donoDe(empresaAberta(), ref) === dono);

  const [abertosLidos, concluidosLidos, excluidosLidos] = ['abertos', 'concluidos', 'excluidos'].map((n) => daBusca(respostas, n)) as [Resposta<Item>, Resposta<Item>, Resposta<Item>];
  const separados = useMemo(() => {
    // Quem conclui é a conta, não `concluidoEm`: o servidor grava essa data depois, e sem internet ela não chega.
    const sobra = concluidosLidos.docs[quantos];
    const juntos = new Map([...concluidosLidos.docs, ...abertosLidos.docs].map((i) => [i.id, i]));
    if (sobra && situacao(sobra).concluido) juntos.delete(sobra.id);
    const todos = [...juntos.values()];
    return {
      abertos: todos.filter((i) => !situacao(i).concluido),
      concluidos: todos.filter((i) => situacao(i).concluido).sort((a, b) => noFim(horaDaConclusao(a), horaDaConclusao(b))),
      haMais: !!sobra,
    };
  }, [abertosLidos.docs, concluidosLidos.docs, quantos]);

  const refs = useEstavel(new Map(podeLer.map((id) => [id, porId(daBusca(respostas, `ref:${id}`).docs)])));
  const negou = (id: string) => suspensas.includes(id) || negadas.has(id) || daBusca(respostas, `ref:${id}`).situacao === 'negada';
  const semAcesso = new Set(puxadas.filter(negou));
  const faltando = new Set(puxadas.filter((id) => !negou(id) && daBusca(respostas, `ref:${id}`).situacao === 'carregando'));

  // De quem são os itens que já podem aparecer. Uma vez na tela, não saem mais por falta de nome.
  const [mostrado, setMostrado] = useState('');
  const chegaram = abertosLidos.situacao !== 'carregando' || concluidosLidos.situacao !== 'carregando';
  const esperandoNomes = chegaram && mostrado !== dono && faltando.size > 0;
  if (chegaram && !esperandoNomes && mostrado !== dono) setMostrado(dono);
  useEffect(() => {
    if (!esperandoNomes) return;
    const relogio = setTimeout(() => setMostrado(dono), navigator.onLine ? ESPERA_NOMES : ESPERA_NOMES_SEM_INTERNET);
    return () => clearTimeout(relogio);
  }, [dono, esperandoNomes]);

  return {
    ...separados, buscarMais, excluidos: excluidosLidos.docs, refs, listasRef, semAcesso, faltando, esperandoNomes,
    situacao: verConcluidos ? pior(abertosLidos.situacao, concluidosLidos.situacao) : abertosLidos.situacao,
    situacaoExcluidos: excluidosLidos.situacao,
  };
}

/** O histórico de um item, do mais novo ao mais antigo. `itemId` nulo: não busca. */
export function useHistorico(ref: Ref, itemId: string | null): { registros: Historico[]; haMais: boolean; buscarMais: () => void; situacao: SituacaoBusca } {
  const daLista = useDono(ref);
  const dono = daLista && itemId ? `${daLista}/${itemId}` : '';
  const caminho = caminhoDe(ref.empresaId, ref.listaId);
  const soDoAparelho = useSoNoAparelho(caminho);
  const [quantos, buscarMais] = usePaginas(dono);
  const respostas = useBuscas<Historico>(dono, [{
    nome: 'historico', versao: `${soDoAparelho ? 'aparelho' : 'servidor'}${quantos}`, soDoAparelho,
    montar: () => query(collection(db, `${caminho}/historico`), where('itemId', '==', itemId), orderBy('registradoEm', 'desc'), limit(quantos + 1)),
  }]);
  const { docs, situacao: s } = daBusca(respostas, 'historico');
  return { registros: docs.slice(0, quantos), haMais: docs.length > quantos, buscarMais, situacao: s };
}
