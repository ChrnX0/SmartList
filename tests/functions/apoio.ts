// Peças dos testes do servidor. Cada teste cria a própria empresa, então um não atrapalha o outro.
import { getFirestore, initializeApp, Timestamp, type DocumentData, type Firestore } from '../../servidor/src/banco';

const app = initializeApp({ projectId: 'demo-smartlist' });

/** Banco sem gatilhos: aqui o teste chama cada função direto e nada mais mexe nos dados. */
export const direto: Firestore = getFirestore(app, 'direto');
/** Outro sem gatilhos, só para a rotina da madrugada: ela passa por todas as empresas, também as dos outros testes. */
export const daRotina: Firestore = getFirestore(app, 'rotina');
/** Banco principal: aqui os gatilhos de verdade rodam no emulador a cada gravação. */
export const comGatilhos: Firestore = getFirestore(app);

export const novoId = (prefixo = 'x') => prefixo + crypto.randomUUID().replaceAll('-', '').slice(0, 16);

export const membro = (uid: string, mais: DocumentData = {}) =>
  ({ uid, nome: uid, email: `${uid}@teste.com`, fotoUrl: '', organizador: false, avisos: {}, ...mais });

export const espaco = (mais: DocumentData = {}) => ({ nome: 'Fábrica', ordem: 1, papeis: {}, criadores: [], arquivado: false, ...mais });

export const lista = (mais: DocumentData = {}) => ({
  nome: 'Pedido', espacoId: 's1', campos: [], agrupamento: [], temQuantidade: true, unidades: ['unidade'],
  papeis: {}, papeisEspaco: {}, leitores: [], leitoresRef: [], referencias: [], estruturaPor: 'olga', duplicadaDe: null,
  arquivada: false, concluidaEm: null, criadoPor: 'olga', criadoEm: Timestamp.now(), ...mais,
});

export const convite = (uid: string, mais: DocumentData = {}) => ({
  email: `${uid}@teste.com`, organizador: false, papeisEspaco: {}, papeisLista: {}, criadoPor: 'olga',
  nomeEmpresa: 'Sorvetes Teste', convidadoPorNome: 'Olga', ...mais,
});

export const item = (mais: DocumentData = {}) => ({
  valores: {}, pedida: 6000, baixada: 0, unidade: 'unidade', dataPedido: '2026-12-22', restauradoEm: null, concluidoEm: null,
  excluidoEm: null, criadoPor: 'olga', criadoEm: Timestamp.now(), ultimo: { id: 'h0', tipo: 'criacao', uid: 'olga', em: Timestamp.now() }, ...mais,
});

/** Campo que aponta para outra lista. */
export const campoRef = (listaRef: unknown, id = 'produto', mais: DocumentData = {}) => ({ id, nome: 'Produto', tipo: 'referencia', listaRef, ...mais });

export interface Empresa {
  id: string;
  caminho: string;
  gravar: (caminho: string, dados: DocumentData) => Promise<unknown>;
  mudar: (caminho: string, dados: DocumentData) => Promise<unknown>;
  /** Os dados do documento; se ele não existe, um objeto vazio. */
  ler: (caminho: string) => Promise<DocumentData>;
  existe: (caminho: string) => Promise<boolean>;
}

/** Empresa em que olga organiza, e ana, bia e caio são membros sem acesso a nada. O espaço s1 existe. */
export async function novaEmpresa(db: Firestore): Promise<Empresa> {
  const id = novoId('e');
  const caminho = `empresas/${id}`;
  const doc = (c: string) => db.doc(`${caminho}/${c}`);
  const lote = db.batch();
  lote.set(doc('membros/olga'), membro('olga', { organizador: true }));
  for (const uid of ['ana', 'bia', 'caio']) lote.set(doc(`membros/${uid}`), membro(uid));
  lote.set(doc('espacos/s1'), espaco());
  await lote.commit();
  return {
    id, caminho,
    gravar: (c, dados) => doc(c).set(dados),
    mudar: (c, dados) => doc(c).update(dados),
    ler: async (c) => (await doc(c).get()).data() ?? {},
    existe: async (c) => (await doc(c).get()).exists,
  };
}

/** Hora da última gravação: se não mudou, nada foi gravado de novo. */
export const gravadoEm = async (db: Firestore, caminho: string) => (await db.doc(caminho).get()).updateTime?.valueOf();

/**
 * O mesmo banco, mas a primeira transação para depois de ler e antes de gravar.
 * Serve para outra gravação acontecer bem nesse intervalo.
 */
export function comPausa(db: Firestore) {
  let avisarLeitura = () => {};
  let soltar = () => {};
  const leu = new Promise<void>((r) => { avisarLeitura = r; });
  const solto = new Promise<void>((r) => { soltar = r; });
  let primeira = true;
  const pausado = new Proxy(db, {
    get(alvo, nome) {
      if (nome === 'runTransaction') {
        return (fn: (tx: unknown) => Promise<unknown>) => alvo.runTransaction(async (tx) => {
          const resposta = await fn(tx);
          if (primeira) { primeira = false; avisarLeitura(); await solto; }
          return resposta;
        });
      }
      const valor = Reflect.get(alvo, nome, alvo) as unknown;
      return typeof valor === 'function' ? valor.bind(alvo) : valor;
    },
  });
  return { pausado, leu, soltar };
}

/** O mesmo banco, com defeito: a transação de número `n` (a partir de 1) falha. */
export function comFalha(db: Firestore, n: number): Firestore {
  let conta = 0;
  return new Proxy(db, {
    get(alvo, nome) {
      if (nome === 'runTransaction' && ++conta === n) return () => Promise.reject(new Error('falha de propósito'));
      const valor = Reflect.get(alvo, nome, alvo) as unknown;
      return typeof valor === 'function' ? valor.bind(alvo) : valor;
    },
  });
}
