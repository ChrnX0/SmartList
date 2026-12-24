// A folha de um campo: a cor de cada opção, o que já vem preenchido e o campo obrigatório, do editor até o item gravado.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { abrir, abrirMenu, botao, camposDe, elo, espaco, itemDe, lista, membro, montar, pessoa, titulo, tudoEnviado } from './apoio';
import { defeitos } from './medidas';

const conferir = async (page: Page, nome: string) => {
  expect(await defeitos(page)).toEqual([]);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  if (process.env.SAIDA) await page.screenshot({ path: `${process.env.SAIDA}/${nome}.png` });
};

for (const [largura, altura] of [[320, 640], [390, 844], [1280, 720]] as const) {
  test(`pinta a opção, já vem preenchido e obrigatório: ${largura}px`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: largura, height: altura });
    const uid = await abrir(page, pessoa('Ana'));
    const e = await montar([membro(uid, 'Ana', true), membro('bia', 'Bia Nogueira')], {
      'espacos/s1': espaco('Loja A'), 'listas/l1': lista([uid], { papeis: { [uid]: 'editor' } }),
      'listas/l1/itens/a': itemDe('bia', { produto: 'Uva', tipo: 'Picolé', subtipo: 'Skimos' }, 6),
    });
    await elo(page, 'Pedido da semana').last().click();
    await expect(titulo(page, 'Pedido da semana')).toBeVisible();
    await abrirMenu(page);
    await elo(page, 'Editar campos').click();
    await botao(page, 'Alterar Subtipo').click();
    // Criada ao incluir o item, nunca digitada no editor: aparece do mesmo jeito.
    await expect(page.getByRole('textbox', { name: 'Opções, uma em cada linha' })).toHaveValue('Skimos');
    await botao(page, 'Trocar a cor de Skimos').click();
    await botao(page, 'Azul').click();
    await page.getByRole('combobox', { name: 'Já vem preenchido com' }).selectOption('Skimos');
    await page.waitForTimeout(550);
    await conferir(page, `campo-cor-${largura}`);
    await page.getByRole('button', { name: 'Pronto' }).scrollIntoViewIfNeeded();
    await conferir(page, `campo-fim-${largura}`);
    await botao(page, 'Pronto').click();
    await botao(page, 'Alterar Tipo').click();
    await page.getByRole('checkbox', { name: /^Obrigatório/ }).check();
    await botao(page, 'Pronto').click();
    await page.waitForTimeout(550);
    await conferir(page, `campos-${largura}`);
    await botao(page, 'Salvar campos').click();
    await tudoEnviado(page);
    const gravados = await camposDe(`${e}/listas/l1`);
    expect(gravados.find((c) => c.id === 'subtipo')).toMatchObject({ cores: { Skimos: 5 }, padrao: 'Skimos' });
    expect(gravados.find((c) => c.id === 'tipo')).toMatchObject({ obrigatorio: true });

    await botao(page, 'Novo item').click();
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Skimos', pressed: true })).toBeVisible();
    await page.getByRole('textbox', { name: 'Produto' }).fill('Coco');
    await page.waitForTimeout(550);
    await botao(page, 'Incluir item').click();
    await expect(page.getByRole('alert').filter({ hasText: 'Preencha Tipo.' })).toBeVisible();
    await conferir(page, `item-falta-${largura}`);
    await page.getByRole('dialog').getByRole('button', { name: 'Picolé', exact: true }).click();
    await page.waitForTimeout(550);
    await botao(page, 'Incluir item').click();
    await expect(page.getByText('Coco entrou na lista')).toBeVisible();
  });
}
