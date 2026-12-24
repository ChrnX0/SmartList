// A lista em colunas, no notebook e no monitor: mudar um valor sem abrir o item e organizar pelo nome da coluna.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { collection, getDocs } from 'firebase/firestore';
import { abrir, botao, elo, espaco, itemDe, ler, lista, membro, montar, PEDIDO, pessoa, semRegras, titulo, tudoEnviado } from './apoio';
import { defeitos } from './medidas';

const conferir = async (page: Page, nome: string) => {
  if (process.env.SAIDA) await page.screenshot({ path: `${process.env.SAIDA}/${nome}.png` });
  expect(await defeitos(page)).toEqual([]);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
};
const linha = (page: Page, nome: string) => page.getByRole('listitem', { name: nome, exact: true });
const celula = (page: Page, item: string, campo: string) => linha(page, item).getByRole('button', { name: new RegExp(`^${campo}: `) });
const itensDe = (caminho: string) => semRegras(async (b) => (await getDocs(collection(b, caminho))).docs.map((d) => d.data()));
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

for (const [largura, altura] of [[1100, 700], [1280, 720], [1920, 1080]] as const) {
  test(`inclui na última linha do grupo, um atrás do outro: ${largura}px`, async ({ page }) => {
    test.setTimeout(60_000);
    const e = await comecar(page, largura, altura);
    const nova = page.getByRole('group', { name: 'Incluir em Skimos, de Picolé' });
    const nome = nova.getByRole('textbox', { name: /^Produto/ });
    const antes = (await nova.boundingBox())!.height;
    await nome.fill('Manga');
    expect((await nova.boundingBox())!.height, 'a linha não muda de altura ao escrever').toBe(antes);
    // O que se escreve cai debaixo do nome dos outros itens, e as células, debaixo da coluna.
    const x = async (alvo: ReturnType<Page['locator']>) => (await alvo.boundingBox())!.x;
    expect(Math.abs(await x(nova.getByRole('button', { name: /^Prioridade: / })) - await x(botao(page, 'Coluna Prioridade')))).toBeLessThanOrEqual(1);
    await conferir(page, `nova-${largura}`);

    await nova.getByRole('button', { name: /^Prioridade: / }).click();
    await page.waitForTimeout(550);
    await page.getByRole('dialog', { name: 'Mudar Prioridade' }).getByRole('button', { name: 'Alta', exact: true }).click();
    await expect(nova.getByRole('button', { name: 'Prioridade: Alta. Mudar' })).toBeFocused();
    await nova.getByRole('textbox', { name: 'Quantidade' }).fill('24');
    await page.keyboard.press('Enter');
    await expect(linha(page, 'Manga')).toBeVisible();
    await expect(nome).toBeFocused();
    await expect(nome).toHaveValue('');
    await expect(nova.getByRole('status')).toHaveText('Manga entrou na lista');
    await conferir(page, `nova-entrou-${largura}`);

    // Só o nome e Enter, sem tirar a mão do teclado.
    await page.keyboard.type('Limão');
    await page.keyboard.press('Enter');
    await expect(linha(page, 'Limão')).toBeVisible();
    await expect(nova.getByRole('status')).toHaveText('Limão entrou na lista (2 até agora)');
    // Esc desiste, e sair depois disso não pergunta nada.
    await page.keyboard.type('Engano');
    await page.keyboard.press('Escape');
    await expect(nome).toHaveValue('');
    await tudoEnviado(page);
    const itens = await itensDe(`${e}/listas/l1/itens`);
    const manga = itens.find((i) => i.valores.produto === 'Manga')!;
    expect(manga).toMatchObject({ valores: { produto: 'Manga', tipo: 'Picolé', subtipo: 'Skimos', prio: 'Alta' }, pedida: 24_000 });
    expect(itens.find((i) => i.valores.produto === 'Limão')!.pedida).toBe(1000);
    expect(itens.some((i) => i.valores.produto === 'Engano')).toBe(false);
  });
}

test('na linha de incluir, o erro aparece ali; ao diminuir a janela ou sair, o que foi escrito não se perde', async ({ page }) => {
  test.setTimeout(60_000);
  await comecar(page, 1280, 720);
  const nova = page.getByRole('group', { name: 'Incluir em Skimos, de Picolé' });
  await nova.getByRole('textbox', { name: /^Produto/ }).fill('Manga');
  await nova.getByRole('textbox', { name: 'Quantidade' }).fill('muitos');
  await page.keyboard.press('Enter');
  await expect(nova.getByRole('alert')).not.toBeEmpty();
  await expect(nova.getByRole('textbox', { name: 'Quantidade' })).toBeFocused();
  await conferir(page, 'nova-erro');
  await nova.getByRole('textbox', { name: 'Quantidade' }).fill('3');
  await expect(nova.getByRole('alert')).toBeHidden();
  // A janela encolheu: a tabela sai da tela e a folha continua de onde estava.
  await page.setViewportSize({ width: 800, height: 720 });
  const folha = page.getByRole('dialog', { name: 'Novo item' });
  await expect(folha.getByLabel('Produto')).toHaveValue('Manga');
  await expect(folha.getByRole('button', { name: 'Skimos' })).toHaveAttribute('aria-pressed', 'true');
  await folha.getByRole('button', { name: 'Incluir item' }).click();
  await expect(linha(page, 'Manga')).toBeVisible();
  await page.waitForTimeout(550);
  await folha.getByRole('button', { name: 'Fechar' }).click();

  await page.setViewportSize({ width: 1280, height: 720 });
  await nova.getByRole('textbox', { name: /^Produto/ }).fill('Pela metade');
  await page.goBack();
  await expect(page.getByRole('dialog', { name: 'Descartar o que você mudou?' })).toBeVisible();
  await botao(page, 'Continuar editando').click();
  await expect(folha.getByLabel('Produto')).toHaveValue('Pela metade');
});

test('lista sem grupos e campo obrigatório: a linha mostra o que falta, e o que não tem coluna se completa na folha', async ({ page }) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 1280, height: 720 });
  const uid = await abrir(page, pessoa('Ana'));
  const campos = [PEDIDO[0]!, { id: 'prio', nome: 'Prioridade', tipo: 'escolha', opcoes: ['Alta', 'Baixa'], ordem: 1, obrigatorio: true }, { id: 'obs', nome: 'Observação', tipo: 'texto', ordem: 2 }];
  const e = await montar([membro(uid, 'Ana', true)], {
    'espacos/s1': espaco('Loja A'), 'listas/l1': lista([uid], { campos, agrupamento: [] }), 'listas/l1/itens/a': itemDe(uid, { produto: 'Uva', prio: 'Alta' }, 6),
  });
  await elo(page, 'Pedido da semana').last().click();
  const nova = page.getByRole('group', { name: 'Incluir item' });
  await nova.getByRole('textbox', { name: /^Produto/ }).fill('Manga');
  await page.keyboard.press('Enter');
  await expect(nova.getByRole('alert')).toHaveText('Preencha Prioridade.');
  await expect(nova.getByRole('button', { name: /^Prioridade: vazio/ })).toBeFocused();
  await conferir(page, 'nova-obrigatorio-escuro');
  await page.keyboard.press('Enter');
  await page.getByRole('dialog', { name: 'Mudar Prioridade' }).getByRole('button', { name: 'Baixa', exact: true }).click();
  await nova.getByRole('button', { name: 'Incluir Manga' }).click();
  await expect(linha(page, 'Manga')).toBeVisible();

  // Escondida a coluna, o que falta só cabe na folha: ela abre com o que já foi escrito e diz o que é.
  await page.waitForTimeout(550);
  await botao(page, 'Coluna Prioridade').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Esconder' }).click();
  await nova.getByRole('textbox', { name: /^Produto/ }).fill('Caju');
  await page.keyboard.press('Enter');
  const folha = page.getByRole('dialog', { name: 'Novo item' });
  await expect(folha.getByLabel('Produto')).toHaveValue('Caju');
  await expect(folha.getByText('Preencha Prioridade.')).toBeVisible();
  await folha.getByRole('button', { name: 'Alta', exact: true }).click();
  await folha.getByRole('button', { name: 'Incluir item' }).click();
  await expect(linha(page, 'Caju')).toBeVisible();
  await tudoEnviado(page);
  expect((await itensDe(`${e}/listas/l1/itens`)).find((i) => i.valores.produto === 'Manga')).toMatchObject({ valores: { produto: 'Manga', prio: 'Baixa' }, pedida: 1000 });
});
