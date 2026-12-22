import { expect, test, type BrowserContext, type Page } from '@playwright/test';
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

/** Abre o app pronto para funcionar sem internet, com a Ana dentro e o item guardado no aparelho. */
async function comAna(page: Page): Promise<Lista> {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await entrarComo(page, ana);
  await expect(page.getByText('Ana')).toBeVisible();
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
  await expect(page.getByText('Bia')).toBeVisible();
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
  await expect(page.getByText('Ana')).toBeVisible();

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
  await nova.reload();
  await expect(nova.getByText('Ana')).toBeVisible();
  await expect(aviso).toBeHidden();
});

test('sair com o app aberto em outra aba limpa as duas, e a outra continua servindo para a Bia', async ({ page, context }) => {
  const ref = await comAna(page);
  const outra = await context.newPage();
  await outra.goto('/');
  await expect(outra.getByText('Ana')).toBeVisible();
  await uidDe(outra);
  await abrirItem(outra, ref);

  await botaoSair(page).click();
  await expect(botaoEntrar(page)).toBeVisible();
  await expect(botaoEntrar(outra)).toBeVisible();
  expect(await guardadoNoAparelho(page)).not.toContain('Morango');

  await entrarComo(outra, bia);
  await expect(outra.getByText('Bia')).toBeVisible();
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
  await page.evaluate((u) => localStorage.setItem('smartlist:limpar', u), uid);
  await page.close();
  const nova = await context.newPage();
  await nova.goto('/');
  await expect(botaoEntrar(nova)).toBeVisible();
  const guardado = await guardadoNoAparelho(nova);
  expect(guardado).not.toContain('Morango');
  expect(guardado).not.toContain(uid);
});
