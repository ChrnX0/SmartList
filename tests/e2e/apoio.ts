import { globSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect, type BrowserContext, type Page } from '@playwright/test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, serverTimestamp, Timestamp, updateDoc, writeBatch, type DocumentData, type Firestore } from 'firebase/firestore';
import { arrumarCampos } from '../../src/dominio/estrutura';
import { MODELOS } from '../../src/dominio/modelos';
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
export const titulo = (page: Page, nome: string) => page.getByRole('heading', { name: nome, exact: true });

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

// Uma linha por item: quem mexeu por último, produto, pedido, baixado e unidade.
type Linha = [quem: string, produto: string, pedida: number, baixada: number, unidade: string];
const PRODUTOS: [tipo: string, subtipo: string, linhas: Linha[]][] = [
  ['Picolé', 'Tradicionais', [
    ['B', 'Chocolate', 6, 2, 'caixa A'], ['C', 'Morango', 2, 0, 'caixa B'], ['D', 'Coco queimado com castanha', 1250, 0, 'unidade'], ['B', 'Limão', 8, 5, 'caixa A'],
    ['C', 'Uva', 3, 0, 'caixa B'], ['C', 'Maracujá', 10, 12, 'caixa A'], ['B', 'Abacaxi', 4, 4, 'caixa B'],
  ]],
  ['Picolé', 'Skimos', [['D', 'Brigadeiro', 4, 0, 'caixa A'], ['B', 'Leite em pó', 10, 6, 'caixa A'], ['C', 'Paçoca', 2, 0, 'caixa B']]],
  ['Sorvete de massa', 'Pote de 2 litros', [['C', 'Flocos', 24, 0, 'unidade'], ['B', 'Napolitano', 36, 12, 'unidade']]],
  ['Sorvete de massa', 'Balde de 10 litros', [['D', 'Creme', 2.5, 0, 'balde']]],
  ['Casquinhas', 'Pacotes', [['B', 'Casquinha crocante', 12500, 2000, 'unidade']]],
];
// O nome mais comprido e os maiores números que o app aceita.
const GRANDES: typeof PRODUTOS = [['Casquinhas', 'Pacotes', [
  ['C', 'Colherinha', 1e9, 0, 'unidade'], ['D', 'Guardanapo', 999_999_999.999, 0.001, 'unidade'],
  ['D', 'Coco queimado com cobertura de chocolate branco e castanha', 1250, 0, 'unidade'], ['B', 'Canudo', 999_999_999.999, 1e9, 'unidade'],
]]];
const OPCOES: Record<string, string[]> = {
  tipo: ['Picolé', 'Sorvete de massa', 'Casquinhas'], subtipo: ['Tradicionais', 'Skimos', 'Pote de 2 litros', 'Balde de 10 litros', 'Pacotes'],
};

/** Ana entra e abre a lista "Pedido Loja A", com os produtos acima. `numerosGrandes`: também os de medida extrema. */
export async function abrirPedido(page: Page, { papel = 'editor', numerosGrandes = false }: { papel?: string; numerosGrandes?: boolean } = {}) {
  const uid = await abrir(page, pessoa('Ana'));
  const { campos, agrupamento, unidades } = MODELOS.pedidoLoja;
  const itens = (numerosGrandes ? [...PRODUTOS, ...GRANDES] : PRODUTOS).flatMap(([tipo, subtipo, linhas]) => linhas.map(([quem, produto, pedida, baixada, unidade], i) =>
    [`listas/l1/itens/${subtipo.length}-${i}-${produto.length}`, itemDe(quem, { produto, tipo, subtipo }, pedida, baixada, { unidade })] as const));
  const e = await montar([membro(uid, 'Ana'), membro('B', 'Bia Nogueira'), membro('C', 'Caio Prado'), membro('D', 'Duda Reis')], {
    'espacos/s1': espaco('Loja A'),
    'listas/l1': lista([uid], {
      nome: 'Pedido Loja A', papeis: { [uid]: papel }, agrupamento, unidades,
      campos: campos.map((c, ordem) => ({ ...c, ordem, ...(OPCOES[c.id] && { opcoes: OPCOES[c.id] }) })),
    }),
    ...Object.fromEntries(itens),
  });
  await elo(page, 'Pedido Loja A').click();
  await expect(page.getByRole('button', { name: /^Chocolate(, [^:]+)?: falta/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Concluídos/ })).toBeVisible(); // vem em outra busca, um pouco depois
  return { e, uid };
}

/** O ⋯ da lista: compartilhar, campos, nome, arquivar e avisos. Já aberto, não toca de novo. */
export async function abrirMenu(page: Page) {
  const menu = page.getByRole('dialog', { name: 'Opções da lista' });
  if (!(await menu.isVisible())) await botao(page, 'Opções da lista').click();
  await expect(menu).toBeVisible();
}
export async function fecharFolha(page: Page) {
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
}
/** Inclui o item que está na folha e a fecha: ela fica aberta para o próximo. */
export async function incluirEFechar(page: Page) {
  await botao(page, 'Incluir item').click();
  await expect(page.getByRole('dialog').getByRole('status')).toContainText('na lista');
  await fecharFolha(page);
}
