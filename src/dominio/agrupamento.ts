import { tituloItem } from './item';
import type { Campo, Item, Lista, NivelGrupo, Valor } from './tipos';

export interface Grupo {
  chave: string; // estável e única: serve para lembrar quais grupos estão abertos
  titulo: string;
  total: number;
  grupos: Grupo[];
  itens: Item[]; // só no último nível
}

/** Dados que a lista sozinha não tem. */
export interface Contexto {
  nomes?: Map<string, string>; // uid → nome, para campos de pessoa
  listasRef?: Map<string, Lista>; // listaId → lista referenciada (nomes e tipos dos campos dela)
}

type Refs = Map<string, Map<string, Item>>;

interface Posicao {
  valor: string | null; // nulo = grupo "Sem <campo>"
  titulo: string;
  opcao: number; // posição nas opções do campo de escolha
  ordem: string | number;
}

const textoDe = (v: Valor | undefined) => (v === null || v === undefined ? '' : String(v).trim());

function posicaoNoNivel(item: Item, nivel: NivelGrupo, lista: Lista, refs: Refs, ctx: Contexto): Posicao {
  const campo = lista.campos.find((c) => c.id === nivel.campoId);
  const listaRef = ctx.listasRef?.get(campo?.listaRef ?? '');
  const campoRef = listaRef?.campos.find((c) => c.id === nivel.campoRefId);
  const nome = (nivel.campoRefId ? campoRef?.nome : undefined) ?? campo?.nome ?? 'campo';
  const sem: Posicao = { valor: null, titulo: `Sem ${nome}`, opcao: 0, ordem: '' };
  if (!campo || campo.removido || campoRef?.removido) return sem;

  // De onde sai o valor: do próprio item ou do item que ele referencia.
  let origem = item;
  let campoFinal: Campo | undefined = campo;
  let id = campo.id;
  // Referência que sumiu ou foi excluída conta como vazio.
  const existe = (c: Campo, itemId: string) => {
    const alvo = refs.get(c.listaRef ?? '')?.get(itemId);
    return alvo && !alvo.excluidoEm ? alvo : undefined;
  };
  if (campo.tipo === 'referencia' && nivel.campoRefId) {
    const alvo = existe(campo, textoDe(item.valores[campo.id]));
    if (!alvo) return sem;
    origem = alvo;
    campoFinal = campoRef;
    id = nivel.campoRefId;
  }
  const bruto = origem.valores[id];
  const valor = textoDe(bruto);
  if (!valor || (campoFinal?.tipo === 'referencia' && !existe(campoFinal, valor))) return sem;

  let titulo = valor;
  let ordem: string | number | undefined;
  if (campoFinal?.tipo === 'referencia') {
    titulo = tituloItem(origem, { ...lista, campos: [campoFinal] }, refs, ctx.listasRef);
  } else if (campoFinal?.tipo === 'pessoa') {
    titulo = ctx.nomes?.get(valor) ?? valor;
  } else if (typeof bruto === 'boolean') {
    titulo = bruto ? 'Sim' : 'Não';
  } else if (campoFinal?.tipo === 'data') {
    titulo = valor.split('-').reverse().join('/');
    ordem = valor; // ano-mês-dia já fica em ordem de calendário
  } else if (typeof bruto === 'number') {
    titulo = bruto.toLocaleString('pt-BR');
    ordem = bruto;
  }
  const indice = campoFinal?.tipo === 'escolha' ? (campoFinal.opcoes ?? []).indexOf(valor) : -1;
  return { valor, titulo, opcao: indice < 0 ? Number.MAX_SAFE_INTEGER : indice, ordem: ordem ?? titulo };
}

function comparar(a: Posicao, b: Posicao): number {
  if (a.valor === null || b.valor === null) return Number(a.valor === null) - Number(b.valor === null);
  if (a.opcao !== b.opcao) return a.opcao - b.opcao;
  if (typeof a.ordem === 'number' && typeof b.ordem === 'number') return a.ordem - b.ordem;
  return String(a.ordem).localeCompare(String(b.ordem), 'pt-BR', { numeric: true });
}

export function agrupar(itens: Item[], lista: Lista, refs: Refs, contexto: Contexto = {}): Grupo[] {
  const montar = (doGrupo: Item[], nivel: number, caminho: unknown[]): Grupo[] => {
    const atual = lista.agrupamento[nivel]!;
    const partes = new Map<string | null, { posicao: Posicao; itens: Item[] }>();
    for (const item of doGrupo) {
      const posicao = posicaoNoNivel(item, atual, lista, refs, contexto);
      const parte = partes.get(posicao.valor);
      if (parte) parte.itens.push(item);
      else partes.set(posicao.valor, { posicao, itens: [item] });
    }
    return [...partes.values()]
      .sort((a, b) => comparar(a.posicao, b.posicao))
      .map(({ posicao, itens: parte }) => {
        const rota = [...caminho, [atual.campoId, atual.campoRefId ?? '', posicao.valor]];
        const ultimo = nivel === lista.agrupamento.length - 1;
        return {
          chave: JSON.stringify(rota),
          titulo: posicao.titulo,
          total: parte.length,
          grupos: ultimo ? [] : montar(parte, nivel + 1, rota),
          itens: ultimo ? parte : [],
        };
      });
  };

  if (lista.agrupamento.length === 0) {
    return [{ chave: '[]', titulo: '', total: itens.length, grupos: [], itens }];
  }
  return montar(itens, 0, []);
}
