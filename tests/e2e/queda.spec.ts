// O navegador morre de repente, como quando o Android fecha o app: o que a pessoa fez precisa continuar contado,
// e uma recusa precisa ser avisada, uma vez só. O perfil fica no disco para o app abrir de novo com o que sobrou.
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { comPerfil, entrarComo, ler, montarLista, mudar, naFila, semInternet, uidDe } from './apoio';

const ana = { sub: 'ana', email: 'ana@teste.com', nome: 'Ana' };
const recusa = '1 alteração não foi aceita: Baixa de 2 em Morango';
const contagem = 'Sem conexão · 1 alteração pendente';
type Lista = { empresaId: string; listaId: string };

const caminho = (ref: Lista) => `empresas/${ref.empresaId}/listas/${ref.listaId}`;
const baixadaNoServidor = async (ref: Lista) => (await ler(`${caminho(ref)}/itens/i1`))!.baixada as number;
const baixar = (page: Page, ref: Lista) => page.evaluate((r) => window.bancada!.baixar(r, 'i1', 2000), ref);

/** Ana dentro do app, com o item já guardado no aparelho. */
async function comAna(contexto: BrowserContext) {
  const page = contexto.pages()[0]!;
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await entrarComo(page, ana);
  await expect(page.getByText('Ana', { exact: true })).toBeVisible();
  const uid = await uidDe(page);
  const ref = await montarLista([uid]);
  await page.evaluate((r) => window.bancada!.lerItem(r, 'i1'), ref);
  return { page, ref, uid };
}

/** Abre o app no perfil que sobrou. */
async function reabrir(contexto: BrowserContext, sem: boolean): Promise<Page> {
  await contexto.setOffline(sem);
  const page = contexto.pages()[0]!;
  await page.goto('/');
  await expect(page.getByText('Ana', { exact: true })).toBeVisible({ timeout: 20_000 });
  return page;
}

for (const espera of [0, 3000]) {
  test(`morre ${espera} ms depois da baixa: conta a pendência e avisa da recusa uma vez só`, async () => {
    test.setTimeout(120_000);
    await comPerfil(async ({ abrir, morrer }) => {
      let { page, ref, uid } = await comAna(await abrir());
      await semInternet(page, true);
      await baixar(page, ref);
      await page.waitForTimeout(espera);
      await morrer();
      await mudar(caminho(ref), { [`papeis.${uid}`]: 'leitor' }); // a baixa será recusada

      page = await reabrir(await abrir(), true);
      await expect(page.getByText(contagem, { exact: true })).toBeVisible();
      await semInternet(page, false);
      await expect(page.getByText(recusa)).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText(recusa)).toHaveCount(1);
      await expect(page.getByText(/pendente|Enviando/)).toBeHidden();
      expect(await baixadaNoServidor(ref)).toBe(0);

      // Morre logo depois do toque: o aviso já visto não volta.
      await page.getByRole('button', { name: 'Entendi' }).click();
      await expect(page.getByText(recusa)).toBeHidden();
      await page.waitForTimeout(500);
      await morrer();
      page = await reabrir(await abrir(), false);
      await page.waitForTimeout(3000);
      await expect(page.getByText(/aceita|pendente/)).toBeHidden();
    });
  });
}

test('morre com a baixa na fila e ela é aceita: chega ao servidor e ninguém é avisado à toa', async () => {
  test.setTimeout(120_000);
  await comPerfil(async ({ abrir, morrer }) => {
    let { page, ref } = await comAna(await abrir());
    await semInternet(page, true);
    await baixar(page, ref);
    await naFila(page);
    await morrer();

    page = await reabrir(await abrir(), true);
    await expect(page.getByText(contagem, { exact: true })).toBeVisible();
    await semInternet(page, false);
    await expect.poll(() => baixadaNoServidor(ref), { timeout: 20_000 }).toBe(2000);
    await expect(page.getByText(/pendente|Enviando/)).toBeHidden({ timeout: 20_000 });
    await expect(page.getByText(/aceita/)).toBeHidden();
  });
});

test('morre com a recusa na tela, antes de a pessoa ver: ela aparece ao abrir de novo', async () => {
  test.setTimeout(120_000);
  await comPerfil(async ({ abrir, morrer }) => {
    let { page, ref, uid } = await comAna(await abrir());
    await mudar(caminho(ref), { [`papeis.${uid}`]: 'leitor' });
    await baixar(page, ref);
    await expect(page.getByText(recusa)).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(500);
    await morrer();
    page = await reabrir(await abrir(), true); // sem internet: não dá para conferir, só para lembrar
    await expect(page.getByText(recusa)).toHaveCount(1);
    await expect(page.getByText(/pendente/)).toBeHidden();
  });
});
