import { ativos, referenciaSuspensa, textoSemAcesso } from '../../dominio/estrutura';
import { situacao, tituloItem } from '../../dominio/item';
import { estaVazio } from '../../dominio/nome';
import { mostrarFalta, mostrarNumero, mostrarQuantidade } from '../../dominio/quantidade';
import type { Campo, Historico, Item, Lista, TipoCampo, Valor } from '../../dominio/tipos';
import type { ListasRef } from '../../dados/listas';

export const NOMES_TIPOS: Record<TipoCampo, string> = {
  texto: 'Texto', numero: 'Número', escolha: 'Escolha entre opções', data: 'Data', pessoa: 'Pessoa', marcacao: 'Sim ou não',
  quantidade: 'Quantidade', referencia: 'Itens de outra lista',
};

/** O tipo do campo em palavras. No que puxa de outra lista, de qual, ou por que não dá para ler. */
export function descreverCampo(campo: Campo, lista: Pick<Lista, 'referencias'>, refs: ListasRef): string {
  if (campo.tipo !== 'referencia' || !campo.listaRef) return NOMES_TIPOS[campo.tipo];
  const nome = refs.listas.get(campo.listaRef)?.nome ?? campo.listaRefNome;
  if (referenciaSuspensa(campo, lista) || refs.negadas.has(campo.listaRef)) return textoSemAcesso(campo, nome);
  return nome ? `Itens da lista ${nome}` : NOMES_TIPOS.referencia;
}

export const emPalavras = (nomes: string[]): string => new Intl.ListFormat('pt-BR').format(nomes);
export const contar = (n: number): string => (n === 1 ? '1 item' : `${n} itens`);
export const maiuscula = (texto: string): string => texto.charAt(0).toLocaleUpperCase('pt-BR') + texto.slice(1);
/** Junta com vírgula o que não está vazio. */
export const comVirgula = (...partes: string[]): string => partes.filter(Boolean).join(', ');

/** "faltam 4 de 6". Antes da primeira baixa, só "faltam 6". */
export const faltaDe = (i: Item): string => mostrarFalta(situacao(i).restante) + (i.baixada > 0 ? ` de ${mostrarQuantidade(i.pedida)}` : '');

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
  if (typeof valor === 'number') return mostrarNumero(valor);
  if (campo.tipo === 'data') return mostrarData(valor);
  if (campo.tipo === 'pessoa') return n.pessoas.get(valor) ?? SEM_PESSOA;
  if (campo.tipo !== 'referencia') return valor.trim();
  if (!n.refs.get(campo.listaRef ?? '')?.has(valor)) return undefined;
  return tituloItem({ valores: { [campo.id]: valor } }, { campos: [{ ...campo, removido: false }] }, n.refs, n.listasRef);
}

/** Um valor como a pessoa escreveria para preencher o campo. */
export const emTexto = (v: Valor | undefined): string =>
  (v === null || v === undefined ? '' : typeof v === 'boolean' ? (v ? 'sim' : 'nao') : typeof v === 'number' ? mostrarNumero(v) : v);

/** O que o item tem além do nome, da quantidade e dos grupos em que já está: "Fornecedor: Casa do Milho, Entrega: 12/01". */
export function detalhes(i: Item, n: Nomes, esconde: string[] = []): string {
  const comNome = ativos(n.lista.campos).find((c) => c.tipo === 'texto' || c.tipo === 'referencia');
  const grupos = n.lista.agrupamento.filter((g) => !g.campoRefId).map((g) => g.campoId);
  return ativos(n.lista.campos).flatMap((c) => {
    if (c === comNome || c.tipo === 'quantidade' || grupos.includes(c.id) || esconde.includes(c.id)) return [];
    if (c.tipo === 'marcacao') return i.valores[c.id] === true ? [c.nome] : [];
    const valor = mostrarValor(c, i.valores[c.id], n);
    return valor ? [`${c.nome}: ${valor}`] : [];
  }).join(', ');
}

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

function contarMudanca(id: string, { de, para }: { de: Valor; para: Valor }, n: Nomes): string {
  const { campos } = n.lista;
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
