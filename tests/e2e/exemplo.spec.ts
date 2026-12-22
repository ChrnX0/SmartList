// A tela de exemplo confere a base visual num navegador de verdade: janela, foco e medidas não existem no jsdom.
import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

const numero = (page: Page) => page.getByRole('button', { name: /^Chocolate: restam/ });
const folha = (page: Page) => page.getByRole('dialog', { name: 'Baixa de Chocolate' });

/** O que está errado nas medidas: rolagem de lado, texto cortado ou alvo de toque pequeno. */
const defeitos = (page: Page) => page.evaluate(() => {
  const lista: string[] = [];
  const largura = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > largura) lista.push(`rola de lado: ${document.documentElement.scrollWidth}`);
  if (!document.querySelector('main li')) lista.push('a lista não apareceu');
  const visiveis = [...document.querySelectorAll<HTMLElement>('main *')].filter((e) => !e.closest('[inert]') && e.getClientRects().length > 0);
  for (const e of visiveis) {
    const r = e.getBoundingClientRect();
    const nome = `${e.tagName} "${(e.getAttribute('aria-label') ?? e.textContent ?? '').slice(0, 40)}"`;
    if (r.width > 0 && (r.left < -0.5 || r.right > largura + 0.5)) lista.push(`fora da tela: ${nome}`);
    if (e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1) lista.push(`cortado: ${nome}`);
    if (e.matches('button, input') && (r.width < 47.5 || r.height < 47.5)) lista.push(`toque pequeno: ${nome} ${r.width}x${r.height}`);
  }
  // Dois botões da mesma linha nunca podem ocupar o mesmo lugar.
  for (const linha of document.querySelectorAll('li')) {
    if (linha.closest('[inert]')) continue;
    const caixas = [...linha.querySelectorAll('button')].map((b) => [b, b.getBoundingClientRect()] as const);
    caixas.forEach(([a, ra], i) => caixas.slice(i + 1).forEach(([b, rb]) => {
      if (Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left) > 1 && Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top) > 1) {
        lista.push(`sobrepostos: ${a.getAttribute('aria-label')} e ${b.getAttribute('aria-label')}`);
      }
    }));
  }
  return lista;
});

test('a folha recebe o foco, fecha com Esc e devolve o foco', async ({ page }) => {
  await page.goto('/exemplo');
  await numero(page).focus();
  await page.keyboard.press('Enter');
  await expect(folha(page).getByRole('textbox', { name: /Quanto/ })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(folha(page)).toBeHidden();
  await expect(numero(page)).toBeFocused();
  // Abre de novo: quem controla a folha soube que ela fechou.
  await page.keyboard.press('Enter');
  await expect(folha(page)).toBeVisible();
  await folha(page).getByRole('button', { name: 'Fechar' }).click();
  await expect(folha(page)).toBeHidden();
});

test('tocar fora fecha a folha; tocar dentro ou arrastar para fora, não', async ({ page }) => {
  await page.goto('/exemplo');
  await numero(page).click();
  await folha(page).getByRole('heading').click();
  await expect(folha(page)).toBeVisible();
  // Selecionar o número arrastando o dedo para fora não pode jogar fora o que foi digitado.
  const campo = (await folha(page).getByRole('textbox').boundingBox())!;
  await page.mouse.move(campo.x + 20, campo.y + 20);
  await page.mouse.down();
  await page.mouse.move(180, 20);
  await page.mouse.up();
  await expect(folha(page)).toBeVisible();

  await page.mouse.click(180, 20);
  await expect(folha(page)).toBeHidden();
  await expect(numero(page)).toBeFocused();
});

test('a baixa parcial mostra o resultado antes de confirmar e recusa texto inválido', async ({ page }) => {
  await page.goto('/exemplo');
  await numero(page).click();
  const campo = folha(page).getByRole('textbox');
  await campo.fill('3');
  await expect(folha(page)).toContainText('Vai faltar 1');
  await campo.fill('6');
  await expect(folha(page)).toContainText('2 a mais');
  await campo.fill('abc');
  await folha(page).getByRole('button', { name: 'Dar baixa' }).click();
  await expect(folha(page).getByRole('alert')).toContainText('Digite um número');
  await campo.fill('3');
  await folha(page).getByRole('button', { name: 'Dar baixa de 3' }).click();
  await expect(folha(page)).toBeHidden();
  await expect(page.getByRole('button', { name: /^Chocolate: restam 1 de 6/ })).toBeFocused();
});

test('os cabeçalhos do grupo ficam no alto ao rolar', async ({ page }) => {
  await page.goto('/exemplo');
  await page.getByRole('listitem', { name: 'Uva' }).evaluate((e) => e.scrollIntoView({ block: 'center' }));
  const tipo = (await page.getByRole('button', { name: /^Picolé/ }).boundingBox())!;
  const subtipo = (await page.getByRole('button', { name: /^Tradicionais/ }).boundingBox())!;
  expect(Math.abs(tipo.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(subtipo.y - (tipo.y + tipo.height))).toBeLessThanOrEqual(1);
});

for (const [largura, fonte] of [[360, 16], [320, 16], [360, 32], [320, 32]] as const) {
  test(`nada cortado nem sobreposto com ${largura}px e letra de ${fonte}px`, async ({ page, context }) => {
    await page.setViewportSize({ width: largura, height: 740 });
    // Igual a mudar o tamanho da letra nas configurações do navegador.
    await (await context.newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: fonte } });
    await page.goto('/exemplo');
    await expect(numero(page)).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe(`${fonte}px`);
    expect(await defeitos(page)).toEqual([]);
    await page.getByRole('button', { name: /^Baixa de tudo: Morango/ }).click();
    await numero(page).click();
    expect(await defeitos(page)).toEqual([]);
  });
}

test('só o recolher tem animação, e ela some para quem pediu menos movimento', async ({ page }) => {
  await page.goto('/exemplo');
  await expect(numero(page)).toBeVisible();
  const animados = () => page.evaluate(() =>
    [...document.querySelectorAll('body *')].filter((e) => {
      const s = getComputedStyle(e);
      return s.animationName !== 'none' || s.transitionDuration.split(', ').some((d) => parseFloat(d) > 0);
    }).map((e) => (e.closest('h2, h3') ? 'seta' : e.id ? 'conteúdo' : e.outerHTML.slice(0, 80))));
  expect(new Set(await animados())).toEqual(new Set(['seta', 'conteúdo']));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await animados()).toEqual([]);
});
