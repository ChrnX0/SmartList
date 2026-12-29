// Várias pessoas na mesma lista, cada papel com o que pode, e as telas para quem não vê bem ou não usa o mouse.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { abrir, botao, espaco, itemDe, ler, lista, membro, montar, mudar, naLateral, pessoa, semInternet, tudoEnviado } from './apoio';

const linha = (page: Page, nome: string) => page.locator('[data-item]').filter({ hasText: nome });

/** Ana organiza; Bia está na lista com o papel dado, no aparelho dela. */
async function dupla(page: Page, browser: Browser, papel: string) {
  const uid = await abrir(page, pessoa('Ana'));
  const daBia = await (await browser.newContext({ baseURL: 'http://localhost:4173', viewport: { width: 1280, height: 800 } })).newPage();
  const bia = await abrir(daBia, pessoa('Bia'));
  const e = await montar([membro(uid, 'Ana', true), membro(bia, 'Bia')], {
    'espacos/s1': espaco('Loja A'),
    'listas/l1': lista([uid, bia], { papeis: { [uid]: 'organizador', [bia]: papel }, agrupamento: [] }),
    'listas/l2': lista([uid, bia], { nome: 'Compras' }),
    'listas/l1/itens/i1': itemDe(uid, { produto: 'Morango', tipo: 'Picolé' }, 10),
    'listas/l1/itens/i2': itemDe(uid, { produto: 'Flocos', tipo: 'Massa' }, 3),
  });
  for (const p of [page, daBia]) { await naLateral(p, 'Pedido da semana').click(); await expect(linha(p, 'Morango')).toBeVisible(); }
  return { e, uid, bia, daBia };
}
/** Baixa de uma parte, pela janela do item. */
async function baixarParte(page: Page, nome: string, q: string) {
  await linha(page, nome).getByTitle('Dar baixa em uma parte').click();
  const janela = page.getByRole('dialog', { name: `Baixa de ${nome}` });
  await janela.getByRole('textbox', { name: 'Quanto saiu agora' }).fill(q);
  await janela.getByRole('button', { name: /^Saiu \d/ }).click();
  await expect(janela).toBeHidden();
}

test.describe('no computador', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('Ana e Bia, sem internet, dão baixa de 1 e 3: ao voltar, as duas veem que faltam 6', async ({ page, browser }) => {
    const { e, daBia } = await dupla(page, browser, 'editor');
    await semInternet(page, true);
    await semInternet(daBia, true);
    await baixarParte(page, 'Morango', '1');
    await baixarParte(daBia, 'Morango', '3');
    await semInternet(page, false);
    await semInternet(daBia, false);
    for (const p of [page, daBia]) { await tudoEnviado(p); await expect(linha(p, 'Morango')).toContainText(/falta[m]? 6/); }
    expect((await ler(`${e}/listas/l1/itens/i1`))!.baixada).toBe(4000);
  });

  test('só ver: nada para incluir, mudar nem dar baixa', async ({ page, browser }) => {
    const { daBia } = await dupla(page, browser, 'leitor');
    await expect(daBia.getByPlaceholder('Novo item')).toHaveCount(0);
    await expect(botao(daBia, 'Dar baixa em Morango')).toBeDisabled();
    await expect(botao(daBia, 'Compartilhar')).toHaveCount(0);
  });

  test('só dá baixa: dá e desfaz a própria, e o servidor aceita', async ({ page, browser }) => {
    const { e, daBia } = await dupla(page, browser, 'baixa');
    await expect(daBia.getByPlaceholder('Novo item')).toHaveCount(0);
    await botao(daBia, 'Dar baixa em Flocos').click();
    await tudoEnviado(daBia);
    expect((await ler(`${e}/listas/l1/itens/i2`))!.baixada).toBe(3000);
    await daBia.locator('#avisos').getByRole('button', { name: 'Desfazer' }).click();
    await tudoEnviado(daBia);
    expect((await ler(`${e}/listas/l1/itens/i2`))!.baixada).toBe(0);
    await expect(daBia.getByText(/não foi aceita/)).toHaveCount(0);
  });

  test('perde o acesso com a lista aberta: tudo some na hora; com o acesso de volta, a lista volta', async ({ page, browser }) => {
    const { e, uid, bia, daBia } = await dupla(page, browser, 'editor');
    await mudar(`${e}/listas/l1`, { papeis: { [uid]: 'organizador' }, leitores: [uid] });
    await expect(daBia.getByText('Morango')).toHaveCount(0, { timeout: 15_000 });
    await expect(naLateral(daBia, 'Pedido da semana')).toHaveCount(0);
    await mudar(`${e}/listas/l1`, { papeis: { [uid]: 'organizador', [bia]: 'leitor' }, leitores: [uid, bia] });
    await naLateral(daBia, 'Pedido da semana').click();
    await expect(linha(daBia, 'Morango')).toBeVisible({ timeout: 20_000 });
  });

  test('só com o teclado: incluir, dar baixa e desfazer', async ({ page }) => {
    const uid = await abrir(page, pessoa('Ana'));
    const e = await montar([membro(uid, 'Ana', true)], { 'espacos/s1': espaco('Loja A'), 'listas/l1': lista([uid], { agrupamento: [] }) });
    await naLateral(page, 'Pedido da semana').focus();
    await page.keyboard.press('Enter');
    await page.getByLabel('Novo item em Pedido da semana').focus();
    await page.keyboard.type('Coco');
    await page.keyboard.press('Enter');
    await expect(linha(page, 'Coco')).toBeVisible();
    await botao(page, 'Dar baixa em Coco').focus();
    await page.keyboard.press('Enter');
    await expect(linha(page, 'Coco')).toBeHidden();
    await page.locator('#avisos').getByRole('button', { name: 'Desfazer' }).focus();
    await page.keyboard.press('Enter');
    await expect(linha(page, 'Coco')).toBeVisible();
    await tudoEnviado(page);
    expect(e).toBeTruthy();
  });
});

/** Só as falhas que impedem ou atrapalham muito. Nenhuma regra está desligada. */
async function conferir(page: Page, onde: string) {
  await page.waitForTimeout(400); // no meio de uma animação, a cor medida não é a final
  const { violations } = await new AxeBuilder({ page }).analyze();
  const graves = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect.soft(graves.map((v) => `${onde}: ${v.id}: ${v.nodes.map((n) => `${n.target.join(' ')} ${n.failureSummary}`).join(' | ')}`)).toEqual([]);
}
for (const tema of ['light', 'dark'] as const) for (const [largura, altura] of [[390, 844], [1366, 768]] as const) {
  test.describe(`conferência automática: ${tema === 'light' ? 'claro' : 'escuro'}, ${largura}px`, () => {
    test.use({ colorScheme: tema, viewport: { width: largura, height: altura }, hasTouch: largura < 600 });
    test('cada tela e cada janela', async ({ page }) => {
      test.setTimeout(90_000);
      await page.goto('/');
      await expect(botao(page, 'Entrar com Google')).toBeVisible();
      await conferir(page, 'entrar');
      const uid = await abrir(page, pessoa('Ana'));
      await expect(botao(page, 'Criar empresa')).toBeVisible();
      await conferir(page, 'sem empresa');
      await montar([membro(uid, 'Ana', true), membro('B', 'Bia Nogueira')], {
        'espacos/s1': espaco('Loja A'), 'listas/l1': lista([uid], { agrupamento: [{ campoId: 'tipo' }] }), 'listas/l2': lista([uid], { nome: 'Compras' }),
        'listas/l1/itens/i1': itemDe(uid, { produto: 'Chocolate', tipo: 'Picolé', subtipo: 'Skimo' }, 6, 2), 'listas/l1/itens/i2': itemDe(uid, { produto: 'Flocos', tipo: 'Massa' }, 3),
      });
      await expect(naLateral(page, 'Pedido da semana')).toBeVisible();
      await conferir(page, 'menu e quadro');
      await botao(page, 'Nova lista').first().click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await conferir(page, 'nova lista');
      await page.keyboard.press('Escape');
      await naLateral(page, 'Pedido da semana').click();
      await expect(linha(page, 'Chocolate')).toBeVisible();
      for (const modo of ['Galeria', 'Calendário', 'Quadro', largura < 600 ? 'Lista' : 'Tabela']) {
        await page.getByRole('group', { name: 'Ver esta lista como' }).getByRole('button', { name: modo }).click();
        await conferir(page, `lista em ${modo}`);
      }
      for (const nome of ['Organizar', 'Filtrar', 'Colunas']) {
        const abre = page.getByRole('toolbar', { name: 'Como ver esta lista' }).getByRole('button', { name: nome });
        if (!(await abre.count())) continue;
        await abre.click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await conferir(page, nome);
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
      }
      await page.locator('#titulo button.titulo').click();
      await conferir(page, 'opções da lista');
      await page.keyboard.press('Escape');
      await linha(page, 'Chocolate').getByRole('button', { name: /^(Abrir )?Chocolate$/ }).first().click();
      await expect(page.locator('dialog[open], .presa')).toBeVisible(); // no notebook, o item abre ao lado da lista
      await conferir(page, 'item');
      await page.keyboard.press('Escape');
      await page.goto('/equipe');
      await expect(botao(page, 'Sair')).toBeVisible();
      await conferir(page, 'equipe e conta');
    });
  });
}
