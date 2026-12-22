import type { Page } from '@playwright/test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, serverTimestamp, Timestamp, writeBatch, type Firestore } from 'firebase/firestore';

export interface Pessoa {
  sub: string; // identificador fixo da pessoa na conta de mentira
  email: string;
  nome: string;
}

/** Entra no app com uma conta de mentira, aceita só pelo emulador. */
export async function entrarComo(page: Page, pessoa: Pessoa) {
  await page.waitForFunction(() => 'entrarComo' in window);
  await page.evaluate((dados) => window.entrarComo!(dados), pessoa);
}

/** O uid que o emulador deu a quem entrou nesta página. */
export async function uidDe(page: Page): Promise<string> {
  await page.waitForFunction(() => window.bancada?.uid());
  return page.evaluate(() => window.bancada!.uid()!);
}

/** Mexe no banco sem passar pelas regras, para montar o cenário e conferir o servidor. */
export async function semRegras<T>(fn: (banco: Firestore) => Promise<T>): Promise<T> {
  const ambiente = await initializeTestEnvironment({ projectId: 'demo-smartlist' });
  try {
    let resultado!: T;
    await ambiente.withSecurityRulesDisabled(async (c) => { resultado = await fn(c.firestore() as unknown as Firestore); });
    return resultado;
  } finally {
    await ambiente.cleanup();
  }
}

/** Empresa nova com a lista l1, em que as pessoas dadas são editoras, e o item i1: 6 Morango, nada baixado. */
export async function montarLista(editores: string[]): Promise<{ empresaId: string; listaId: string }> {
  const empresaId = `e${crypto.randomUUID().slice(0, 8)}`;
  const dono = editores[0]!;
  await semRegras(async (b) => {
    const lote = writeBatch(b);
    const e = `empresas/${empresaId}`;
    lote.set(doc(b, e), { nome: 'Sorvetes Teste', criadoPor: dono, criadoEm: serverTimestamp() });
    for (const uid of editores) {
      lote.set(doc(b, `${e}/membros/${uid}`), { uid, nome: uid, email: `${uid}@teste.com`, fotoUrl: '', organizador: false, avisos: {} });
    }
    lote.set(doc(b, `${e}/listas/l1`), {
      nome: 'Pedido', espacoId: 's1', campos: [{ id: 'produto', nome: 'Produto', tipo: 'texto' }], agrupamento: [],
      temQuantidade: true, unidades: [], papeis: Object.fromEntries(editores.map((uid) => [uid, 'editor'])), papeisEspaco: {},
      leitores: editores, leitoresRef: [], referencias: [], estruturaPor: dono, duplicadaDe: null, arquivada: false,
      concluidaEm: null, criadoPor: dono, criadoEm: serverTimestamp(),
    });
    lote.set(doc(b, `${e}/listas/l1/itens/i1`), {
      valores: { produto: 'Morango' }, pedida: 6000, baixada: 0, unidade: '', dataPedido: '2026-12-22', restauradoEm: null,
      concluidoEm: null, excluidoEm: null, criadoPor: dono, criadoEm: serverTimestamp(),
      ultimo: { id: 'h0', tipo: 'criacao', uid: dono, em: Timestamp.now() },
    });
    await lote.commit();
  });
  return { empresaId, listaId: 'l1' };
}
