import { tituloItem } from './item';
import { estaVazio } from './nome';
import type { Campo, Item, Lista, NivelGrupo, Valor } from './tipos';

export interface Grupo {
  chave: string; // estável e única: serve para lembrar quais grupos estão abertos
  titulo: string;
  total: number;
  grupos: Grupo[];
  itens: Item[]; // só no último nível
}

type Refs = Map<string, Map<string, Item>>;

interface Posicao {
  valor: string | null; // nulo = grupo "Sem <campo>"
  titulo: string;
  opcao: number; // posição nas opções do campo de escolha
  ordem: string | number;
}

const textoDe = (v: Valor | undefined) => (v === null || v === undefined || estaVazio(String(v)) ? '' : String(v).trim());

function posicaoNoNivel(
  item: Item, nivel: NivelGrupo, lista: Lista, refs: Refs, listasRef: Map<string, Lista>, nomes?: Map<string, string>,
): Posicao {
  const campo = lista.campos.find((c) => c.id === nivel.campoId);
  const listaRef = listasRef.get(campo?.listaRef ?? '');
  const campoRef = listaRef?.campos.find((c) => c.id === nivel.campoRefId);
  const nome = (nivel.campoRefId ? campoRef?.nome : undefined) ?? campo?.nome ?? 'campo';
  const sem: Posicao = { valor: null, titulo: `Sem ${nome}`, opcao: 0, ordem: '' };
  if (!campo || campo.removido) return sem;
  // Agrupar por um campo da lista referenciada exige achar esse campo nela.
  if (nivel.campoRefId && (!campoRef || campoRef.removido)) return sem;

  // De onde sai o valor: do próprio item ou do item que ele referencia.
  let origem = item;
  let campoFinal: Campo = campo;
  // Referência que sumiu ou foi excluída conta como vazio.
  const existe = (c: Campo, itemId: string) => {
    const alvo = refs.get(c.listaRef ?? '')?.get(itemId);
    return alvo && !alvo.excluidoEm ? alvo : undefined;
  };
  if (campoRef) {
    const alvo = existe(campo, textoDe(item.valores[campo.id]));
    if (!alvo) return sem;
    origem = alvo;
    campoFinal = campoRef;
  }
  const bruto = origem.valores[campoFinal.id];
  const valor = bruto === false ? '' : textoDe(bruto); // desmarcado e nunca marcado são o mesmo
  if (!valor || (campoFinal.tipo === 'referencia' && !existe(campoFinal, valor))) return sem;

  let titulo = valor;
  let ordem: string | number | undefined;
  if (campoFinal.tipo === 'referencia') {
    titulo = tituloItem(origem, { ...lista, campos: [campoFinal] }, refs, listasRef);
  } else if (campoFinal.tipo === 'pessoa') {
    titulo = nomes?.get(valor) ?? 'Pessoa removida'; // o uid nunca aparece na tela
  } else if (typeof bruto === 'boolean') {
    titulo = nome;
  } else if (campoFinal.tipo === 'data') {
    titulo = valor.split('-').reverse().join('/');
    ordem = valor; // ano-mês-dia já fica em ordem de calendário
  } else if (typeof bruto === 'number') {
    titulo = bruto.toLocaleString('pt-BR');
    ordem = bruto;
  }
  const indice = campoFinal.tipo === 'escolha' ? (campoFinal.opcoes ?? []).indexOf(valor) : -1;
  return { valor, titulo, opcao: indice < 0 ? Number.MAX_SAFE_INTEGER : indice, ordem: ordem ?? titulo };
}

function comparar(a: Posicao, b: Posicao): number {
  if (a.valor === null || b.valor === null) return Number(a.valor === null) - Number(b.valor === null);
  if (a.opcao !== b.opcao) return a.opcao - b.opcao;
  if (typeof a.ordem === 'number' && typeof b.ordem === 'number') return a.ordem - b.ordem;
  return String(a.ordem).localeCompare(String(b.ordem), 'pt-BR', { numeric: true });
}

export function agrupar(
  itens: Item[], lista: Lista, refs: Refs, listasRef: Map<string, Lista>, nomes?: Map<string, string>,
): Grupo[] {
  const montar = (doGrupo: Item[], nivel: number, caminho: unknown[]): Grupo[] => {
    const atual = lista.agrupamento[nivel]!;
    const partes = new Map<string | null, { posicao: Posicao; itens: Item[] }>();
    for (const item of doGrupo) {
      const posicao = posicaoNoNivel(item, atual, lista, refs, listasRef, nomes);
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
    return [{ chave: '[]', titulo: '', total: itens.length, grupos: [], itens: [...itens] }];
  }
  return montar(itens, 0, []);
}
