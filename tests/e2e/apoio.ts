import { globSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect, type BrowserContext, type Page } from '@playwright/test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, serverTimestamp, Timestamp, updateDoc, writeBatch, type DocumentData, type Firestore } from 'firebase/firestore';
import { arrumarCampos } from '../../src/dominio/estrutura';
import type { Campo } from '../../src/dominio/tipos';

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

/**
 * A pessoa está dentro do app. Quem tem empresa só vê o próprio nome por um instante, enquanto ela carrega; depois fica o menu,
 * com o código da pessoa, que é o nome que `montarLista` dá.
 */
export async function esperarDentro(page: Page, nome: string, timeout = 20_000) {
  await expect(async () => {
    const uid = await uidDe(page); // na troca de pessoa a página recarrega, e esta pergunta pode cair bem nessa hora
    await expect(page.getByText(nome, { exact: true }).or(page.locator('#lateral .equipe', { hasText: uid })).first()).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout });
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

// ---------- O que fica no disco ----------

/** Tudo o que está guardado no aparelho para este endereço, como texto: bancos do navegador e localStorage. */
export function guardadoNoAparelho(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const achados: unknown[] = [Object.entries(localStorage)];
    for (const { name } of await indexedDB.databases()) {
      const banco = await new Promise<IDBDatabase>((sim, nao) => {
        const pedido = indexedDB.open(name!);
        pedido.onsuccess = () => sim(pedido.result);
        pedido.onerror = () => nao(pedido.error);
      });
      for (const tabela of banco.objectStoreNames) {
        achados.push(await new Promise((sim) => {
          const pedido = banco.transaction(tabela).objectStore(tabela).getAll();
          pedido.onsuccess = () => sim([name, tabela, pedido.result]);
        }));
      }
      banco.close();
    }
    return JSON.stringify(achados);
  });
}

/** Espera a baixa entrar na fila do Firestore: fechar a aba um instante antes disso a perde de verdade (e o app avisa). */
export const naFila = (page: Page) => expect.poll(() => guardadoNoAparelho(page), { intervals: [20] }).toMatch(/"mutations",\[\{/);

/** Mata o navegador de repente, como numa queda de energia. O próprio navegador diz quais processos são dele. */
async function matarNavegador(contexto: BrowserContext) {
  const cdp = await contexto.browser()!.newBrowserCDPSession();
  const { processInfo } = await cdp.send('SystemInfo.getProcessInfo');
  expect(processInfo.some((p) => p.type === 'browser')).toBe(true);
  const ids = processInfo.map((p) => p.id).filter((id) => id > 0); // zero ou negativo mataria um grupo inteiro, inclusive o teste
  for (const id of ids) {
    try { process.kill(id, 'SIGKILL'); } catch { /* já caiu junto com o principal */ }
  }
  const vivo = (id: number) => { try { process.kill(id, 0); return true; } catch { return false; } };
  await expect.poll(() => ids.filter(vivo).length).toBe(0);
}

/**
 * Navegador com o perfil numa pasta do disco, para morrer de repente e abrir de novo com o que sobrou.
 * `abrir` serve para a primeira vez e para depois de `morrer`. No fim, a pasta é apagada.
 */
export async function comPerfil(usar: (perfil: { abrir: () => Promise<BrowserContext>; morrer: () => Promise<void> }) => Promise<void>) {
  const pasta = await mkdtemp(join(tmpdir(), 'perfil-'));
  let contexto: BrowserContext | undefined;
  try {
    await usar({
      abrir: async () => (contexto = await chromium.launchPersistentContext(pasta, {
        baseURL: 'http://localhost:4173', executablePath: process.env.CHROMIUM_PATH || undefined,
      })),
      morrer: async () => {
        await matarNavegador(contexto!);
        await new Promise((r) => setTimeout(r, 1500));
        // No Linux, o navegador morto deixa a trava do perfil, e o próximo não abriria.
        for (const trava of globSync(`${pasta}/Singleton*`)) await rm(trava, { force: true });
      },
    });
  } finally {
    await contexto?.close().catch(() => {});
    // No Windows, os arquivos demoram um instante para ser liberados.
    await rm(pasta, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

// ---------- Peças das telas ----------

/** Conta nova a cada teste: a mesma pessoa em dois testes levaria a empresa de um para o outro. */
export function pessoa(nome: string): Pessoa {
  const sub = `${nome.toLowerCase()}${crypto.randomUUID().slice(0, 8)}`;
  return { sub, nome, email: `${sub}@teste.com` };
}
export const botao = (page: Page, nome: string | RegExp) => page.getByRole('button', { name: nome, exact: true });
export const elo = (page: Page, nome: string | RegExp) => page.getByRole('link', { name: nome, exact: true });
/** Abre a lista pelo menu. O botão traz junto uma amostra dos itens, por isso o nome é só o começo. */
export const naLateral = (page: Page, nome: string) => page.locator('#lateral').getByRole('button', { name: new RegExp(`^${nome}`) });
export const itemNaTela = (page: Page, nome: string) => page.locator('[data-item]').filter({ hasText: nome });
export const titulo = (page: Page, nome: string) => page.getByRole('heading', { name: nome, exact: true });

/**
 * Quem tem empresa encontra o botão Sair em "Equipe e conta"; quem não tem, na primeira tela. Enquanto o app procura a empresa,
 * a primeira tela também tem um Sair, que some quando ela chega: esse não serve.
 */
export async function irParaConta(page: Page) {
  await page.bringToFront(); // com outra aba na frente, o navegador para de desenhar esta e o toque nunca acontece
  await expect(async () => {
    const conta = page.locator('#lateral .equipe, .ao-indice[href="/equipe"]').first();
    if (await conta.isVisible()) await conta.click({ timeout: 1000 });
    await expect(botao(page, 'Sair')).toBeVisible({ timeout: 500 });
    expect(await page.getByText(/^(Procurando sua empresa|Sem internet, não dá para saber se)/).count()).toBe(0);
    await expect(botao(page, 'Sair')).toBeVisible({ timeout: 500 }); // a empresa pode ter chegado entre as duas perguntas
  }).toPass({ timeout: 15_000 });
}
export async function sair(page: Page) {
  await irParaConta(page);
  await botao(page, 'Sair').click();
}

export async function semInternet(page: Page, sem: boolean) {
  await page.context().setOffline(sem);
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(!sem);
}
export async function abrir(page: Page, quem: Pessoa) {
  await page.goto('/');
  await entrarComo(page, quem);
  return uidDe(page);
}
export const tudoEnviado = (page: Page) => expect.poll(() => page.evaluate(() => Object.entries(localStorage)
  .filter(([chave, op]) => chave.startsWith('smartlist:pendente:') && !JSON.parse(op).recusada).length), { timeout: 20_000 }).toBe(0);
export const ler = (caminho: string) => semRegras(async (b) => (await getDoc(doc(b, caminho))).data());
/** Os campos gravados, como a tela os usa: um de cada e em ordem. */
export const camposDe = async (caminho: string) => arrumarCampos((await ler(caminho))!.campos);
export const mudar = (caminho: string, dados: DocumentData) => semRegras((b) => updateDoc(doc(b, caminho), dados));

export const membro = (uid: string, nome: string, organizador = false) => ({ uid, nome, email: `${uid.toLowerCase()}@teste.com`, fotoUrl: '', organizador, avisos: {} });
export const TEXTO: Campo = { id: 'produto', nome: 'Produto', tipo: 'texto', ordem: 0 };
export const PEDIDO: Campo[] = [TEXTO, { id: 'tipo', nome: 'Tipo', tipo: 'escolha', opcoes: [], ordem: 1 },
  { id: 'subtipo', nome: 'Subtipo', tipo: 'escolha', opcoes: [], ordem: 2 }, { id: 'quantidade', nome: 'Quantidade', tipo: 'quantidade', ordem: 3 }];
export const lista = (uids: string[], mais: DocumentData = {}) => ({
  nome: 'Pedido da semana', espacoId: 's1', campos: PEDIDO, agrupamento: [{ campoId: 'tipo' }, { campoId: 'subtipo' }], temQuantidade: true,
  unidades: ['unidade', 'caixa A'], papeis: Object.fromEntries(uids.map((u) => [u, 'editor'])), papeisEspaco: {}, leitores: uids, leitoresRef: [],
  referencias: [], estruturaPor: 'olga', duplicadaDe: null, arquivada: false, concluidaEm: null, criadoPor: 'olga', criadoEm: serverTimestamp(), ...mais,
});
export const espaco = (nome: string, mais: DocumentData = {}) => ({ nome, ordem: 1, papeis: {}, criadores: [], arquivado: false, ...mais });

/** Empresa montada direto no banco. `docs`: o que mais houver, com o caminho a partir da empresa. */
export async function montar(membros: ReturnType<typeof membro>[], docs: Record<string, DocumentData> = {}, nome = 'Sorvetes Teste'): Promise<string> {
  const e = `empresas/m${crypto.randomUUID().slice(0, 12)}`;
  await semRegras(async (b) => {
    const lote = writeBatch(b);
    lote.set(doc(b, e), { nome, criadoPor: 'olga', criadoEm: serverTimestamp() });
    for (const m of [membro('olga', 'Olga', true), ...membros]) lote.set(doc(b, `${e}/membros/${m.uid}`), m);
    for (const [caminho, dados] of Object.entries(docs)) lote.set(doc(b, `${e}/${caminho}`), dados);
    await lote.commit();
  });
  return e;
}

/** Um item como o banco guarda. Quantidades em unidades, não em milésimos. */
export const itemDe = (uid: string, valores: DocumentData, pedida = 1, baixada = 0, mais: DocumentData = {}) => ({
  valores, pedida: Math.round(pedida * 1000), baixada: Math.round(baixada * 1000), unidade: 'caixa A', dataPedido: '2026-12-22', restauradoEm: null,
  concluidoEm: baixada >= pedida ? serverTimestamp() : null, // no app de verdade, quem grava é o servidor
  excluidoEm: null, criadoPor: uid, criadoEm: serverTimestamp(), ultimo: { id: 'h0', tipo: 'criacao', uid, em: Timestamp.now() }, ...mais,
});

/** O menu que abre pelo nome da lista. Já aberto, não toca de novo. */
export async function abrirMenu(page: Page) {
  const menu = page.getByRole('dialog', { name: 'Esta lista' });
  if (!(await menu.isVisible())) await page.locator('#titulo button.titulo').click();
  await expect(menu).toBeVisible();
}
