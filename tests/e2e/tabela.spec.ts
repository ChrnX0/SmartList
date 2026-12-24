// A lista em colunas, no notebook e no monitor: mudar um valor sem abrir o item e organizar pelo nome da coluna.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { abrir, botao, elo, espaco, itemDe, ler, lista, membro, montar, PEDIDO, pessoa, titulo, tudoEnviado } from './apoio';
import { defeitos } from './medidas';

const conferir = async (page: Page, nome: string) => {
  if (process.env.SAIDA) await page.screenshot({ path: `${process.env.SAIDA}/${nome}.png` });
  expect(await defeitos(page)).toEqual([]);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
};
const linha = (page: Page, nome: string) => page.getByRole('listitem', { name: nome, exact: true });
const celula = (page: Page, item: string, campo: string) => linha(page, item).getByRole('button', { name: new RegExp(`^${campo}: `) });
const nomes = (page: Page) => page.locator('[data-item]').evaluateAll((l) => l.map((e) => e.getAttribute('aria-label')));

async function comecar(page: Page, largura: number, altura: number, organiza = true) {
  await page.setViewportSize({ width: largura, height: altura });
  const uid = await abrir(page, pessoa('Ana'));
  const campos = [...PEDIDO, { id: 'prio', nome: 'Prioridade', tipo: 'escolha', opcoes: ['Alta', 'Média', 'Baixa'], ordem: 4 }, { id: 'entrega', nome: 'Entrega', tipo: 'data', ordem: 5 },
    { id: 'obs', nome: 'Observação', tipo: 'texto', ordem: 6 }, { id: 'preco', nome: 'Preço', tipo: 'numero', ordem: 7 }, { id: 'resp', nome: 'Responsável', tipo: 'pessoa', ordem: 8 }];
  const e = await montar([membro(uid, 'Ana', organiza), membro('bia', 'Bia Nogueira')], {
    'espacos/s1': espaco('Loja A'), 'listas/l1': lista([uid, 'bia'], { campos, papeis: { [uid]: 'editor', bia: 'editor' } }),
    'listas/l1/itens/a': itemDe('bia', { produto: 'Uva', tipo: 'Picolé', subtipo: 'Skimos', prio: 'Média', obs: 'Só da caixa nova, com etiqueta' }, 6),
    'listas/l1/itens/b': itemDe('bia', { produto: 'Coco', tipo: 'Picolé', subtipo: 'Skimos', prio: 'Alta', entrega: '2026-12-30' }, 12, 4),
    'listas/l1/itens/c': itemDe('bia', { produto: 'Doce de leite argentino com pedaços de chocolate meio amargo', tipo: 'Sorvete de massa', subtipo: 'Pote de 2 litros' }, 2),
  });
  await elo(page, 'Pedido da semana').last().click();
  await expect(titulo(page, 'Pedido da semana')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Colunas' })).toBeVisible();
  return e;
}

for (const [largura, altura] of [[1100, 700], [1280, 720], [1920, 1080]] as const) {
  test(`muda escolha, texto e data na própria linha: ${largura}px`, async ({ page }) => {
    test.setTimeout(60_000);
    const e = await comecar(page, largura, altura);
    await conferir(page, `tabela-${largura}`);
    // As colunas batem com o cabeçalho, em todas as linhas.
    const x = async (alvo: ReturnType<typeof celula>) => Math.round((await alvo.boundingBox())!.x);
    const cabeca = await x(botao(page, 'Coluna Prioridade'));
    for (const nome of ['Uva', 'Coco', 'Doce de leite argentino com pedaços de chocolate meio amargo']) expect(Math.abs(await x(celula(page, nome, 'Prioridade')) - cabeca)).toBeLessThanOrEqual(1);

    await celula(page, 'Uva', 'Prioridade').click();
    const caixa = page.getByRole('dialog', { name: 'Mudar Prioridade' });
    await expect(caixa).toBeVisible();
    await page.waitForTimeout(550);
    await conferir(page, `celula-escolha-${largura}`);
    await caixa.getByRole('button', { name: 'Baixa', exact: true }).click();
    await expect(caixa).toBeHidden();
    await expect(celula(page, 'Uva', 'Prioridade')).toHaveAccessibleName('Prioridade: Baixa. Mudar');
    await expect(celula(page, 'Uva', 'Prioridade')).toBeFocused();
    if (largura < 1280) return;

    await page.waitForTimeout(550);
    await celula(page, 'Coco', 'Entrega').click();
    await page.getByLabel('Entrega', { exact: true }).fill('2027-01-05');
    await page.keyboard.press('Enter');
    await expect(celula(page, 'Coco', 'Entrega')).toHaveAccessibleName(/Entrega: 05\/01/);

    await page.waitForTimeout(550);
    await celula(page, 'Uva', 'Observação').click();
    await page.getByRole('textbox', { name: 'Observação' }).fill('Tocar fora salva');
    await titulo(page, 'Pedido da semana').click();
    await expect(celula(page, 'Uva', 'Observação')).toHaveAccessibleName('Observação: Tocar fora salva. Mudar');
    await page.waitForTimeout(550);
    await celula(page, 'Uva', 'Observação').click();
    await page.getByRole('textbox', { name: 'Observação' }).fill('Esc desiste');
    await page.keyboard.press('Escape');
    await expect(celula(page, 'Uva', 'Observação')).toHaveAccessibleName('Observação: Tocar fora salva. Mudar');
    await tudoEnviado(page);
    expect((await ler(`${e}/listas/l1/itens/a`))!.valores).toMatchObject({ prio: 'Baixa', obs: 'Tocar fora salva', produto: 'Uva' });
    expect((await ler(`${e}/listas/l1/itens/b`))!.valores).toMatchObject({ entrega: '2027-01-05' });
  });
}

test('o nome da coluna ordena, divide em grupos e esconde; só quem organiza configura', async ({ page }) => {
  test.setTimeout(60_000);
  await comecar(page, 1280, 720);
  const menu = async (coluna: string, acao: string) => {
    await page.waitForTimeout(550);
    await botao(page, new RegExp(`^Coluna ${coluna}`)).click();
    await page.getByRole('dialog').getByRole('button', { name: acao }).click();
  };
  await page.waitForTimeout(550);
  await botao(page, 'Coluna Prioridade').click();
  await page.waitForTimeout(550);
  await conferir(page, 'coluna-menu');
  await page.keyboard.press('Escape');
  await expect(botao(page, 'Coluna Prioridade')).toBeFocused();
  await menu('Produto', 'Ordenar de Z a A');
  expect((await nomes(page)).slice(0, 2)).toEqual(['Uva', 'Coco']);
  await menu('Entrega', 'Esconder');
  await expect(botao(page, 'Coluna Entrega')).toBeHidden();
  await menu('Prioridade', 'Dividir em grupos');
  await expect(botao(page, 'Coluna Prioridade')).toBeHidden();
  await expect(page.getByRole('heading', { name: /Alta/ })).toBeVisible();
  await conferir(page, 'tabela-grupos');
  await botao(page, 'Ver tudo como antes').click();
  await expect(botao(page, 'Coluna Entrega')).toBeVisible();
  await menu('Prioridade', 'Configurar campos');
  await expect(titulo(page, 'Campos de Pedido da semana')).toBeVisible();
});
