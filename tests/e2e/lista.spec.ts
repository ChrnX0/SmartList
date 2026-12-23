// A tela da lista com o banco de verdade (emulador): o que é gravado, o que volta e o que acontece sem internet.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { collection, doc, getDocs, query, setDoc, where, type DocumentData } from 'firebase/firestore';
import { abrir, botao, elo, espaco, itemDe, ler, lista, membro, montar, mudar, PEDIDO, pessoa, semInternet, semRegras, TEXTO, titulo, tudoEnviado } from './apoio';

const linha = (page: Page, nome: string) => page.getByRole('listitem', { name: nome, exact: true });
const numero = (page: Page, nome: string) => page.getByRole('button', { name: new RegExp(`^${nome}: falta`) });
const concluir = (page: Page, nome: string) => botao(page, new RegExp(`^Baixa de tudo: ${nome}`));
const grupo = (page: Page, nome: string) => page.getByRole('button', { name: new RegExp(`^${nome}`) });
const aviso = (page: Page) => page.locator('#avisos');
const folha = (page: Page) => page.getByRole('dialog');
const historicoDe = (e: string, item = 'i1') => semRegras(async (b) =>
  (await getDocs(query(collection(b, `${e}/listas/l1/historico`), where('itemId', '==', item)))).docs.map((d) => d.data() as DocumentData));
const itemNoBanco = (e: string, id = 'i1') => ler(`${e}/listas/l1/itens/${id}`);

/** `nome` entra e abre "Pedido da semana". `itens`: do `id` ao que o banco guarda. */
async function comLista(page: Page, itens: Record<string, DocumentData>, { papel = 'editor', organizador = false, mais = {} as DocumentData, nome = 'Ana' } = {}) {
  const uid = await abrir(page, pessoa(nome));
  const e = await montar([membro(uid, nome, organizador), membro('B', 'Bia Nogueira')], {
    'espacos/s1': espaco('Fábrica'), 'listas/l1': lista([uid], { papeis: { [uid]: papel }, ...mais }),
    ...Object.fromEntries(Object.entries(itens).map(([id, dados]) => [`listas/l1/itens/${id}`, dados])),
  });
  await elo(page, 'Pedido da semana').click();
  await expect(titulo(page, 'Pedido da semana')).toBeVisible();
  return { e, uid };
}
const produto = (nome: string, pedida = 1, baixada = 0) => itemDe('B', { produto: nome, tipo: 'Picolé', subtipo: 'Tradicionais' }, pedida, baixada);

async function baixar(page: Page, nome: string, quanto: string) {
  await numero(page, nome).click();
  await folha(page).getByRole('textbox').fill(quanto);
  await botao(page, `Dar baixa de ${quanto}`).click();
  await expect(folha(page)).toBeHidden();
}

test('baixa parcial, concluir, desfazer e restaurar: cada volta desfaz só o seu, e o histórico fica inteiro', async ({ page }) => {
  const { e, uid } = await comLista(page, { i1: produto('Morango', 6) });
  await baixar(page, 'Morango', '2');
  await expect(botao(page, /^Morango: faltam 4 de 6/)).toBeVisible();
  await expect(aviso(page)).toContainText('Baixa de 2 em Morango');

  await concluir(page, 'Morango').click();
  await expect(aviso(page)).toContainText('Morango concluído');
  await expect(botao(page, /^Morango: falta/)).toBeHidden();
  await grupo(page, 'Concluídos').click();
  await expect(linha(page, 'Morango')).toBeVisible();

  await botao(page, 'Desfazer').click();
  await expect(botao(page, /^Morango: faltam 4 de 6/)).toBeVisible();
  await tudoEnviado(page);
  expect(await itemNoBanco(e)).toMatchObject({ pedida: 6000, baixada: 2000 });

  await concluir(page, 'Morango').click();
  await grupo(page, 'Concluídos').click(); // recolhido de novo: a seção saiu da tela quando ficou vazia
  await botao(page, 'Restaurar Morango').click();
  await expect(botao(page, /^Morango: faltam 6,/)).toBeVisible();
  await tudoEnviado(page);
  expect(await itemNoBanco(e)).toMatchObject({ pedida: 6000, baixada: 0 });
  const tipos = (await historicoDe(e)).map((h) => `${h.tipo} ${h.quantidade ?? ''} ${h.uid === uid}`).sort();
  expect(tipos).toEqual(['baixa 2000 true', 'baixa 4000 true', 'baixa 4000 true', 'estorno -4000 true', expect.stringMatching(/^restauracao .*true$/)]);

  await linha(page, 'Morango').getByRole('button', { name: /Ver histórico$/ }).click();
  await expect(folha(page).getByRole('listitem').first()).toContainText('Ana restaurou o item');
  await expect(folha(page).getByRole('listitem').nth(2)).toContainText('Ana desfez a baixa de 4');
  await expect(folha(page).getByRole('listitem').last()).toContainText('Ana deu baixa de 2');
});

test('excluir mostra "Desfazer", o item fica em Excluídos e volta de lá', async ({ page }) => {
  const { e } = await comLista(page, { i1: produto('Morango', 6, 2), i2: produto('Uva') });
  const excluir = async () => {
    await numero(page, 'Morango').click();
    await botao(page, 'Editar item').click();
    await botao(page, 'Excluir item').click();
    await expect(aviso(page)).toContainText('Morango excluído');
    await expect(linha(page, 'Morango')).toBeHidden();
  };
  await excluir();
  await botao(page, 'Desfazer').click();
  await expect(botao(page, /^Morango: faltam 4 de 6/)).toBeVisible();
  await excluir();
  await grupo(page, 'Excluídos').click();
  await expect(linha(page, 'Morango')).toBeVisible();
  await botao(page, 'Recuperar Morango').click();
  await expect(botao(page, /^Morango: faltam 4 de 6/)).toBeVisible();
  await expect(page.getByText('Nenhum item excluído.')).toBeVisible();
  await tudoEnviado(page);
  expect(await itemNoBanco(e)).toMatchObject({ pedida: 6000, baixada: 2000, excluidoEm: null });
});

test('mudar o pedido depois de uma baixa e tocar em Desfazer reverte só a baixa', async ({ page }) => {
  const { e } = await comLista(page, { i1: produto('Morango', 6) });
  await baixar(page, 'Morango', '2');
  await botao(page, 'Aumentar o pedido de Morango').click();
  await expect(botao(page, /^Morango: faltam 5 de 7/)).toBeVisible();
  await botao(page, 'Desfazer').click();
  await expect(botao(page, /^Morango: faltam 7,/)).toBeVisible();
  await tudoEnviado(page);
  await expect.poll(() => itemNoBanco(e)).toMatchObject({ pedida: 7000, baixada: 0 });
});

test.describe('com o dedo', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('dois toques rápidos no mesmo ponto concluem um item só, e um toque pouco depois vale', async ({ page }) => {
    const { e } = await comLista(page, { i1: produto('Abacaxi', 6), i2: produto('Banana', 3), i3: produto('Caju', 2) });
    const onde = (await concluir(page, 'Abacaxi').boundingBox())!;
    const [x, y] = [onde.x + onde.width / 2, onde.y + onde.height / 2];
    await page.touchscreen.tap(x, y);
    await page.touchscreen.tap(x, y);
    await expect(aviso(page)).toContainText('Abacaxi concluído');
    await expect(numero(page, 'Abacaxi')).toBeHidden();
    await page.touchscreen.tap(x, y); // agora com certeza sobre a Banana, que acabou de subir
    expect(await page.evaluate(([a, b]) => document.elementFromPoint(a!, b!)?.closest('li')?.getAttribute('aria-label'), [x, y])).toBe('Banana');
    await page.waitForTimeout(1000);
    await page.touchscreen.tap(x, y);
    await expect(aviso(page)).toContainText('Banana concluído');
    await tudoEnviado(page);
    expect(await itemNoBanco(e)).toMatchObject({ baixada: 6000 });
    expect(await itemNoBanco(e, 'i2')).toMatchObject({ baixada: 3000 });
    expect(await itemNoBanco(e, 'i3')).toMatchObject({ baixada: 0 });
    expect(await historicoDe(e)).toHaveLength(1);
  });

  test('✓ seguidos em itens diferentes valem todos, na linha vizinha e em outro grupo', async ({ page }) => {
    const { e } = await comLista(page, {
      i1: produto('Abacaxi'), i2: produto('Banana'), i3: produto('Caju'), i4: itemDe('B', { produto: 'Zimbro', tipo: 'Sorvete', subtipo: 'Potes' }),
    });
    const meio = async (nome: string) => { const c = (await concluir(page, nome).boundingBox())!; return c.y + c.height / 2; };
    const entre = await meio('Banana') - await meio('Abacaxi');
    expect(entre).toBeGreaterThanOrEqual(62); // o dobro do que a tela ainda conta como "o mesmo ponto"
    await concluir(page, 'Banana').tap();
    await expect(numero(page, 'Banana')).toBeHidden();
    await concluir(page, 'Abacaxi').tap(); // a de cima, que não saiu do lugar
    await concluir(page, 'Zimbro').tap();
    await expect(aviso(page)).toContainText('Zimbro concluído');
    await tudoEnviado(page);
    for (const [id, baixada] of [['i1', 1000], ['i2', 1000], ['i3', 0], ['i4', 1000]] as const) expect(await itemNoBanco(e, id)).toMatchObject({ baixada });
  });

  test('cinco toques em [+] viram um registro só, e esconder o app grava na hora', async ({ page }) => {
    const { e } = await comLista(page, { i1: produto('Morango', 6) });
    const mais = botao(page, 'Aumentar o pedido de Morango');
    for (let i = 0; i < 5; i++) await mais.tap();
    await expect(botao(page, /^Morango: faltam 11,/)).toBeVisible();
    await expect.poll(async () => (await itemNoBanco(e))!.pedida).toBe(11000);
    expect(await historicoDe(e)).toHaveLength(1);

    await page.clock.install(); // daqui em diante, os 800 ms não passam sozinhos
    await page.clock.pauseAt(new Date(Date.now() + 60_000));
    await mais.tap();
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    // A operação já está guardada no aparelho, sem o relógio ter andado.
    expect(await page.evaluate(() => Object.keys(localStorage).filter((c) => c.startsWith('smartlist:pendente:')).length)).toBe(1);
  });
});

test('lista sem agrupamento não mostra cabeçalho vazio', async ({ page }) => {
  await comLista(page, { i1: itemDe('B', { produto: 'Morango' }, 2), i2: itemDe('B', { produto: 'Uva' }) }, { mais: { agrupamento: [] } });
  await expect(linha(page, 'Morango')).toBeVisible();
  await expect(page.locator('main').getByRole('heading')).toHaveText(['Pedido da semana', 'Excluídos']);
});

test('lista sem itens explica como incluir; o primeiro item criado sem internet fica depois de recarregar e é aceito', async ({ page }) => {
  const { e } = await comLista(page, {}, { mais: { campos: PEDIDO.map((c) => (c.id === 'tipo' ? { ...c, opcoes: ['Picolé', 'Massa'] } : c)) } });
  await expect(page.getByText('Esta lista ainda não tem itens. Toque em + no alto da tela para incluir o primeiro.')).toBeVisible();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect(page.getByText(/^Esta lista ainda não tem itens/)).toBeVisible();
  await semInternet(page, true);
  await botao(page, 'Novo item').click();
  await expect(page.getByRole('textbox', { name: 'Produto' })).toBeFocused();
  await botao(page, 'Incluir item').click();
  await expect(page.getByRole('alert').filter({ hasText: 'Preencha Produto' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Produto' }).fill('Morango');
  await page.getByRole('combobox', { name: 'Tipo', exact: true }).selectOption('Picolé');
  await page.getByRole('textbox', { name: 'Quantidade' }).fill('2,5');
  await page.getByRole('combobox', { name: 'Unidade' }).selectOption('caixa A');
  await botao(page, 'Incluir item').click();
  await expect(botao(page, /^Morango: faltam 2,5, caixa A/)).toBeVisible();
  await page.reload();
  await expect(botao(page, /^Morango: faltam 2,5/)).toBeVisible();
  await semInternet(page, false);
  await tudoEnviado(page);
  await expect(page.getByText(/não foi aceita/)).toBeHidden();
  const itens = await semRegras(async (b) => (await getDocs(collection(b, `${e}/listas/l1/itens`))).docs.map((d) => d.data()));
  expect(itens).toEqual([expect.objectContaining({ valores: { produto: 'Morango', tipo: 'Picolé' }, pedida: 2500, baixada: 0, unidade: 'caixa A' })]);
});

test('editar a data grava só esse campo, e o histórico conta com dia e mês', async ({ page }) => {
  const ano = new Date().getFullYear();
  const campos = [...PEDIDO, { id: 'entrega', nome: 'Entrega', tipo: 'data', ordem: 4 }];
  const { e } = await comLista(page, { i1: itemDe('B', { produto: 'Morango', entrega: `${ano}-01-10` }, 6) }, { mais: { campos } });
  await numero(page, 'Morango').click();
  await botao(page, 'Editar item').click();
  await page.getByLabel('Entrega', { exact: true }).fill(`${ano}-01-12`);
  // Enquanto a folha está aberta, Bia muda o pedido: as duas mudanças têm de valer.
  await mudar(`${e}/listas/l1/itens/i1`, { pedida: 9000 });
  await expect(page.getByRole('textbox', { name: 'Quantidade' })).toHaveValue('9');
  await botao(page, 'Salvar').click();
  await expect(linha(page, 'Morango')).toContainText('Entrega: 12/01');
  await tudoEnviado(page);
  expect(await itemNoBanco(e)).toMatchObject({ pedida: 9000, valores: { produto: 'Morango', entrega: `${ano}-01-12` } });
  await linha(page, 'Morango').getByRole('button', { name: /Ver histórico$/ }).click();
  await expect(folha(page)).toContainText('Ana mudou Entrega de 10/01 para 12/01');
});

test('sair do editor com mudanças pergunta antes, também no "voltar" do celular e no Esc', async ({ page }) => {
  await comLista(page, { i1: produto('Morango', 6) });
  await botao(page, 'Novo item').click();
  await page.getByRole('textbox', { name: 'Produto' }).fill('Uva');
  await page.keyboard.press('Escape');
  await botao(page, 'Continuar editando').click();
  await page.goBack();
  await botao(page, 'Continuar editando').click();
  await expect(page.getByRole('textbox', { name: 'Produto' })).toHaveValue('Uva');
  await page.keyboard.press('Escape');
  await botao(page, 'Descartar').click();
  await expect(folha(page)).toBeHidden();
  await expect(linha(page, 'Uva')).toBeHidden();
  await page.goBack();
  await expect(titulo(page, 'Fábrica')).toBeVisible();
});

test('papel "baixa": dá baixa e desfaz a própria, não a de outra pessoa, e o servidor aceita', async ({ page }) => {
  const { e } = await comLista(page, { i1: produto('Morango', 6) }, { papel: 'baixa' });
  await expect(botao(page, 'Novo item')).toBeHidden();
  await expect(botao(page, /pedido de Morango/)).toHaveCount(0);
  await baixar(page, 'Morango', '2');
  await linha(page, 'Morango').getByRole('button', { name: /Ver histórico$/ }).click();
  await botao(page, 'Desfazer: Ana deu baixa de 2').click();
  await expect(folha(page).getByRole('listitem').first()).toContainText('Ana desfez a baixa de 2');
  await expect(botao(page, /^Desfazer: /)).toHaveCount(0);
  await tudoEnviado(page);
  await expect(page.getByText(/não foi aceita/)).toBeHidden();
  expect(await itemNoBanco(e)).toMatchObject({ pedida: 6000, baixada: 0 });
});

test('leitor vê os itens e o histórico, e mais nada', async ({ page }) => {
  await comLista(page, { i1: produto('Morango', 6) }, { papel: 'leitor' });
  await expect(linha(page, 'Morango')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Baixa|pedido de|Novo item|Excluídos/ })).toHaveCount(0);
  await linha(page, 'Morango').getByRole('button', { name: /Ver histórico$/ }).click();
  await expect(folha(page)).toContainText('Nada registrado ainda.');
});

/** Outra pessoa, em outro aparelho, na mesma empresa. */
async function outroAparelho(browser: Browser, nome: string) {
  const page = await (await browser.newContext()).newPage();
  return { page, uid: await abrir(page, pessoa(nome)) };
}

test('Ana e Bia, sem internet, dão baixa de 1 e 3: ao voltar, as duas veem 4 baixados', async ({ page: ana, browser }) => {
  test.setTimeout(60_000);
  const uidAna = await abrir(ana, pessoa('Ana'));
  const { page: bia, uid: uidBia } = await outroAparelho(browser, 'Bia');
  const e = await montar([membro(uidAna, 'Ana'), membro(uidBia, 'Bia')], {
    'espacos/s1': espaco('Fábrica'), 'listas/l1': lista([uidAna, uidBia]), 'listas/l1/itens/i1': produto('Morango', 6),
  });
  for (const p of [ana, bia]) {
    await elo(p, 'Pedido da semana').click();
    await expect(botao(p, /^Morango: faltam 6,/)).toBeVisible();
    await semInternet(p, true);
  }
  await baixar(ana, 'Morango', '1');
  await baixar(bia, 'Morango', '3');
  await expect(botao(ana, /^Morango: faltam 5 de 6/)).toBeVisible();
  await expect(botao(bia, /^Morango: faltam 3 de 6/)).toBeVisible();
  for (const p of [ana, bia]) await semInternet(p, false);
  for (const p of [ana, bia]) {
    await tudoEnviado(p);
    await expect(botao(p, /^Morango: faltam 2 de 6/)).toBeVisible({ timeout: 20_000 });
  }
  expect(await itemNoBanco(e)).toMatchObject({ pedida: 6000, baixada: 4000 });
  await bia.context().close();
});

test('de uma lista para outra, os itens da primeira não aparecem na segunda', async ({ page }) => {
  const { e, uid } = await comLista(page, { i1: produto('Morango', 6) });
  await botao(page, 'Voltar').click();
  await semRegras(async (b) => {
    await setDoc(doc(b, `${e}/listas/l2`), lista([uid], { nome: 'Insumos', campos: [TEXTO], agrupamento: [], temQuantidade: false }));
    await setDoc(doc(b, `${e}/listas/l2/itens/i1`), itemDe('B', { produto: 'Açúcar' }));
  });
  await elo(page, 'Insumos').click();
  await page.evaluate(() => {
    sessionStorage.removeItem('piscou');
    new MutationObserver(() => { if (document.body.textContent!.includes('Morango')) sessionStorage.setItem('piscou', 'sim'); })
      .observe(document, { childList: true, subtree: true, characterData: true });
  });
  await expect(page.getByRole('checkbox', { name: 'Concluir Açúcar' })).toBeVisible();
  await expect(linha(page, 'Morango')).toBeHidden();
  expect(await page.evaluate(() => sessionStorage.getItem('piscou'))).toBeNull();
});

test('nomes que vêm de outra lista: a cada abertura, nenhum item aparece antes com "Sem nome"', async ({ page }) => {
  const itens: Record<string, DocumentData> = {};
  const produtos: Record<string, DocumentData> = {};
  for (let i = 0; i < 60; i++) {
    produtos[`listas/l2/itens/p${i}`] = itemDe('B', { s: `Sabor ${i}`, t: i % 2 ? 'Picolé' : 'Massa' });
    itens[`listas/l1/itens/i${i}`] = itemDe('B', { r: `p${i}` }, 2);
  }
  const uid = await abrir(page, pessoa('Ana'));
  await montar([membro(uid, 'Ana'), membro('B', 'Bia Nogueira')], {
    'espacos/s1': espaco('Fábrica'),
    'listas/l1': lista([uid], {
      campos: [{ id: 'r', nome: 'Produto', tipo: 'referencia', listaRef: 'l2', listaRefNome: 'Produtos', ordem: 0 }], agrupamento: [{ campoId: 'r', campoRefId: 't' }], referencias: ['l2'],
    }),
    'listas/l2': lista([uid], {
      nome: 'Produtos', campos: [{ id: 's', nome: 'Sabor', tipo: 'texto', ordem: 0 }, { id: 't', nome: 'Tipo', tipo: 'escolha', opcoes: [], ordem: 1 }], agrupamento: [], leitoresRef: [uid],
    }),
    ...itens, ...produtos,
  });
  await expect(elo(page, 'Pedido da semana')).toBeVisible();
  await page.evaluate(() => {
    sessionStorage.removeItem('piscou');
    new MutationObserver(() => { if (/Sem (nome|Tipo)/.test(document.body.textContent!)) sessionStorage.setItem('piscou', 'sim'); })
      .observe(document, { childList: true, subtree: true, characterData: true });
  });
  for (let vez = 0; vez < 4; vez++) {
    if (vez === 3) await semInternet(page, true);
    await elo(page, 'Pedido da semana').click();
    await expect(linha(page, 'Sabor 7')).toBeVisible();
    expect(await page.evaluate(() => sessionStorage.getItem('piscou')), `abertura ${vez + 1}`).toBeNull();
    await page.goBack();
  }
});
