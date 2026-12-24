// Tudo o que grava item e baixa. Nenhuma função espera o servidor: a tela já mostra a mudança pela
// cópia do aparelho, e pendentes.ts acompanha o envio e avisa se for recusado.
import {
  collection, doc, FieldPath, getDocsFromCache, getDocsFromServer, increment, query, serverTimestamp, Timestamp, where, writeBatch,
  type DocumentReference, type DocumentSnapshot, type FieldValue, type WriteBatch,
} from 'firebase/firestore';
import { situacao } from '../dominio/item';
import { MAXIMO_MILESIMOS, mostrarQuantidade } from '../dominio/quantidade';
import type { Historico, Item, TipoHistorico, Valor } from '../dominio/tipos';
import { auth, db } from './firebase';
import { enviar } from './pendentes';

export type Ref = {
  empresaId: string;
  listaId: string;
  /** Nome do item para o texto do aviso, em geral feito com `tituloItem`. Sem ele, o aviso diz "um item". */
  titulo?: (item: Pick<Item, 'valores'>) => string;
};

/** O que `desfazerBaixa` precisa saber da baixa. */
export type Baixa = Pick<Historico, 'id' | 'quantidade'>;

type DadosItem = Pick<Item, 'valores' | 'pedida' | 'unidade' | 'dataPedido'>;

/**
 * Documento do banco no formato do app, com o `id`. Usar em toda leitura: com 'estimate', uma data
 * ainda não confirmada pelo servidor vem estimada; sem isso viria nula, como se não tivesse acontecido.
 */
export function ler<T extends { id: string }>(documento: DocumentSnapshot): T {
  return { ...documento.data({ serverTimestamps: 'estimate' }), id: documento.id } as T;
}

const caminhoLista = (ref: Ref) => `empresas/${ref.empresaId}/listas/${ref.listaId}`;
const nome = (ref: Ref, item: Pick<Item, 'valores'>) => ref.titulo?.(item) ?? 'um item';

/** Para aqui, com erro, o que o servidor recusaria. A tela só chama com o número que `lerQuantidade` aceitou. */
function exigirQuantidade(milesimos: number) {
  if (!Number.isInteger(milesimos) || milesimos <= 0 || milesimos > MAXIMO_MILESIMOS) {
    throw new RangeError(`Quantidade inválida: ${milesimos}`);
  }
}

/** A data de hoje no relógio do aparelho. `toISOString` não serve: usa outro fuso e, à noite, já daria amanhã. */
export function hoje(): string {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

interface Gravacao {
  descricao: string;
  itemId: string;
  tipo: TipoHistorico;
  quantidade?: number; // quanto somar em `baixada`; negativa para descontar
  histId?: string;
  alvo?: string;
  mudancas?: NonNullable<Historico['mudancas']>;
  /** Item inteiro, só na criação. */
  novo?: Record<string, unknown>;
  /** Campos a alterar no item. */
  campos?: [string | FieldPath, Valor | FieldValue][];
  /** Não gera aviso no celular dos outros. As regras só aceitam na criação. */
  silencioso?: boolean;
}

/**
 * O único lugar que monta a gravação. O item e o registro no histórico vão no mesmo lote, que vale por
 * inteiro ou não vale: as regras recusam um sem o outro. Devolve o registro; o `id` dele é o `ultimo.id` do item.
 */
function porNoLote(lote: WriteBatch, ref: Ref, g: Omit<Gravacao, 'descricao'>): DocumentReference {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Ninguém entrou no app');
  const { tipo, itemId, quantidade = 0 } = g;
  const historico = collection(db, `${caminhoLista(ref)}/historico`);
  const registro = g.histId ? doc(historico, g.histId) : doc(historico);
  const item = doc(db, `${caminhoLista(ref)}/itens/${itemId}`);
  const em = Timestamp.now();
  const ultimo = { id: registro.id, tipo, uid, em };

  lote.set(registro, {
    itemId, tipo, quantidade, alvo: g.alvo ?? null, mudancas: g.mudancas ?? null, uid, em,
    registradoEm: serverTimestamp(), silencioso: g.silencioso ?? false,
  });
  if (g.novo) {
    lote.set(item, { ...g.novo, ultimo });
  } else {
    const campos = [...(g.campos ?? [])];
    // `increment` soma no servidor: duas baixas feitas sem internet se somam, em vez de uma apagar a outra.
    if (quantidade !== 0) campos.push(['baixada', increment(quantidade)]);
    lote.update(item, 'ultimo', ultimo, ...campos.flat());
  }
  return registro;
}

/** Uma mudança em um item. Devolve o `id` do registro. */
function gravarComHistorico(ref: Ref, g: Gravacao): string {
  const lote = writeBatch(db);
  const registro = porNoLote(lote, ref, g);
  enviar({ caminho: registro.path, descricao: g.descricao, historicoNovo: true }, () => lote.commit());
  return registro.id;
}

/** O item inteiro, como nasce: nada baixado. Sem data do pedido, usa a de hoje. */
const itemNovo = (dados: Omit<DadosItem, 'dataPedido'> & Partial<Pick<DadosItem, 'dataPedido'>>) => ({
  valores: dados.valores, pedida: dados.pedida, baixada: 0, unidade: dados.unidade, dataPedido: dados.dataPedido || hoje(),
  restauradoEm: null, concluidoEm: null, excluidoEm: null, criadoPor: auth.currentUser?.uid, criadoEm: serverTimestamp(),
});

/** Cria o item e devolve o `id`. Sem data do pedido, usa a de hoje. */
export function criarItem(ref: Ref, dados: Omit<DadosItem, 'dataPedido'> & Partial<Pick<DadosItem, 'dataPedido'>>): string {
  exigirQuantidade(dados.pedida);
  const { id } = doc(collection(db, `${caminhoLista(ref)}/itens`));
  gravarComHistorico(ref, {
    descricao: `Inclusão de ${nome(ref, dados)}`, itemId: id, tipo: 'criacao', novo: itemNovo(dados),
  });
  return id;
}

/** As regras fazem 4 consultas por item criado, e um lote só pode fazer 20. O emulador não acusa quem passa disso. */
const ITENS_POR_LOTE = 5;

const curto = (texto: string) => (texto.length > 30 ? `${texto.slice(0, 30).trimEnd()}…` : texto);

/**
 * Prepara itens iguais a estes, sem nada baixado e com a data de hoje, e devolve o que os envia à lista de `ref`. Separado
 * em dois tempos para um item que não dê para gravar aparecer antes de a lista nova existir.
 * Não avisa ninguém: a cópia de uma lista inteira daria um aviso por item.
 */
export function prepararCopia(ref: Ref, itens: Item[], nomeLista: string): () => void {
  const envios: (() => void)[] = [];
  for (let i = 0; i < itens.length; i += ITENS_POR_LOTE) {
    const parte = itens.slice(i, i + ITENS_POR_LOTE);
    const lote = writeBatch(db);
    const registros = parte.map(({ valores, pedida, unidade }) => porNoLote(lote, ref, {
      itemId: doc(collection(db, `${caminhoLista(ref)}/itens`)).id, tipo: 'criacao', silencioso: true, novo: itemNovo({ valores: { ...valores }, pedida, unidade }),
    }));
    const nomes = new Intl.ListFormat('pt-BR').format(parte.map((item) => curto(nome(ref, item))));
    // O lote vale inteiro ou não vale: um registro no servidor prova todos.
    envios.push(() => enviar({ caminho: registros[0]!.path, historicoNovo: true, descricao: `Cópia de ${nomes} para a lista ${nomeLista}` }, () => lote.commit()));
  }
  return () => envios.forEach((envia) => envia());
}

/**
 * Todos os itens não excluídos, abertos e concluídos, direto do servidor. Sem internet falha: a cópia do aparelho pode
 * estar pela metade, e ninguém saberia.
 */
export async function buscarItens(ref: Ref): Promise<Item[]> {
  const { docs } = await getDocsFromServer(query(collection(db, `${caminhoLista(ref)}/itens`), where('excluidoEm', '==', null)));
  return docs.map((d) => ler<Item>(d));
}

/** Os itens que o aparelho já tem guardados, por id; pode faltar. Não pergunta ao servidor, então não custa leituras. */
export async function itensDoAparelho(ref: Ref): Promise<Map<string, Item>> {
  try {
    const { docs } = await getDocsFromCache(collection(db, `${caminhoLista(ref)}/itens`));
    return new Map(docs.map((d) => [d.id, ler<Item>(d)]));
  } catch (erro) {
    console.error(erro);
    return new Map();
  }
}

/** Zero, negativo, quebrado ou acima do teto lança `RangeError` e nada é gravado. Devolve o que serve para desfazer. */
export function darBaixa(ref: Ref, item: Item, milesimos: number): Baixa {
  exigirQuantidade(milesimos);
  const id = gravarComHistorico(ref, {
    descricao: `Baixa de ${mostrarQuantidade(milesimos)} em ${nome(ref, item)}`, itemId: item.id, tipo: 'baixa', quantidade: milesimos,
  });
  return { id, quantidade: milesimos };
}

/** Dá baixa no que falta. Se não falta nada, não grava e devolve null. */
export function baixarTudo(ref: Ref, item: Item): Baixa | null {
  const { restante } = situacao(item);
  return restante > 0 ? darBaixa(ref, item, restante) : null;
}

export function desfazerBaixa(ref: Ref, item: Item, baixa: Baixa): void {
  gravarComHistorico(ref, {
    descricao: `Desfazer a baixa de ${mostrarQuantidade(baixa.quantidade)} em ${nome(ref, item)}`,
    itemId: item.id, tipo: 'estorno', quantidade: -baixa.quantidade, alvo: baixa.id,
    histId: `estorno_${baixa.id}`, // endereço fixo: impede desfazer a mesma baixa duas vezes
  });
}

/**
 * Zera o que foi baixado. Se não há nada baixado, não grava.
 * Desconta o que a pessoa viu na tela: se outra deu baixa no meio tempo, a conta não dá zero,
 * o servidor recusa e a pessoa é avisada, em vez de a baixa da outra sumir.
 */
export function restaurar(ref: Ref, item: Item): void {
  if (item.baixada === 0) return;
  gravarComHistorico(ref, {
    descricao: `Restauração de ${nome(ref, item)}`, itemId: item.id, tipo: 'restauracao', quantidade: -item.baixada,
    campos: [['restauradoEm', serverTimestamp()]],
  });
}

/**
 * Grava só o que mudou; se nada mudou, não grava. Em `valores`, campo que não veio fica como está
 * (para limpar, mande `null`): assim a edição de uma pessoa não apaga o campo que outra preencheu.
 */
export function editarItem(ref: Ref, item: Item, mudancas: Partial<DadosItem>): void {
  if (mudancas.pedida !== undefined) exigirQuantidade(mudancas.pedida);
  const dePara: NonNullable<Historico['mudancas']> = {};
  const campos: Gravacao['campos'] = [];
  const comparar = (campo: string, onde: string | FieldPath, de: Valor = null, para: Valor = null) => {
    if (de === para) return;
    dePara[campo] = { de, para };
    campos.push([onde, para]);
  };
  for (const [id, para] of Object.entries(mudancas.valores ?? {})) comparar(id, new FieldPath('valores', id), item.valores[id], para);
  for (const campo of ['pedida', 'unidade', 'dataPedido'] as const) {
    if (mudancas[campo] !== undefined) comparar(campo, campo, item[campo], mudancas[campo]);
  }
  if (campos.length === 0) return;
  gravarComHistorico(ref, { descricao: `Edição de ${nome(ref, item)}`, itemId: item.id, tipo: 'edicao', mudancas: dePara, campos });
}

/**
 * Leva o item para outra lista: cria lá e exclui aqui, na mesma gravação, que vale inteira ou não vale. O que já tinha saído
 * é baixado lá logo depois, porque item nenhum nasce com baixa. Devolve o código dele na outra lista.
 */
export function levarItem(de: Ref, para: Ref, item: Item, dados: Pick<DadosItem, 'valores' | 'pedida' | 'unidade'>, jaSaiu: number): string {
  exigirQuantidade(dados.pedida);
  const { id } = doc(collection(db, `${caminhoLista(para)}/itens`));
  const lote = writeBatch(db);
  const registro = porNoLote(lote, para, { itemId: id, tipo: 'criacao', novo: itemNovo({ ...dados, dataPedido: item.dataPedido }) });
  porNoLote(lote, de, { itemId: item.id, tipo: 'exclusao', campos: [['excluidoEm', serverTimestamp()]] });
  enviar({ caminho: registro.path, descricao: `Levar ${nome(de, item)} para outra lista`, historicoNovo: true }, () => lote.commit());
  if (jaSaiu > 0) gravarComHistorico(para, { descricao: `Baixa de ${mostrarQuantidade(jaSaiu)} em ${nome(para, dados)}`, itemId: id, tipo: 'baixa', quantidade: jaSaiu });
  return id;
}

/** O contrário de `levarItem`: exclui lá e recupera aqui, também numa gravação só. */
export function trazerItem(de: Ref, para: Ref, item: Item, levadoId: string): void {
  const lote = writeBatch(db);
  porNoLote(lote, para, { itemId: levadoId, tipo: 'exclusao', campos: [['excluidoEm', serverTimestamp()]] });
  const registro = porNoLote(lote, de, { itemId: item.id, tipo: 'recuperacao', campos: [['excluidoEm', null]] });
  enviar({ caminho: registro.path, descricao: `Trazer ${nome(de, item)} de volta`, historicoNovo: true }, () => lote.commit());
}

/** Soma ao pedido (negativo diminui). O resultado precisa ser uma quantidade válida; senão lança `RangeError`. Devolve o `id` do registro. */
export function somarPedido(ref: Ref, item: Item, delta: number): string | null {
  if (delta === 0) return null;
  const para = item.pedida + delta;
  exigirQuantidade(para);
  return gravarComHistorico(ref, {
    descricao: `${delta > 0 ? 'Mais' : 'Menos'} ${mostrarQuantidade(Math.abs(delta))} no pedido de ${nome(ref, item)}`,
    itemId: item.id, tipo: 'edicao', mudancas: { pedida: { de: item.pedida, para } }, campos: [['pedida', increment(delta)]],
  });
}

/** Marca como excluído; nada é apagado de verdade. */
export function excluirItem(ref: Ref, item: Item): void {
  gravarComHistorico(ref, {
    descricao: `Exclusão de ${nome(ref, item)}`, itemId: item.id, tipo: 'exclusao', campos: [['excluidoEm', serverTimestamp()]],
  });
}

export function recuperarItem(ref: Ref, item: Item): void {
  gravarComHistorico(ref, {
    descricao: `Recuperação de ${nome(ref, item)}`, itemId: item.id, tipo: 'recuperacao', campos: [['excluidoEm', null]],
  });
}
