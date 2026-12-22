// Atalhos para os testes no navegador, enquanto as telas das listas não existem. Só entra na versão do emulador.
import { doc, getDoc } from 'firebase/firestore';
import type { Item } from '../dominio/tipos';
import { auth, db } from './firebase';
import { darBaixa, ler, type Ref } from './itens';

const lerItem = async (ref: Ref, itemId: string) =>
  ler<Item>(await getDoc(doc(db, `empresas/${ref.empresaId}/listas/${ref.listaId}/itens/${itemId}`)));

export const bancada = {
  uid: () => auth.currentUser?.uid,
  /** O item como o aparelho o vê; sem internet, vem da cópia guardada. */
  lerItem,
  async baixar(ref: Ref, itemId: string, milesimos: number) {
    darBaixa({ ...ref, titulo: (i) => String(i.valores.produto) }, await lerItem(ref, itemId), milesimos);
  },
};

declare global {
  interface Window { bancada?: typeof bancada }
}
window.bancada = bancada;
