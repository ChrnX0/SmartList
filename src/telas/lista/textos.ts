import { ehEtapa, IMPORTANTE, lerEtapa, NOTA } from '../../dominio/dia';
import { tituloItem } from '../../dominio/item';
import { estaVazio } from '../../dominio/nome';
import { mostrarDinheiro, mostrarNumero, mostrarQuantidade } from '../../dominio/quantidade';
import type { Campo, Historico, Item, Lista, Valor } from '../../dominio/tipos';
import { LUGAR } from '../../dominio/ver';

export const SEM_PESSOA = 'Pessoa removida';

/** O que é preciso para dar nome ao que está guardado como código. */
export interface Nomes {
  lista: Lista;
  pessoas: Map<string, string>; // por uid
  refs: Map<string, Map<string, Item>>;
  listasRef: Map<string, Lista>;
}

const doisDigitos = (n: number) => String(n).padStart(2, '0');

/** "10/01", ou "10/01/2025" se não é deste ano. `iso`: "AAAA-MM-DD". */
export function mostrarData(iso: string, hoje = new Date()): string {
  const [ano, mes, dia] = iso.split('-');
  return ano === String(hoje.getFullYear()) ? `${dia}/${mes}` : `${dia}/${mes}/${ano}`;
}

/** Hoje, só "14:32"; nos outros dias, "10/01, 14:32". */
export function mostrarHora(d: Date, hoje = new Date()): string {
  const horas = `${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`;
  if (d.toDateString() === hoje.toDateString()) return horas;
  return `${mostrarData([d.getFullYear(), doisDigitos(d.getMonth() + 1), doisDigitos(d.getDate())].join('-'), hoje)}, ${horas}`;
}

/** O mesmo dentro de uma frase: "concluído hoje, 14:32" e "concluído em 10/01, 14:32". */
export const mostrarQuando = (d: Date, hoje = new Date()): string =>
  `${d.toDateString() === hoje.toDateString() ? 'hoje,' : 'em'} ${mostrarHora(d, hoje)}`;

/** Vazio: null. Sem como dar nome, como o item de uma lista sem acesso: undefined. Um código nunca aparece. */
export function mostrarValor(campo: Campo, valor: Valor | undefined, n: Nomes): string | null | undefined {
  if (valor === null || valor === undefined || estaVazio(String(valor))) return null;
  if (typeof valor === 'boolean') return valor ? 'Sim' : 'Não';
  if (typeof valor === 'number') return campo.formato === 'dinheiro' ? mostrarDinheiro(valor) : mostrarNumero(valor);
  if (campo.tipo === 'data') return mostrarData(valor);
  if (campo.tipo === 'pessoa') return n.pessoas.get(valor) ?? SEM_PESSOA;
  if (campo.tipo !== 'referencia') return valor.trim();
  if (!n.refs.get(campo.listaRef ?? '')?.has(valor)) return undefined;
  return tituloItem({ valores: { [campo.id]: valor } }, { campos: [{ ...campo, removido: false }] }, n.refs, n.listasRef);
}

/** Um valor como a pessoa escreveria para preencher o campo. */
export const emTexto = (v: Valor | undefined): string =>
  (v === null || v === undefined ? '' : typeof v === 'boolean' ? (v ? 'sim' : 'nao') : typeof v === 'number' ? mostrarNumero(v) : v);

/** O que cada registro do histórico conta, uma frase por mudança: "Ana deu baixa de 2". */
export function contarHistorico(h: Historico, n: Nomes): string[] {
  const quem = n.pessoas.get(h.uid) ?? SEM_PESSOA;
  const quanto = n.lista.temQuantidade ? ` de ${mostrarQuantidade(Math.abs(h.quantidade))}` : '';
  switch (h.tipo) {
    case 'criacao': return [`${quem} incluiu o item`];
    case 'baixa': return [`${quem} deu baixa${quanto}`];
    case 'estorno': return [`${quem} desfez a baixa${quanto}`];
    case 'restauracao': return [`${quem} restaurou o item`];
    case 'exclusao': return [`${quem} excluiu o item`];
    case 'recuperacao': return [`${quem} recuperou o item`];
    case 'edicao': return Object.entries(h.mudancas ?? {}).map(([id, m]) => `${quem} ${contarMudanca(id, m, n)}`);
  }
}

function contarEtapa(antes: ReturnType<typeof lerEtapa>, depois: ReturnType<typeof lerEtapa>): string {
  if (!depois) return `apagou a etapa “${antes?.texto ?? ''}”`;
  if (!antes) return `criou a etapa “${depois.texto}”`;
  if (antes.feita !== depois.feita) return `${depois.feita ? 'concluiu' : 'reabriu'} a etapa “${depois.texto}”`;
  return `mudou a etapa “${antes.texto}” para “${depois.texto}”`;
}

function contarMudanca(id: string, { de, para }: { de: Valor; para: Valor }, n: Nomes): string {
  const { campos } = n.lista;
  if (id === LUGAR) return 'mudou o item de lugar';
  if (id === IMPORTANTE) return para === true ? 'marcou como importante' : 'tirou de importante';
  if (id === NOTA) return para === null ? 'apagou a anotação' : de === null ? 'escreveu uma anotação' : 'mudou a anotação';
  if (ehEtapa(id)) return contarEtapa(lerEtapa(de), lerEtapa(para));
  if (id === 'pedida') return `mudou ${campos.find((c) => c.tipo === 'quantidade')?.nome ?? 'Quantidade'} de ${mostrarQuantidade(Number(de))} para ${mostrarQuantidade(Number(para))}`;
  const campo = id === 'unidade' ? { id, nome: 'Unidade', tipo: 'texto' as const }
    : id === 'dataPedido' ? { id, nome: 'Data do pedido', tipo: 'data' as const } : campos.find((c) => c.id === id);
  if (!campo) return 'mudou um campo que não existe mais';
  const [antes, depois] = [mostrarValor(campo, de, n), mostrarValor(campo, para, n)];
  if (antes === undefined || depois === undefined) return `mudou ${campo.nome}`;
  if (depois === null) return `apagou ${campo.nome}, que era ${antes}`;
  return antes === null ? `preencheu ${campo.nome} com ${depois}` : `mudou ${campo.nome} de ${antes} para ${depois}`;
}

export const NUMERO_INVALIDO = 'Digite um número, como 2 ou 2,5.';
