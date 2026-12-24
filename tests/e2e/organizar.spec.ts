// "Filtrar e organizar": o que a pessoa muda no jeito de ver a lista, e que continua depois de recarregar.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { abrir, botao, elo, espaco, itemDe, lista, membro, montar, pessoa, titulo } from './apoio';
import { defeitos } from './medidas';

const linhas = async (page: Page) => page.getByRole('listitem').evaluateAll((l) => l.filter((e) => e.checkVisibility() && !e.closest('nav')).map((e) => e.getAttribute('aria-label')).filter(Boolean));
const folha = (page: Page) => page.getByRole('dialog', { name: 'Filtrar e organizar' });
const conferir = async (page: Page, nome: string) => {
  expect(await defeitos(page)).toEqual([]);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  if (process.env.SAIDA) await page.screenshot({ path: `${process.env.SAIDA}/${nome}.png` });
};

for (const [largura, altura] of [[320, 640], [390, 844], [1280, 720]] as const) {
  test(`filtra, divide de outro jeito e lembra ao recarregar: ${largura}px`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: largura, height: altura });
    const uid = await abrir(page, pessoa('Ana'));
    await montar([membro(uid, 'Ana', false), membro('bia', 'Bia Nogueira')], {
      'espacos/s1': espaco('Loja A'), 'listas/l1': lista([uid], { papeis: { [uid]: 'editor' } }),
      'listas/l1/itens/a': itemDe('bia', { produto: 'Uva', tipo: 'Picolé', subtipo: 'Skimos' }, 6),
      'listas/l1/itens/b': itemDe('bia', { produto: 'Coco', tipo: 'Picolé', subtipo: 'Tradicionais' }, 3),
      'listas/l1/itens/c': itemDe('bia', { produto: 'Flocos', tipo: 'Sorvete de massa', subtipo: 'Pote de 2 litros' }, 2),
    });
    await elo(page, 'Pedido da semana').last().click();
    await expect(titulo(page, 'Pedido da semana')).toBeVisible();
    await botao(page, 'Filtrar e organizar').click();
    await page.waitForTimeout(550);
    await conferir(page, `ver-folha-${largura}`);
    await folha(page).getByRole('button', { name: 'Picolé', exact: true }).click();
    await folha(page).getByRole('button', { name: /Subtipo$/, pressed: true }).first().click();
    await folha(page).getByRole('combobox', { name: 'Ordenar por' }).selectOption({ label: 'Produto, de Z a A' });
    await folha(page).getByRole('button', { name: 'Ver 2 itens' }).click();
    await expect(folha(page)).toBeHidden();
    await page.waitForTimeout(550);
    expect(await linhas(page)).toEqual(['Uva', 'Coco']);
    await conferir(page, `ver-lista-${largura}`);
    expect(await page.evaluate(() => Object.entries(localStorage).filter(([c]) => c.startsWith('smartlist:ver:')).join())).not.toMatch(/Picol/);

    await page.reload();
    await expect(botao(page, 'Tirar o filtro Picolé')).toBeVisible();
    expect(await linhas(page)).toEqual(['Uva', 'Coco']);
    await botao(page, 'Ver tudo como antes').click();
    await expect(page.getByRole('listitem', { name: 'Flocos', exact: true })).toBeVisible();
    await expect(botao(page, 'Ver tudo como antes')).toBeHidden();
  });
}
