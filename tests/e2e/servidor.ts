// As Cloud Functions de verdade, sem o emulador delas: o teste escuta o banco e chama cada função de servidor/src
// com o que mudou. Só a entrega do aviso é imitada; quem decide e grava é o código que vai para o Google.
import type { DocumentSnapshot, Query } from '../../servidor/node_modules/firebase-admin/lib/firestore';

type Funcoes = typeof import('../../servidor/src/index');
interface Funcao { run(evento: never): unknown }
const NADA = { exists: false, data: () => undefined };

/** Liga o servidor a uma empresa. `parar` espera o que estiver em andamento e devolve as falhas. */
export async function ligarServidor(empresa: string): Promise<{ parar: () => Promise<unknown[]> }> {
  // O servidor lê isto ao ser carregado. Com o emulador apontado, nenhuma credencial é usada.
  process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
  process.env.GCLOUD_PROJECT = 'demo-smartlist';
  process.env.FUNCTIONS_EMULATOR = 'true'; // nenhum aviso vai ao Google
  const f: Funcoes = await import('../../servidor/src/index');
  const { getFirestore } = await import('../../servidor/src/banco');
  const db = getFirestore();
  const empresaId = empresa.split('/')[1]!;
  const escutas: (() => void)[] = [];
  const andando = new Set<Promise<void>>();
  const falhas: unknown[] = [];

  function escutar(onde: Query, funcoes: Funcao[], params: (id: string) => Record<string, string>, aoChegar?: (id: string) => void) {
    const antes = new Map<string, DocumentSnapshot>();
    escutas.push(onde.onSnapshot((s) => {
      for (const { type, doc } of s.docChanges()) {
        const evento = { params: { empresaId, ...params(doc.id) }, data: { before: antes.get(doc.id) ?? NADA, after: type === 'removed' ? NADA : doc } };
        if (type === 'removed') antes.delete(doc.id);
        else antes.set(doc.id, doc);
        if (type === 'added') aoChegar?.(doc.id);
        for (const funcao of funcoes) {
          const tarefa = Promise.resolve(funcao.run(evento as never)).then(() => {}, (erro) => { falhas.push(erro); });
          andando.add(tarefa);
          void tarefa.finally(() => andando.delete(tarefa));
        }
      }
    }, (erro) => falhas.push(erro)));
  }
  escutar(db.collection(`${empresa}/espacos`), [f.aoMudarAcessoEspaco], (espacoId) => ({ espacoId }));
  escutar(db.collection(`${empresa}/membros`), [f.aoMudarAcessoMembro], (uid) => ({ uid }));
  escutar(db.collection(`${empresa}/convites`), [f.aoMudarConvite], (email) => ({ email }));
  escutar(db.collection(`${empresa}/listas`), [f.aoMudarAcessoLista], (listaId) => ({ listaId }),
    (listaId) => escutar(db.collection(`${empresa}/listas/${listaId}/itens`), [f.aoMudarItem], (itemId) => ({ listaId, itemId })));

  return {
    async parar() {
      while (andando.size > 0) await Promise.all(andando);
      for (const parar of escutas) parar();
      return falhas;
    },
  };
}
