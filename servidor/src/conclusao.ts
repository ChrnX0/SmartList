// Datas de conclusão do item e da lista. Relê tudo na hora e grava só o que mudou, como em acessos.ts.
import { isDeepStrictEqual } from 'node:util';
import { Timestamp, type DocumentData, type Firestore } from './banco.js';

const MEXEM_NA_CONCLUSAO = ['pedida', 'baixada', 'restauradoEm', 'excluidoEm'];

/** Mudar o nome de um item não conclui nada, e a data gravada pelo próprio servidor também não. */
export const mudaConclusao = (antes: DocumentData | undefined, depois: DocumentData | undefined) =>
  !antes || !depois || MEXEM_NA_CONCLUSAO.some((c) => !isDeepStrictEqual(antes[c], depois[c]));

function conclusaoDoItem(item: DocumentData, agora: Timestamp): Timestamp | null {
  const { pedida, baixada, concluidoEm, restauradoEm, ultimo } = item;
  if (!Number.isFinite(pedida) || !Number.isFinite(baixada) || pedida <= 0 || baixada < pedida) return null;
  // Já concluído: baixa a mais não muda a data. Só muda se foi restaurado depois dela e concluído de novo.
  const restaurado = restauradoEm instanceof Timestamp ? restauradoEm.toMillis() : -Infinity;
  if (concluidoEm instanceof Timestamp && concluidoEm.toMillis() > restaurado) return concluidoEm;
  // A hora do aparelho é a da baixa, mesmo que ela chegue horas depois. Relógio adiantado não marca futuro.
  const em: unknown = ultimo?.em;
  return em instanceof Timestamp && em.toMillis() < agora.toMillis() ? em : agora;
}

export async function recalcularConclusao(db: Firestore, ref: { empresaId: string; listaId: string; itemId: string }, agora: Date): Promise<void> {
  const refLista = db.doc(`empresas/${ref.empresaId}/listas/${ref.listaId}`);
  const itens = refLista.collection('itens');
  const refItem = itens.doc(ref.itemId);

  await db.runTransaction(async (tx) => {
    const [item, lista] = await tx.getAll(refItem, refLista);
    if (!lista?.exists) return;
    const dados = item?.data();
    const concluidoEm = dados ? conclusaoDoItem(dados, Timestamp.fromDate(agora)) : null;
    const naConta = dados !== undefined && (dados.excluidoEm ?? null) === null;

    // A lista conclui quando não sobra item aberto; a data é a do último concluído. Excluídos não contam.
    // Este item ainda não foi gravado, então as buscas o ignoram e ele entra na conta por fora.
    let concluidaEm: Timestamp | null = null;
    if (!naConta || concluidoEm) {
      const ativos = itens.where('excluidoEm', '==', null);
      const outro = (r: FirebaseFirestore.QuerySnapshot) => r.docs.find((d) => d.id !== ref.itemId);
      const aberto = outro(await tx.get(ativos.where('concluidoEm', '==', null).limit(2)));
      if (!aberto) {
        const ultimo: unknown = outro(await tx.get(ativos.orderBy('concluidoEm', 'desc').limit(2)))?.get('concluidoEm');
        const datas = [ultimo, naConta ? concluidoEm : null].filter((d): d is Timestamp => d instanceof Timestamp);
        concluidaEm = datas.sort((a, b) => b.toMillis() - a.toMillis())[0] ?? null;
      }
    }

    if (dados && !isDeepStrictEqual(dados.concluidoEm ?? null, concluidoEm)) tx.update(refItem, { concluidoEm });
    if (!isDeepStrictEqual(lista.get('concluidaEm') ?? null, concluidaEm)) tx.update(refLista, { concluidaEm });
  });
}
