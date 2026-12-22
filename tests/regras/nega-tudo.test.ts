import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, collectionGroup, getDoc, getDocs } from 'firebase/firestore';
import { expect, test } from 'vitest';
import { como, deleteDoc, doc, montarEmpresa, semConta, semRegras, setDoc } from './apoio';

test('caminho fora do modelo continua fechado, até para organizador', async () => {
  const e = await montarEmpresa();
  const olga = como('olga');
  const fora = [
    'segredos/s1', `${e}/financeiro/f1`, `${e}/espacos/s1/notas/n1`, `${e}/listas/l1/anexos/a1`,
    `${e}/listas/l1/itens/i1/anexos/a1`, `${e}/listas/l1/historico/h0/notas/n1`, `${e}/listas/l1/servidor/referencias`, `${e}/listas/l1/servidor/leitoresRef`, `${e}/membros/olga/segredos/s1`,
  ];
  await semRegras(async (b) => { for (const c of fora) await setDoc(doc(b, c), { nome: 'Teste' }); });
  for (const c of fora) {
    await assertFails(getDoc(doc(olga, c)));
    await assertFails(setDoc(doc(olga, c), { nome: 'Outro' }));
    await assertFails(setDoc(doc(olga, `${c}novo`), { nome: 'Novo' }));
    await assertFails(deleteDoc(doc(olga, c)));
  }
  await assertFails(getDocs(collection(olga, 'empresas')));
  await assertFails(getDocs(collectionGroup(olga, 'itens')));
  await assertFails(getDocs(collectionGroup(olga, 'historico')));
});

test('quem não entrou não lê nada; organizador lê o que é do modelo', async () => {
  const e = await montarEmpresa();
  const caminhos = [e, `${e}/membros/ana`, `${e}/espacos/s1`, `${e}/listas/l1`, `${e}/listas/l1/itens/i1`, `${e}/listas/l1/historico/h0`];
  for (const c of caminhos) {
    await assertFails(getDoc(doc(semConta(), c)));
    await assertFails(getDoc(doc(como('estranho'), c)));
    expect((await assertSucceeds(getDoc(doc(como('olga'), c)))).exists()).toBe(true);
  }
});
