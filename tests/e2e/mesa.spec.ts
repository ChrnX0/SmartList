// O caminho inteiro no app de verdade, com o banco do emulador: listas lado a lado, uma lista em cada jeito de ver, sem internet.
import { expect, test, type Page } from '@playwright/test';
import { abrir, botao, espaco, itemDe, ler, lista, membro, montar, mudar, pessoa, tudoEnviado } from './apoio';

const cartao = (page: Page, nome: string) => page.locator('[data-item]').filter({ has: page.getByRole('button', { name: nome, exact: true }) });
const coluna = (page: Page, nome: string) => page.locator('.coluna').filter({ has: page.getByRole('button', { name: `Abrir ${nome}`, exact: true }) });
const linha = (page: Page, nome: string) => page.locator('[data-item]').filter({ hasText: nome });

/** Ana organiza a empresa, com duas listas em duas pastas. */
async function empresa(page: Page) {
  const uid = await abrir(page, pessoa('Ana'));
  const e = await montar([membro(uid, 'Ana', true), membro('B', 'Bia Nogueira')], {
    'espacos/s1': espaco('Loja A'), 'espacos/s2': espaco('Fábrica', { ordem: 2 }),
    'listas/l1': lista([uid], { agrupamento: [{ campoId: 'tipo' }] }),
    'listas/l2': lista([uid], { nome: 'Compras', espacoId: 's2', campos: [{ id: 'insumo', nome: 'Insumo', tipo: 'texto', ordem: 0 }], agrupamento: [], temQuantidade: false, unidades: [] }),
    'listas/l1/itens/i1': itemDe(uid, { produto: 'Chocolate', tipo: 'Picolé', subtipo: 'Skimo' }, 6, 2),
    'listas/l1/itens/i2': itemDe(uid, { produto: 'Flocos', tipo: 'Massa' }, 3),
  });
  await botao(page, 'Todas as listas').click();
  await expect(coluna(page, 'Compras')).toBeVisible();
  return { e, uid };
}

test.describe('no computador', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('inclui, dá baixa, desfaz e arrasta de uma lista para outra', async ({ page }) => {
    const { e } = await empresa(page);
    await page.getByLabel('Novo item em Compras').fill('Copo');
    await page.keyboard.press('Enter');
    await expect(cartao(page, 'Copo')).toBeVisible();
    await botao(page, 'Dar baixa em Flocos').click();
    await expect(page.locator('#avisos')).toContainText('Flocos: feito');
    await expect(cartao(page, 'Flocos')).toBeHidden();
    await page.locator('#avisos').getByRole('button', { name: 'Desfazer' }).click();
    await expect(cartao(page, 'Flocos')).toBeVisible();
    await tudoEnviado(page);
    expect((await ler(`${e}/listas/l1/itens/i2`))!.baixada).toBe(0);

    await cartao(page, 'Chocolate').dragTo(coluna(page, 'Compras').locator('.cartoes'));
    const pergunta = page.getByRole('dialog', { name: 'Levar Chocolate para Compras' });
    await expect(pergunta).toContainText('6 caixa A, já saíram 2');
    await pergunta.getByRole('button', { name: /^Criar as colunas lá/ }).click();
    await expect(coluna(page, 'Compras').getByText('faltam 4 de 6 caixas A')).toBeVisible();
    await tudoEnviado(page);
    expect((await ler(`${e}/listas/l1/itens/i1`))!.excluidoEm).not.toBeNull();
    expect((await ler(`${e}/listas/l2`))!.temQuantidade).toBe(true);
    await page.locator('#avisos').getByRole('button', { name: 'Desfazer' }).click();
    await expect(coluna(page, 'Pedido da semana').getByText('faltam 4 de 6 caixas A')).toBeVisible();
    await tudoEnviado(page);
  });

  test('configura a lista: cor, coluna, opção renomeada nos itens, quadro para todos', async ({ page }) => {
    const { e } = await empresa(page);
    await botao(page, 'Abrir Pedido da semana').click();
    await botao(page, 'Tabela').click();
    await page.locator('.cabeca .titulo').click();
    await botao(page, 'Menta').click();
    await page.getByRole('button', { name: 'Caminhão' }).click();
    await page.keyboard.press('Escape');
    await tudoEnviado(page);
    expect((await ler(`${e}/listas/l1`))!.jeito).toEqual({ cor: 4, icone: 'caminhao' });

    await page.getByTitle('Opções da coluna Tipo').click();
    await botao(page, 'Editar nome, opções e cores').click();
    await page.locator('.op').filter({ hasText: 'Massa' }).click();
    await page.getByLabel('Nome de Massa').fill('Sorvete');
    await page.getByLabel('Nova opção').fill('Bolo');
    await botao(page, 'Salvar').click();
    await expect(linha(page, 'Flocos')).toContainText('Sorvete');
    await tudoEnviado(page);
    expect((await ler(`${e}/listas/l1/itens/i2`))!.valores.tipo).toBe('Sorvete');

    await botao(page, 'Quadro').click();
    await expect(page.locator('.raia')).toHaveCount(3);
    await cartao(page, 'Flocos').dragTo(page.getByRole('region', { name: 'Bolo' }).or(page.locator('.raia[aria-label="Bolo"]')).locator('.cartoes'));
    await expect(page.locator('.raia[aria-label="Bolo"]')).toContainText('Flocos');
    await botao(page, 'Sempre abrir em quadro').click();
    await tudoEnviado(page);
    expect((await ler(`${e}/listas/l1`))!.jeito.modo).toBe('quadro');
    await page.reload();
    await expect(page.locator('.raia').first()).toBeVisible();
  });

  test('cola de uma planilha, guarda uma visão e volta a ela', async ({ page }) => {
    const { e } = await empresa(page);
    await botao(page, 'Abrir Pedido da semana').click();
    await botao(page, 'Tabela').click();
    await page.locator('.cabeca .titulo').click();
    await botao(page, 'Planilha: trazer ou baixar').click();
    await page.getByLabel('Trazer itens').fill('Produto\tTipo\tQuantidade\tCusto\nUva\tPicolé\t4 caixa A\tR$ 12,50\nCreme\tMassa\t2\tR$ 30,00');
    await botao(page, 'Incluir 2 itens').click();
    await expect(linha(page, 'Uva')).toContainText('R$ 12,50');
    await page.getByRole('button', { name: /^Filtrar/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: /^Picolé/ }).click();
    await page.keyboard.press('Escape');
    await expect(linha(page, 'Creme')).toBeHidden();
    await botao(page, 'Guardar como aba').click();
    await page.getByLabel('Nome da aba').fill('Só picolés');
    await page.keyboard.press('Enter');
    await botao(page, 'Todos os itens').click();
    await expect(linha(page, 'Creme')).toBeVisible();
    await botao(page, 'Só picolés').click();
    await expect(linha(page, 'Creme')).toBeHidden();
    await tudoEnviado(page);
    // A opção troca de nome, e a aba guardada continua mostrando os mesmos itens.
    await page.getByTitle('Opções da coluna Tipo').click();
    await botao(page, 'Editar nome, opções e cores').click();
    await page.locator('.op').filter({ hasText: 'Picolé' }).click();
    await page.getByLabel('Nome de Picolé').fill('Palito');
    await botao(page, 'Salvar').click();
    await expect(linha(page, 'Uva')).toContainText('Palito');
    await expect(linha(page, 'Creme')).toBeHidden();
    await tudoEnviado(page);
    await page.reload();
    await expect(linha(page, 'Uva')).toContainText('Palito');
    await expect(linha(page, 'Creme')).toBeHidden();
    expect((await ler(`${e}/listas/l1`))!.campos.some((c: { nome: string; formato?: string }) => c.nome === 'Custo' && c.formato === 'dinheiro')).toBe(true);
  });

  test('o que outra pessoa muda aparece sozinho', async ({ page }) => {
    const { e } = await empresa(page);
    await mudar(`${e}/listas/l2`, { nome: 'Compras do mês', jeito: { cor: 2 } });
    await expect(coluna(page, 'Compras do mês')).toHaveClass(/s2/);
  });
});

test.describe('no celular', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('do zero, sem internet: cria a lista, inclui e dá baixa; tudo chega quando a internet volta', async ({ page, context }) => {
    const { e } = await empresaCelular(page);
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await context.setOffline(true);
    await botao(page, 'Nova lista').tap();
    await page.getByLabel('Nome da lista').fill('Festa');
    await botao(page, 'Criar lista').tap();
    await page.locator('.sugestoes').getByRole('button', { name: 'Tipo', exact: true }).tap();
    await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).tap(); // a coluna abre para já escrever as opções
    await page.waitForTimeout(600); // o toque logo depois de a tela trocar é ignorado de propósito
    await page.locator('.pe').getByRole('button', { name: 'Novo item' }).tap();
    const janela = page.getByRole('dialog', { name: 'Novo item em Festa' });
    await page.waitForTimeout(600);
    await janela.getByRole('button', { name: 'Mais dados' }).tap();
    await page.waitForTimeout(600);
    await janela.getByLabel('Item', { exact: true }).fill('Balão');
    await janela.getByLabel('Achar ou criar em Tipo').fill('Enfeite'); // sem tocar em "Criar"
    await janela.getByRole('button', { name: 'Incluir' }).tap();
    await expect(janela.locator('.postos')).toContainText('Balão entrou na lista');
    await janela.getByRole('button', { name: 'Pronto' }).tap();
    await expect(cartao(page, 'Balão')).toContainText('Enfeite');
    await botao(page, 'Dar baixa em Balão').tap();
    await expect(page.getByText('Tudo feito')).toBeVisible();
    await expect(page.getByText('Sem conexão', { exact: false })).toBeVisible();
    await context.setOffline(false);
    await tudoEnviado(page);
    expect((await ler(e))!.nome).toBe('Sorvetes Teste');
    await page.reload();
    await expect(page.locator('#titulo')).toContainText('Festa');
    await expect(page.getByRole('button', { name: /^Feitos/ })).toBeVisible();
  });

  test('o "voltar" fecha a janela aberta, sem sair do app', async ({ page }) => {
    await empresaCelular(page);
    await botao(page, 'Nova lista').tap();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('button', { name: /^Pedido da semana/ }).tap();
    await expect(page.locator('.trilho')).toBeVisible();
    await page.waitForTimeout(600);
    await page.locator('.pe').getByRole('button', { name: 'Novo item' }).tap();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('.trilho')).toBeVisible();
    await page.goBack();
    await expect(botao(page, 'Nova lista')).toBeVisible();
  });
});
async function empresaCelular(page: Page) {
  const uid = await abrir(page, pessoa('Ana'));
  const e = await montar([membro(uid, 'Ana', true)], { 'espacos/s1': espaco('Loja A'), 'listas/l1': lista([uid]) });
  await expect(page.getByRole('button', { name: /^Pedido da semana/ })).toBeVisible();
  return { e, uid };
}
