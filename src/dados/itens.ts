// Tudo o que grava item e baixa. Nenhuma função espera o servidor: a tela já mostra a mudança pela
// cópia do aparelho, e pendentes.ts acompanha o envio e avisa se for recusado.
import {
  collection, doc, FieldPath, increment, serverTimestamp, Timestamp, writeBatch, type DocumentSnapshot, type FieldValue,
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
}

/**
 * O único lugar que monta a gravação. O item e o registro no histórico vão no mesmo lote, que vale por
 * inteiro ou não vale: as regras recusam um sem o outro. Devolve o `id` do registro, que é o `ultimo.id` do item.
 */
function gravarComHistorico(ref: Ref, g: Gravacao): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Ninguém entrou no app');
  const { tipo, itemId, quantidade = 0 } = g;
  const historico = collection(db, `${caminhoLista(ref)}/historico`);
  const registro = g.histId ? doc(historico, g.histId) : doc(historico);
  const item = doc(db, `${caminhoLista(ref)}/itens/${itemId}`);
  const em = Timestamp.now();
  const ultimo = { id: registro.id, tipo, uid, em };

  const lote = writeBatch(db);
  lote.set(registro, {
    itemId, tipo, quantidade, alvo: g.alvo ?? null, mudancas: g.mudancas ?? null, uid, em,
    registradoEm: serverTimestamp(), silencioso: false,
  });
  if (g.novo) {
    lote.set(item, { ...g.novo, ultimo });
  } else {
    const campos = [...(g.campos ?? [])];
    // `increment` soma no servidor: duas baixas feitas sem internet se somam, em vez de uma apagar a outra.
    if (quantidade !== 0) campos.push(['baixada', increment(quantidade)]);
    lote.update(item, 'ultimo', ultimo, ...campos.flat());
  }
  enviar({ caminho: registro.path, descricao: g.descricao, historicoNovo: true }, () => lote.commit());
  return registro.id;
}

/** Cria o item e devolve o `id`. Sem data do pedido, usa a de hoje. */
export function criarItem(ref: Ref, dados: Omit<DadosItem, 'dataPedido'> & Partial<Pick<DadosItem, 'dataPedido'>>): string {
  exigirQuantidade(dados.pedida);
  const { id } = doc(collection(db, `${caminhoLista(ref)}/itens`));
  gravarComHistorico(ref, {
    descricao: `Inclusão de ${nome(ref, dados)}`, itemId: id, tipo: 'criacao',
    novo: {
      valores: dados.valores, pedida: dados.pedida, baixada: 0, unidade: dados.unidade, dataPedido: dados.dataPedido || hoje(),
      restauradoEm: null, concluidoEm: null, excluidoEm: null, criadoPor: auth.currentUser?.uid, criadoEm: serverTimestamp(),
    },
  });
  return id;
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
 * Soma ao pedido (negativo diminui). O resultado precisa ser uma quantidade válida; senão lança `RangeError`.
 * Devolve o `id` do registro, ou null se não havia o que somar.
 */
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
