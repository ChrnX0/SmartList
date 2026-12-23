import { globSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { entrarComo, montarLista, semRegras, uidDe } from './apoio';

const ana = { sub: 'ana', email: 'ana@teste.com', nome: 'Ana' };
const bia = { sub: 'bia', email: 'bia@teste.com', nome: 'Bia' };
type Lista = { empresaId: string; listaId: string };

const botaoEntrar = (page: Page) => page.getByRole('button', { name: 'Entrar com Google' });
const botaoSair = (page: Page) => page.getByRole('button', { name: 'Sair', exact: true });
const barra = (page: Page, texto: string) => page.getByText(texto, { exact: true });

const abrirItem = (page: Page, ref: Lista) => page.evaluate((r) => window.bancada!.lerItem(r, 'i1'), ref);
const baixar = (page: Page, ref: Lista, q: number) => page.evaluate(([r, n]) => window.bancada!.baixar(r, 'i1', n), [ref, q] as const);
const baixadaNoServidor = (ref: Lista) =>
  semRegras(async (b) => (await getDoc(doc(b, `empresas/${ref.empresaId}/listas/l1/itens/i1`))).get('baixada'));

const recusa = '1 alteração não foi aceita: Baixa de 2 em Morango';
/** A pessoa passa a só ler a lista: a baixa que ela tiver na fila será recusada. */
const retirarPermissao = (ref: Lista, uid: string) =>
  semRegras((b) => updateDoc(doc(b, `empresas/${ref.empresaId}/listas/l1`), { [`papeis.${uid}`]: 'leitor' }));
/** Outra aba do app, já com a Ana dentro e o item na tela. */
async function outraAba(context: BrowserContext, ref: Lista): Promise<Page> {
  const aba = await context.newPage();
  await aba.goto('/');
  await expect(aba.getByText('Ana', { exact: true })).toBeVisible();
  await uidDe(aba);
  await abrirItem(aba, ref);
  return aba;
}

/** Abre o app pronto para funcionar sem internet, com a Ana dentro e o item guardado no aparelho. */
async function comAna(page: Page): Promise<Lista> {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await entrarComo(page, ana);
  await expect(page.getByText('Ana', { exact: true })).toBeVisible();
  const ref = await montarLista([await uidDe(page)]);
  expect((await abrirItem(page, ref)).valores.produto).toBe('Morango');
  return ref;
}

/** Tudo o que está guardado no aparelho para este endereço, como texto: bancos do navegador e localStorage. */
function guardadoNoAparelho(page: Page): Promise<string> {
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
const naFila = (page: Page) => expect.poll(() => guardadoNoAparelho(page), { intervals: [20] }).toMatch(/"mutations",\[\{/);

/** Mata o navegador de repente, como numa queda de energia. O próprio navegador diz quais processos são dele. */
async function matarNavegador(contexto: BrowserContext) {
  const cdp = await contexto.browser()!.newBrowserCDPSession();
  const { processInfo } = await cdp.send('SystemInfo.getProcessInfo');
  expect(processInfo.some((p) => p.type === 'browser')).toBe(true);
  for (const { id } of processInfo) {
    try { process.kill(id, 'SIGKILL'); } catch { /* já caiu junto com o principal */ }
  }
  const vivo = (id: number) => { try { process.kill(id, 0); return true; } catch { return false; } };
  await expect.poll(() => processInfo.filter((p) => vivo(p.id)).length).toBe(0);
}

async function semInternet(context: BrowserContext, page: Page, sem: boolean) {
  await context.setOffline(sem);
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(!sem);
}

test('Ana sai, Bia entra no mesmo aparelho e, sem internet, não vê nada da Ana', async ({ page, context }) => {
  const ref = await comAna(page);
  await semInternet(context, page, true);
  expect((await abrirItem(page, ref)).valores.produto).toBe('Morango'); // o teste enxerga a cópia
  await semInternet(context, page, false);
  expect(await guardadoNoAparelho(page)).toContain('Morango');

  await botaoSair(page).click();
  await expect(botaoEntrar(page)).toBeVisible();
  expect(await guardadoNoAparelho(page)).not.toContain('Morango');
  expect(await guardadoNoAparelho(page)).not.toContain('ana@teste.com');

  await entrarComo(page, bia);
  await expect(page.getByText('Bia', { exact: true })).toBeVisible();
  await semInternet(context, page, true);
  await expect(abrirItem(page, ref)).rejects.toThrow(/offline/);
});

test('com alteração não enviada, avisa antes de sair; ao reconectar, envia', async ({ page, context }) => {
  const ref = await comAna(page);
  await semInternet(context, page, true);
  await baixar(page, ref, 2000);
  await expect(barra(page, 'Sem conexão · 1 alteração pendente')).toBeVisible();

  await botaoSair(page).click();
  const aviso = page.getByRole('dialog');
  await expect(aviso).toContainText('1 alteração ainda não foi enviada');
  for (const botao of await aviso.getByRole('button').all()) expect((await botao.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await aviso.getByRole('button', { name: 'Continuar aqui' }).click();
  await expect(aviso).toBeHidden();
  await expect(page.getByText('Ana', { exact: true })).toBeVisible();

  await semInternet(context, page, false);
  await expect(page.getByText(/pendente|Enviando/)).toBeHidden({ timeout: 20_000 });
  expect(await baixadaNoServidor(ref)).toBe(2000);
});

test('sair mesmo assim descarta o que não foi enviado, sem aviso na volta', async ({ page, context }) => {
  const ref = await comAna(page);
  const uid = await uidDe(page);
  await semInternet(context, page, true);
  await baixar(page, ref, 2000);
  await botaoSair(page).click();
  await page.getByRole('button', { name: 'Sair e perder' }).click();
  await expect(botaoEntrar(page)).toBeVisible();
  expect(await guardadoNoAparelho(page)).not.toContain(uid);
  expect(await guardadoNoAparelho(page)).not.toContain('Morango');

  await semInternet(context, page, false);
  await entrarComo(page, ana);
  expect((await abrirItem(page, ref)).baixada).toBe(0);
  await expect(page.getByText(/não foi aceita|pendente|Enviando/)).toBeHidden();
});

test('app fechado sem internet e permissão retirada: ao reabrir, a recusa aparece e só some com toque', async ({ page, context }) => {
  const ref = await comAna(page);
  await semInternet(context, page, true);
  await baixar(page, ref, 2000);
  await naFila(page);
  await page.close();
  const uid = await semRegras(async (b) => (await getDoc(doc(b, `empresas/${ref.empresaId}`))).get('criadoPor') as string);
  await semRegras((b) => updateDoc(doc(b, `empresas/${ref.empresaId}/listas/l1`), { [`papeis.${uid}`]: 'leitor' }));

  const nova = await context.newPage();
  await nova.goto('/');
  await expect(barra(nova, 'Sem conexão · 1 alteração pendente')).toBeVisible();
  await semInternet(context, nova, false);
  const aviso = nova.getByText('1 alteração não foi aceita: Baixa de 2 em Morango');
  await expect(aviso).toBeVisible({ timeout: 20_000 });
  await expect(nova.getByText(/pendente|Enviando/)).toBeHidden();
  expect(await baixadaNoServidor(ref)).toBe(0);

  await nova.reload();
  await expect(aviso).toBeVisible();
  const entendi = nova.getByRole('button', { name: 'Entendi' });
  expect((await entendi.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await entendi.click();
  await expect(aviso).toBeHidden();
  await expect(nova.getByRole('heading', { name: 'SmartList' })).toBeFocused(); // o botão sumiu; o foco não pode se perder
  await nova.reload();
  await expect(nova.getByText('Ana', { exact: true })).toBeVisible();
  await expect(aviso).toBeHidden();
});

test('sair com o app aberto em outra aba limpa as duas, e a outra continua servindo para a Bia', async ({ page, context }) => {
  const ref = await comAna(page);
  const outra = await context.newPage();
  await outra.goto('/');
  await expect(outra.getByText('Ana', { exact: true })).toBeVisible();
  await uidDe(outra);
  await abrirItem(outra, ref);

  await botaoSair(page).click();
  await expect(botaoEntrar(page)).toBeVisible();
  await expect(botaoEntrar(outra)).toBeVisible();
  expect(await guardadoNoAparelho(page)).not.toContain('Morango');

  await entrarComo(outra, bia);
  await expect(outra.getByText('Bia', { exact: true })).toBeVisible();
  const daBia = await montarLista([await uidDe(outra)]);
  expect((await abrirItem(outra, daBia)).valores.produto).toBe('Morango');
});

test('uma aba travada impede apagar o banco, mas o conteúdo some mesmo assim', async ({ page, context }) => {
  await comAna(page);
  // Aba que segura o banco aberto e ignora o pedido de fechar, como uma aba congelada pelo celular.
  const travada = await context.newPage();
  await travada.goto('/icones/icone.svg');
  await travada.evaluate(async () => {
    const nome = (await indexedDB.databases()).map((b) => b.name!).find((n) => n.startsWith('firestore/'))!;
    const pedido = indexedDB.open(nome);
    await new Promise((sim) => { pedido.onsuccess = sim; });
    Object.assign(window, { preso: pedido.result });
  });
  const conteudo = () => travada.evaluate(async () => {
    const { preso } = window as unknown as { preso: IDBDatabase };
    const tudo = await Promise.all([...preso.objectStoreNames].map((t) => new Promise((sim) => {
      const pedido = preso.transaction(t).objectStore(t).getAll();
      pedido.onsuccess = () => sim(pedido.result);
    })));
    return JSON.stringify(tudo);
  });
  expect(await conteudo()).toContain('Morango');

  await botaoSair(page).click();
  await expect(page.getByText('Saindo…', { exact: true })).toBeVisible();
  await expect(botaoEntrar(page)).toBeVisible({ timeout: 20_000 });
  expect(await conteudo()).not.toContain('Morango');
  await travada.close();

  await entrarComo(page, bia);
  const daBia = await montarLista([await uidDe(page)]);
  expect((await abrirItem(page, daBia)).valores.produto).toBe('Morango'); // o banco esvaziado continua utilizável
});

test('app fechado no meio da saída: ao abrir de novo, termina de limpar antes de deixar alguém entrar', async ({ page, context }) => {
  await comAna(page);
  const uid = await uidDe(page);
  // É assim que o aparelho fica se o app fechar logo depois do toque em Sair.
  await page.evaluate((u) => new Promise((sim, nao) => {
    const pedido = indexedDB.open('smartlist');
    pedido.onsuccess = () => {
      const transacao = pedido.result.transaction('controle', 'readwrite');
      transacao.objectStore('controle').put(u, 'saindo');
      transacao.oncomplete = sim;
    };
    pedido.onerror = nao;
  }), uid);
  await page.close();
  const nova = await context.newPage();
  await nova.goto('/');
  await expect(botaoEntrar(nova)).toBeVisible();
  const guardado = await guardadoNoAparelho(nova);
  expect(guardado).not.toContain('Morango');
  expect(guardado).not.toContain(uid);
});

test('recusa com o aviso de sair aberto aparece nele, e não some sem a pessoa ver', async ({ page, context }) => {
  const ref = await comAna(page);
  const uid = await uidDe(page);
  await semInternet(context, page, true);
  await baixar(page, ref, 2000);
  await botaoSair(page).click();
  const dialogo = page.getByRole('dialog');
  await expect(dialogo).toContainText('1 alteração ainda não foi enviada');
  await retirarPermissao(ref, uid);
  await semInternet(context, page, false);
  await expect(dialogo).toContainText(recusa, { timeout: 20_000 });
  await expect(dialogo).not.toContainText('Tudo foi enviado');

  await dialogo.getByRole('button', { name: 'Continuar aqui' }).click();
  await expect(page.getByText(recusa)).toBeVisible();
  // Sair com a recusa ainda na tela mostra de novo antes de apagar.
  await botaoSair(page).click();
  await expect(dialogo).toContainText(recusa);
  await dialogo.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(botaoEntrar(page)).toBeVisible();
});

test('a sessão da Ana cai sem o botão Sair: Bia entra e não encontra a cópia dela, em nenhuma aba', async ({ page, context }) => {
  const ref = await comAna(page);
  const uid = await uidDe(page);
  const outra = await outraAba(context, ref);
  await semInternet(context, page, true);
  await baixar(page, ref, 2000);
  await naFila(page);
  await page.evaluate(() => window.bancada!.derrubarSessao());
  await expect(botaoEntrar(page)).toBeVisible();
  await expect(botaoEntrar(outra)).toBeVisible();
  await semInternet(context, page, false);

  await entrarComo(page, bia).catch(() => {}); // a página pode recarregar antes de responder
  for (const aba of [page, outra]) {
    await expect(aba.getByText('Bia', { exact: true })).toBeVisible();
    await expect(aba.getByText(/pendente|Enviando|não foi aceita/)).toBeHidden();
  }
  const daBia = await montarLista([await uidDe(page)]);
  for (const aba of [page, outra]) {
    await uidDe(aba);
    expect((await abrirItem(aba, daBia)).valores.produto).toBe('Morango'); // o banco funciona nas duas
  }
  await semInternet(context, page, true);
  for (const aba of [page, outra]) await expect(abrirItem(aba, ref)).rejects.toThrow(/offline/);
  expect(await guardadoNoAparelho(page)).toContain(uid); // só o registro da baixa, para avisar a Ana
  await semInternet(context, page, false);

  await botaoSair(page).click();
  await expect(botaoEntrar(page)).toBeVisible();
  await entrarComo(page, ana);
  await expect(page.getByText(recusa)).toBeVisible({ timeout: 20_000 });
});

test('a sessão cai e a mesma pessoa volta: nada é apagado e a baixa chega', async ({ page, context }) => {
  const ref = await comAna(page);
  await semInternet(context, page, true);
  await baixar(page, ref, 2000);
  await naFila(page);
  await page.evaluate(() => window.bancada!.derrubarSessao());
  await expect(botaoEntrar(page)).toBeVisible();
  await semInternet(context, page, false);
  await entrarComo(page, ana);
  await expect(page.getByText('Ana', { exact: true })).toBeVisible();
  await expect.poll(() => baixadaNoServidor(ref), { timeout: 20_000 }).toBe(2000);
  await expect(page.getByText(/pendente|Enviando|aceita/)).toBeHidden({ timeout: 20_000 });
});

test('registro perdido numa queda: sair pergunta ao Firestore e avisa que pode haver algo a enviar', async ({ page, context }) => {
  const ref = await comAna(page);
  await semInternet(context, page, true);
  await baixar(page, ref, 2000);
  await naFila(page);
  // O navegador morreu antes de gravar o localStorage no disco; a fila do Firestore ficou.
  await page.evaluate(() => Object.keys(localStorage).filter((c) => c.startsWith('smartlist:pendente:')).forEach((c) => localStorage.removeItem(c)));
  await page.reload();
  await uidDe(page);
  await expect(barra(page, 'Sem conexão')).toBeVisible();
  await botaoSair(page).click();
  const dialogo = page.getByRole('dialog');
  await expect(dialogo).toContainText('Pode haver alterações que ainda não foram enviadas');
  await expect(dialogo.getByRole('button', { name: 'Sair e perder' })).toBeVisible();

  await semInternet(context, page, false);
  await expect(dialogo).toContainText('Não há mais nada para enviar', { timeout: 20_000 });
  expect(await baixadaNoServidor(ref)).toBe(2000);
});

for (const recusar of [false, true]) {
  test(`a aba que gravou fecha antes do envio: a outra resolve sozinha (${recusar ? 'recusada' : 'aceita'})`, async ({ page, context }) => {
    const ref = await comAna(page);
    const uid = await uidDe(page);
    const outra = await outraAba(context, ref);
    await semInternet(context, page, true);
    await baixar(page, ref, 2000);
    await expect(barra(outra, 'Sem conexão · 1 alteração pendente')).toBeVisible();
    await naFila(page);
    await page.close();
    if (recusar) await retirarPermissao(ref, uid);
    await context.setOffline(false);
    await expect(outra.getByText(/pendente|Enviando/)).toBeHidden({ timeout: 25_000 });
    if (recusar) await expect(outra.getByText(recusa)).toBeVisible();
    else await expect(outra.getByText(/aceita/)).toBeHidden();
    expect(await baixadaNoServidor(ref)).toBe(recusar ? 0 : 2000);
  });
}

test('recusa aparece em todas as abas, some das duas com um toque, e sair pela outra aba a mostra antes', async ({ page, context }) => {
  const ref = await comAna(page);
  const uid = await uidDe(page);
  const outra = await outraAba(context, ref);
  await retirarPermissao(ref, uid);
  await baixar(page, ref, 2000);
  await expect(page.getByText(recusa)).toBeVisible();
  await expect(outra.getByText(recusa)).toBeVisible();
  await botaoSair(outra).click();
  await expect(outra.getByRole('dialog')).toContainText(recusa);
  await outra.getByRole('button', { name: 'Continuar aqui' }).click();
  await outra.getByRole('button', { name: 'Entendi' }).click();
  await expect(outra.getByText(recusa)).toBeHidden();
  await expect(page.getByText(recusa)).toBeHidden();
});

test('se não der para apagar os dados, ninguém entra até conseguir', async ({ page }) => {
  // Simula um navegador que não deixa abrir nem apagar o banco das listas.
  await page.addInitScript(() => {
    for (const acao of ['open', 'deleteDatabase'] as const) {
      const original = IDBFactory.prototype[acao] as (...a: unknown[]) => unknown;
      Object.assign(IDBFactory.prototype, {
        [acao](this: IDBFactory, nome: string, ...resto: unknown[]) {
          if (sessionStorage.getItem('travar') && nome.startsWith('firestore/')) throw new DOMException('travado');
          return original.call(this, nome, ...resto);
        },
      });
    }
  });
  await comAna(page);
  await page.evaluate(() => sessionStorage.setItem('travar', 'sim'));
  await botaoSair(page).click();
  await expect(page.getByText('Ainda há dados da conta anterior neste aparelho.')).toBeVisible({ timeout: 25_000 });
  await expect(botaoEntrar(page)).toBeHidden();

  await page.evaluate(() => sessionStorage.removeItem('travar'));
  await page.reload();
  await expect(botaoEntrar(page)).toBeVisible();
  expect(await guardadoNoAparelho(page)).not.toContain('Morango');
});

// ---------- O dono da cópia ----------

test('dono e saída desatualizados no localStorage não apagam a cópia nem a fila de quem está usando', async ({ page, context }) => {
  const ref = await comAna(page);
  await semInternet(context, page, true);
  await baixar(page, ref, 2000);
  await naFila(page);
  // Depois de uma queda o disco pode devolver um localStorage velho, com o que era verdade antes de a Ana entrar.
  await page.evaluate(() => {
    localStorage.setItem('smartlist:dono', 'outra-pessoa');
    localStorage.setItem('smartlist:limpar', 'outra-pessoa');
  });
  await page.reload();
  await expect(page.getByText('Ana', { exact: true })).toBeVisible();
  await uidDe(page);
  expect((await abrirItem(page, ref)).baixada).toBe(2000);
  await semInternet(context, page, false);
  await expect.poll(() => baixadaNoServidor(ref), { timeout: 20_000 }).toBe(2000);
  expect(await page.evaluate(() => localStorage.getItem('smartlist:dono'))).toBeNull();
});

for (const via of ['sair', 'sessão cai']) {
  test(`o navegador morre depois da troca de pessoa (${via}): a baixa da Bia não se perde`, async () => {
    test.setTimeout(120_000);
    const pasta = await mkdtemp(join(tmpdir(), 'perfil-'));
    const abrir = () => chromium.launchPersistentContext(pasta, {
      baseURL: 'http://localhost:4173', executablePath: process.env.CHROMIUM_PATH || undefined,
    });
    let contexto = await abrir();
    try {
      let page = contexto.pages()[0]!;
      await comAna(page);
      await page.waitForTimeout(15_000); // tempo de o navegador levar ao disco o que sabe da Ana
      if (via === 'sair') await botaoSair(page).click();
      else await page.evaluate(() => window.bancada!.derrubarSessao());
      await expect(botaoEntrar(page)).toBeVisible();
      await entrarComo(page, bia).catch(() => {}); // a página pode recarregar antes de responder
      await expect(page.getByText('Bia', { exact: true })).toBeVisible({ timeout: 20_000 });
      const ref = await montarLista([await uidDe(page)]);
      await abrirItem(page, ref);
      await semInternet(contexto, page, true);
      await baixar(page, ref, 2000);
      await naFila(page);
      await page.waitForTimeout(3000);

      await matarNavegador(contexto);
      await new Promise((r) => setTimeout(r, 1500));
      for (const trava of globSync(`${pasta}/Singleton*`)) await rm(trava, { force: true });
      contexto = await abrir();
      await contexto.setOffline(true);
      page = contexto.pages()[0]!;
      await page.goto('/');
      await expect(page.getByText('Bia', { exact: true })).toBeVisible({ timeout: 20_000 });
      await uidDe(page);
      expect((await abrirItem(page, ref)).baixada).toBe(2000);
      await contexto.setOffline(false);
      await expect.poll(() => baixadaNoServidor(ref), { timeout: 20_000 }).toBe(2000);
    } finally {
      await contexto.close().catch(() => {});
      // No Windows, os arquivos demoram um instante para ser liberados.
      await rm(pasta, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  });
}

test('se não der para registrar o novo dono, para e explica, sem recarregar em laço', async ({ page }) => {
  await page.addInitScript(() => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...a) {
      if (sessionStorage.getItem('cheio') && this.transaction.db.name === 'smartlist') throw new DOMException('cheio', 'QuotaExceededError');
      return original.apply(this, a);
    };
  });
  await comAna(page);
  await page.evaluate(() => window.bancada!.derrubarSessao());
  await expect(botaoEntrar(page)).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem('cheio', 'sim'));
  let cargas = 0;
  page.on('load', () => cargas++);
  await entrarComo(page, bia).catch(() => {});
  await expect(page.getByText('Não foi possível preparar este aparelho para a sua conta.')).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(3000);
  expect(cargas).toBeLessThanOrEqual(1);
  await expect(page.getByText('Bia')).toBeHidden();
  expect(await guardadoNoAparelho(page)).not.toContain('Morango');

  await page.evaluate(() => sessionStorage.removeItem('cheio'));
  const tentar = page.getByRole('button', { name: 'Tentar de novo' });
  expect((await tentar.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await tentar.click();
  await expect(page.getByText('Bia', { exact: true })).toBeVisible();
});

test('navegador sem IndexedDB não guarda cópia: entra e sai sem bloqueio', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: undefined }));
  await page.goto('/');
  await entrarComo(page, ana);
  await expect(page.getByText('Ana', { exact: true })).toBeVisible();
  await botaoSair(page).click();
  await expect(botaoEntrar(page)).toBeVisible({ timeout: 20_000 });
  await entrarComo(page, bia);
  await expect(page.getByText('Bia', { exact: true })).toBeVisible();
});

test('outra aba suspensa no meio da limpeza não prende esta para sempre', async ({ page, context }) => {
  test.setTimeout(60_000);
  await comAna(page);
  const suspensa = await context.newPage();
  await suspensa.goto('/icones/icone.svg');
  await suspensa.evaluate(() => { void navigator.locks.request('smartlist:limpeza', () => new Promise(() => {})); });
  await page.evaluate(() => window.bancada!.derrubarSessao());
  await expect(botaoEntrar(page)).toBeVisible();
  await entrarComo(page, bia);
  await expect(page.getByText('Ainda há dados da conta anterior neste aparelho.')).toBeVisible({ timeout: 30_000 });
  await suspensa.close();
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByText('Bia', { exact: true })).toBeVisible({ timeout: 20_000 });
});

test('fechar o aviso de sair devolve o foco ao botão, mesmo depois da espera', async ({ page, context }) => {
  const ref = await comAna(page);
  await semInternet(context, page, true);
  await baixar(page, ref, 2000);
  await naFila(page);
  await page.evaluate(() => Object.keys(localStorage).filter((c) => c.startsWith('smartlist:pendente:')).forEach((c) => localStorage.removeItem(c)));
  await page.reload();
  await uidDe(page);
  await botaoSair(page).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toContainText('Pode haver alterações');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(botaoSair(page)).toBeFocused();
});
