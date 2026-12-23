// Peças usadas por todos os testes das regras. Cada teste cria a própria empresa, então um não atrapalha o outro.
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  deleteDoc, doc, increment, serverTimestamp, setDoc, setLogLevel, Timestamp, updateDoc, writeBatch,
  type DocumentData, type Firestore, type WriteBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll } from 'vitest';
import type { TipoHistorico } from '../../src/dominio/tipos';

setLogLevel('silent'); // as recusas são esperadas; sem isto cada uma imprime um erro

let ambiente: RulesTestEnvironment;
beforeAll(async () => {
  // Sem passar as regras aqui: assim valem as que o firebase.json aponta, as mesmas que serão publicadas.
  ambiente = await initializeTestEnvironment({ projectId: 'demo-smartlist' });
});
afterAll(() => ambiente?.cleanup());

export const emailDe = (uid: string) => `${uid}@teste.com`;

/** O banco visto por uma pessoa que entrou com a conta. */
export const como = (uid: string, conta: Record<string, unknown> = {}): Firestore =>
  ambiente.authenticatedContext(uid, { email: emailDe(uid), email_verified: true, ...conta }).firestore() as unknown as Firestore;
export const semConta = (): Firestore => ambiente.unauthenticatedContext().firestore() as unknown as Firestore;

/** Grava sem passar pelas regras, como fazem as Cloud Functions. */
export const semRegras = (fn: (banco: Firestore) => Promise<unknown>) =>
  ambiente.withSecurityRulesDisabled(async (c) => { await fn(c.firestore() as unknown as Firestore); });

export const novoId = (prefixo = 'x') => prefixo + crypto.randomUUID().replaceAll('-', '').slice(0, 16);

export const membro = (uid: string, mais: DocumentData = {}) =>
  ({ uid, nome: uid, email: emailDe(uid), fotoUrl: '', organizador: false, avisos: {}, ...mais });

export const espaco = (mais: DocumentData = {}) =>
  ({ nome: 'Fábrica', ordem: 1, papeis: {}, criadores: [], arquivado: false, ...mais });

export const lista = (uid: string, mais: DocumentData = {}) => ({
  nome: 'Pedido', espacoId: 's1', campos: [{ id: 'produto', nome: 'Produto', tipo: 'texto', ordem: 0 }], agrupamento: [],
  temQuantidade: true, unidades: ['unidade'], papeis: { [uid]: 'editor' }, papeisEspaco: {}, leitores: [uid],
  leitoresRef: [], referencias: [], estruturaPor: uid, duplicadaDe: null, arquivada: false, concluidaEm: null,
  criadoPor: uid, criadoEm: serverTimestamp(), ...mais,
});

export const convite = (email: string, mais: DocumentData = {}) =>
  ({ email, organizador: false, papeisEspaco: {}, papeisLista: {}, criadoPor: 'olga', nomeEmpresa: 'Sorvetes Teste', convidadoPorNome: 'Olga', ...mais });

export const item = (uid: string, histId: string, mais: DocumentData = {}) => ({
  valores: { produto: 'Morango' }, pedida: 6000, baixada: 0, unidade: 'unidade', dataPedido: '2026-12-22',
  restauradoEm: null, concluidoEm: null, excluidoEm: null, criadoPor: uid, criadoEm: serverTimestamp(),
  ultimo: { id: histId, tipo: 'criacao', uid, em: Timestamp.now() }, ...mais,
});

export const historico = (uid: string, tipo: TipoHistorico, itemId: string, mais: DocumentData = {}) => ({
  itemId, tipo, quantidade: 0, alvo: null, mudancas: tipo === 'edicao' ? { pedida: { de: 6000, para: 7000 } } : null, uid, em: Timestamp.now(),
  registradoEm: serverTimestamp(), silencioso: false, ...mais,
});

/**
 * Empresa pronta, com uma pessoa de cada tipo:
 * olga e otto organizam; na lista l1, ana é editora, bia só dá baixa, leo é leitor, rita lê por referência,
 * eva é editora e davi dá baixa, os dois pelo espaço; caio pode criar listas no espaço s1; nina é membro sem acesso.
 * A lista l2 é só da olga. O item i1 tem pedido 6000 e nada baixado.
 */
export async function montarEmpresa(): Promise<string> {
  const e = `empresas/${novoId('e')}`;
  await semRegras(async (b) => {
    const lote = writeBatch(b);
    lote.set(doc(b, e), { nome: 'Sorvetes Teste', criadoPor: 'olga', criadoEm: serverTimestamp() });
    for (const uid of ['olga', 'otto']) lote.set(doc(b, `${e}/membros/${uid}`), membro(uid, { organizador: true }));
    for (const uid of ['ana', 'bia', 'leo', 'rita', 'eva', 'davi', 'caio', 'nina']) lote.set(doc(b, `${e}/membros/${uid}`), membro(uid));
    lote.set(doc(b, `${e}/espacos/s1`), espaco({ criadores: ['caio'] }));
    lote.set(doc(b, `${e}/espacos/s2`), espaco({ nome: 'Compras' }));
    lote.set(doc(b, `${e}/listas/l1`), lista('olga', {
      papeis: { ana: 'editor', bia: 'baixa', leo: 'leitor' }, papeisEspaco: { eva: 'editor', davi: 'baixa', bia: 'leitor' },
      leitores: ['ana', 'bia', 'leo', 'eva', 'davi'], leitoresRef: ['rita'],
    }));
    lote.set(doc(b, `${e}/listas/l2`), lista('olga', { nome: 'Secreta' }));
    for (const l of ['l1', 'l2']) {
      lote.set(doc(b, `${e}/listas/${l}/itens/i1`), item('olga', 'h0'));
      lote.set(doc(b, `${e}/listas/${l}/historico/h0`), historico('olga', 'criacao', 'i1'));
    }
    await lote.commit();
  });
  return e;
}

export interface Movimento {
  uid: string; tipo: TipoHistorico; id?: string; itemId?: string; quantidade?: number;
  /** Quanto somar em `baixada`; sem dizer, o mesmo que vai no histórico. */
  soma?: number;
  noItem?: DocumentData; noHistorico?: DocumentData; noUltimo?: DocumentData;
}

/** Põe no lote a alteração do item e o registro no histórico, como o app fará. `l` é o caminho da lista. */
export function porMovimento(b: Firestore, lote: WriteBatch, l: string, m: Movimento): void {
  const { uid, tipo, id = novoId('h'), itemId = 'i1', quantidade = 0 } = m;
  lote.set(doc(b, `${l}/historico/${id}`), historico(uid, tipo, itemId, { quantidade, ...m.noHistorico }));
  const ultimo = { id, tipo, uid, em: Timestamp.now(), ...m.noUltimo };
  const alvo = doc(b, `${l}/itens/${itemId}`);
  if (tipo === 'criacao') lote.set(alvo, item(uid, id, { ultimo, ...m.noItem }));
  else lote.update(alvo, { ultimo, ...((m.soma ?? quantidade) !== 0 && { baixada: increment(m.soma ?? quantidade) }), ...m.noItem });
}

export function mover(b: Firestore, l: string, m: Movimento): Promise<void> {
  const lote = writeBatch(b);
  porMovimento(b, lote, l, m);
  return lote.commit();
}

export const baixar = (b: Firestore, l: string, uid: string, quantidade: number, id?: string, mais: Partial<Movimento> = {}) =>
  mover(b, l, { uid, tipo: 'baixa', quantidade, ...(id && { id }), ...mais });

export const estornar = (b: Firestore, l: string, uid: string, alvo: string, quantidade: number, mais: Partial<Movimento> = {}) =>
  mover(b, l, { uid, tipo: 'estorno', id: `estorno_${alvo}`, quantidade: -quantidade, noHistorico: { alvo }, ...mais });

export const restaurar = (b: Firestore, l: string, uid: string, quantidade: number, mais: Partial<Movimento> = {}) =>
  mover(b, l, { uid, tipo: 'restauracao', quantidade: -quantidade, noItem: { restauradoEm: serverTimestamp() }, ...mais });

export { deleteDoc, doc, setDoc, updateDoc, writeBatch };
