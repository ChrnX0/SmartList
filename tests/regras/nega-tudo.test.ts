import { assertFails, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc } from 'firebase/firestore';
import { afterAll, beforeAll, test } from 'vitest';

let ambiente: RulesTestEnvironment;

beforeAll(async () => {
  // Sem passar as regras aqui: assim valem as que o firebase.json aponta, as mesmas que serão publicadas.
  ambiente = await initializeTestEnvironment({ projectId: 'demo-smartlist' });
  await ambiente.withSecurityRulesDisabled(async (dono) => {
    await setDoc(doc(dono.firestore(), 'empresas/e1'), { nome: 'Teste' });
  });
});

afterAll(() => ambiente?.cleanup());

test('quem entrou com conta não lê, não grava e não apaga', async () => {
  const banco = ambiente.authenticatedContext('ana').firestore();
  await assertFails(getDoc(doc(banco, 'empresas/e1')));
  await assertFails(setDoc(doc(banco, 'empresas/e1'), { nome: 'Outro' }));
  await assertFails(setDoc(doc(banco, 'empresas/e1/listas/l1'), { nome: 'Nova' }));
  await assertFails(deleteDoc(doc(banco, 'empresas/e1')));
});

test('quem não entrou também não lê', async () => {
  const banco = ambiente.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(banco, 'empresas/e1')));
});
