// A tela da lista com o banco de verdade (emulador): o que é gravado, o que volta e o que acontece sem internet.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { collection, doc, getDocs, query, setDoc, where, type DocumentData } from 'firebase/firestore';
import { abrir, botao, elo, espaco, itemDe, incluirEFechar, ler, lista, membro, montar, mudar, PEDIDO, pessoa, semInternet, semRegras, TEXTO, titulo, tudoEnviado } from './apoio';

const linha = (page: Page, nome: string) => page.getByRole('listitem', { name: nome, exact: true });
const numero = (page: Page, nome: string) => page.getByRole('button', { name: new RegExp(`^${nome}[,:.].*falta`) });
const concluir = (page: Page, nome: string) => botao(page, new RegExp(`^Baixa de tudo: ${nome}`));
const grupo = (page: Page, nome: string) => page.getByRole('button', { name: new RegExp(`^${nome}`) });
/** Depois de uma baixa. A seção aparece quando a linha concluída sai, e por 0,3 s a tela ignora toques no que acabou de mudar de lugar. */
async function abrirConcluidos(page: Page) {
  await expect(grupo(page, 'Concluídos')).toBeVisible();
  await page.waitForTimeout(400);
  await grupo(page, 'Concluídos').click();
}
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

test('mudar meu nome, mesmo sem internet: o nome novo aparece em Pessoas e no histórico já aberto antes, sem recarregar', async ({ page }) => {
  const { e, uid } = await comLista(page, { i1: produto('Morango', 6) });
  const historico = async (frase: string) => {
    await linha(page, 'Morango').getByRole('button', { name: /Ver histórico$/ }).click();
    await expect(folha(page).getByText(frase)).toBeVisible();
    await page.keyboard.press('Escape');
  };
  await baixar(page, 'Morango', '2');
  await historico('Ana deu baixa de 2');
  await botao(page, 'Voltar').click();
  await semInternet(page, true);
  await page.waitForTimeout(550); // o app ignora um segundo toque logo depois do primeiro
  await botao(page, 'Mudar meu nome').click();
  await expect(folha(page).getByText(/^Vale só nesta empresa/)).toBeVisible();
  await page.getByRole('textbox', { name: 'Seu nome' }).fill('Ana da Loja');
  await botao(page, 'Salvar').click();
  await expect(folha(page)).toBeHidden();
  await expect(page.getByRole('listitem').filter({ hasText: 'Ana da Loja (você)' })).toBeVisible();
  await elo(page, 'Pedido da semana').click();
  await historico('Ana da Loja deu baixa de 2');
  await semInternet(page, false);
  await tudoEnviado(page);
  expect(await ler(`${e}/membros/${uid}`)).toMatchObject({ nome: 'Ana da Loja', organizador: false });
});

test('baixa parcial, concluir, desfazer e restaurar: cada volta desfaz só o seu, e o histórico fica inteiro', async ({ page }) => {
  const { e, uid } = await comLista(page, { i1: produto('Morango', 6) });
  await baixar(page, 'Morango', '2');
  await expect(botao(page, /^Morango(, [^:]+)?: faltam 4 de 6/)).toBeVisible();
  await expect(aviso(page)).toContainText('Baixa de 2 em Morango');

  await concluir(page, 'Morango').click();
  await expect(aviso(page)).toContainText('Morango concluído');
  await expect(botao(page, /^Morango(, [^:]+)?: falta/)).toBeHidden();
  await abrirConcluidos(page);
  await expect(linha(page, 'Morango')).toBeVisible();

  await botao(page, 'Desfazer').click();
  await expect(botao(page, /^Morango(, [^:]+)?: faltam 4 de 6/)).toBeVisible();
  await tudoEnviado(page);
  expect(await itemNoBanco(e)).toMatchObject({ pedida: 6000, baixada: 2000 });

  await concluir(page, 'Morango').click();
  await abrirConcluidos(page); // recolhido de novo: a seção saiu da tela quando ficou vazia
  await botao(page, 'Restaurar Morango').click();
  await expect(botao(page, /^Morango(, [^:]+)?: faltam 6\./)).toBeVisible();
  await tudoEnviado(page);
  expect(await itemNoBanco(e)).toMatchObject({ pedida: 6000, baixada: 0 });
  const tipos = (await historicoDe(e)).map((h) => `${h.tipo} ${h.quantidade ?? ''} ${h.uid === uid}`).sort();
  expect(tipos).toEqual(['baixa 2000 true', 'baixa 4000 true', 'baixa 4000 true', 'estorno -4000 true', expect.stringMatching(/^restauracao .*true$/)]);
  await page.waitForTimeout(300); // a lista acabou de andar, e os itens que mudaram de lugar ainda não valem

  await linha(page, 'Morango').getByRole('button', { name: /Ver histórico$/ }).click();
  await expect(folha(page).getByRole('listitem').first()).toContainText('Ana restaurou o item');
  await expect(folha(page).getByRole('listitem').nth(2)).toContainText('Ana desfez a baixa de 4');
  await expect(folha(page).getByRole('listitem').last()).toContainText('Ana deu baixa de 2');
});

test('excluir mostra "Desfazer", o item fica em Excluídos e volta de lá', async ({ page }) => {
  const { e } = await comLista(page, { i1: produto('Morango', 6, 2), i2: produto('Uva') });
  const excluir = async () => {
    await numero(page, 'Morango').click();
    await page.waitForTimeout(500); // a folha acabou de abrir debaixo do dedo
    await botao(page, 'Editar item').click();
    await page.waitForTimeout(500); // o editor acabou de abrir, e "Excluir item" está debaixo do dedo
    await botao(page, 'Excluir item').click();
    await expect(aviso(page)).toContainText('Morango excluído');
    await expect(linha(page, 'Morango')).toBeHidden();
  };
  await excluir();
  await page.waitForTimeout(500); // "Desfazer" aparece onde estava "Excluir item": o segundo toque sem querer não vale
  await botao(page, 'Desfazer').click();
  await expect(botao(page, /^Morango(, [^:]+)?: faltam 4 de 6/)).toBeVisible();
  await excluir();
  await grupo(page, 'Excluídos').click();
  await expect(linha(page, 'Morango')).toBeVisible();
  await botao(page, 'Recuperar Morango').click();
  await expect(botao(page, /^Morango(, [^:]+)?: faltam 4 de 6/)).toBeVisible();
  await expect(page.getByText('Nenhum item excluído.')).toBeVisible();
  await tudoEnviado(page);
  expect(await itemNoBanco(e)).toMatchObject({ pedida: 6000, baixada: 2000, excluidoEm: null });
});

test('mudar o pedido depois de uma baixa e tocar em Desfazer reverte só a baixa', async ({ page }) => {
  const { e } = await comLista(page, { i1: produto('Morango', 6) });
  await baixar(page, 'Morango', '2');
  await botao(page, 'Aumentar o pedido de Morango').click();
  await expect(botao(page, /^Morango(, [^:]+)?: faltam 5 de 7/)).toBeVisible();
  await botao(page, 'Desfazer').click();
  await expect(botao(page, /^Morango(, [^:]+)?: faltam 7\./)).toBeVisible();
  await tudoEnviado(page);
  await expect.poll(() => itemNoBanco(e)).toMatchObject({ pedida: 7000, baixada: 0 });
});

test.describe('com o dedo', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  const meioDe = async (page: Page, nome: string) => { const c = (await concluir(page, nome).boundingBox())!; return [c.x + c.width / 2, c.y + c.height / 2] as const; };
  const naTela = (page: Page) => page.locator('[data-item]').evaluateAll((l) => l.map((i) => i.getAttribute('aria-label')));
  /** Toca em cada ponto na hora marcada, contada do primeiro toque pelo relógio da página: assim a demora do teste não muda o intervalo. */
  async function tocarNaHora(page: Page, toques: readonly (readonly [number, number, number])[]) {
    const inicio = Date.now();
    for (const [x, y, em] of toques) {
      await page.waitForTimeout(Math.max(0, em - (Date.now() - inicio)));
      await page.touchscreen.tap(x, y);
    }
  }
  const baixados = async (e: string, ids: string[]) => Promise.all(ids.map(async (id) => (await itemNoBanco(e, id))!.baixada));
  const QUATRO = { i1: produto('Aaa'), i2: produto('Bbb'), i3: produto('Ccc'), i4: produto('Ddd'), i5: itemDe('B', { produto: 'Zzz', tipo: 'Sorvete', subtipo: 'Potes' }) };

  for (const ms of [150, 300, 450, 600]) {
    test(`✓ em Aaa e, ${ms} ms depois, onde estava o ✓ de Bbb: concluem os dois, e Ccc fica como estava`, async ({ page }) => {
      const { e } = await comLista(page, QUATRO);
      const [a, b] = [await meioDe(page, 'Aaa'), await meioDe(page, 'Bbb')];
      await tocarNaHora(page, [[...a, 0], [...b, ms]]);
      await expect.poll(() => naTela(page)).toEqual(['Ccc', 'Ddd', 'Zzz']);
      await tudoEnviado(page);
      expect(await baixados(e, ['i1', 'i2', 'i3', 'i4'])).toEqual([1000, 1000, 0, 0]);
    });
  }

  test('✓ em Aaa e, logo depois de a lista andar, onde estava o ✓ de Bbb: Ccc, que subiu para lá, fica como estava', async ({ page }) => {
    const { e } = await comLista(page, QUATRO);
    const [a, b] = [await meioDe(page, 'Aaa'), await meioDe(page, 'Bbb')];
    await tocarNaHora(page, [[...a, 0], [...b, 1100]]);
    await expect.poll(() => naTela(page)).toEqual(['Bbb', 'Ccc', 'Ddd', 'Zzz']);
    await page.waitForTimeout(400); // passado o instante, o mesmo ponto vale para quem está nele
    await page.touchscreen.tap(...b);
    await tudoEnviado(page);
    expect(await baixados(e, ['i1', 'i2', 'i3', 'i4'])).toEqual([1000, 0, 1000, 0]);
  });

  test('quatro ✓ de cima para baixo, um a cada 300 ms, concluem exatamente os quatro', async ({ page }) => {
    const { e } = await comLista(page, QUATRO);
    const onde = await Promise.all(['Aaa', 'Bbb', 'Ccc', 'Ddd'].map((n) => meioDe(page, n)));
    await tocarNaHora(page, onde.map((p, i) => [...p, i * 300] as const));
    await expect.poll(() => naTela(page)).toEqual(['Zzz']);
    await expect(grupo(page, 'Picolé')).toHaveCount(0);
    await tudoEnviado(page);
    expect(await baixados(e, ['i1', 'i2', 'i3', 'i4', 'i5'])).toEqual([1000, 1000, 1000, 1000, 0]);
  });

  test('seis ✓ de cima para baixo, um a cada 700 ms, concluem exatamente os seis', async ({ page }) => {
    const seis = ['Aaa', 'Bbb', 'Ccc', 'Ddd', 'Eee', 'Fff'];
    const { e } = await comLista(page, Object.fromEntries([...seis, 'Ggg', 'Hhh'].map((n, i) => [`i${i}`, produto(n)])));
    const onde = await Promise.all(seis.map((n) => meioDe(page, n)));
    await tocarNaHora(page, onde.map((p, i) => [...p, i * 700] as const));
    await expect.poll(() => naTela(page)).toEqual(['Ggg', 'Hhh']);
    await tudoEnviado(page);
    expect(await baixados(e, Array.from({ length: 8 }, (_, i) => `i${i}`))).toEqual([1000, 1000, 1000, 1000, 1000, 1000, 0, 0]);
  });

  for (const letra of [16, 24]) {
    test(`toque duplo em "Editar item" abre o editor e não exclui o item: letra ${letra}px`, async ({ page, context }) => {
      await (await context.newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: letra, fixed: letra } });
      const { e } = await comLista(page, { i1: produto('Aaa'), i2: produto('Bbb') });
      await numero(page, 'Aaa').tap();
      await page.waitForTimeout(500); // a folha acabou de abrir
      const c = (await botao(page, 'Editar item').boundingBox())!;
      const p = [c.x + c.width / 2, c.y + c.height / 2] as const;
      await tocarNaHora(page, [[...p, 0], [...p, 180]]);
      await page.waitForTimeout(500);
      await expect(folha(page).getByRole('heading', { name: 'Editar item' })).toBeVisible();
      await expect(botao(page, 'Excluir item')).toBeVisible();
      await tudoEnviado(page);
      expect((await itemNoBanco(e))!.excluidoEm).toBeNull();
    });
  }

  for (const [largura, letra] of [[390, 16], [320, 32]] as const) {
    test(`a linha concluída guarda o lugar e a altura, e o toque duplo conclui um item só, também no último do grupo: ${largura}px, letra ${letra}px`, async ({ page, context }) => {
      await page.setViewportSize({ width: largura, height: 844 });
      await (await context.newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: letra, fixed: letra } });
      const { e } = await comLista(page, {
        i1: produto('Abacaxi', 1250, 3), i2: produto('Banana', 3), i3: itemDe('B', { produto: 'Zimbro', tipo: 'Sorvete', subtipo: 'Potes' }), i4: itemDe('B', { produto: 'Uva', tipo: 'Torta', subtipo: 'Potes' }),
      });
      const topos = () => page.locator('[data-item], h2, h3').evaluateAll((l) => l.map((i) => i.getBoundingClientRect().top + scrollY));
      for (const [nome, id] of [['Abacaxi', 'i1'], ['Zimbro', 'i3']] as const) {
        await concluir(page, nome).scrollIntoViewIfNeeded();
        const antes = await topos();
        const p = await meioDe(page, nome);
        await page.touchscreen.tap(...p);
        await expect(page.locator('[data-item][inert]')).toHaveCount(1);
        expect(await topos()).toEqual(antes);
        await page.touchscreen.tap(...p);
        await expect(linha(page, nome)).toBeHidden();
        await expect.poll(async () => (await itemNoBanco(e, id))!.baixada).toBeGreaterThan(0);
        await page.waitForTimeout(400); // os itens que andaram ainda não valem
      }
      await expect(grupo(page, 'Sorvete')).toHaveCount(0);
      await tudoEnviado(page);
      expect(await baixados(e, ['i1', 'i2', 'i3', 'i4'])).toEqual([1_250_000, 0, 1000, 0]);
    });
  }

  test('Desfazer durante a espera devolve a linha no mesmo lugar; sair da tela na espera não perde a baixa', async ({ page }) => {
    const { e } = await comLista(page, QUATRO);
    const onde = await meioDe(page, 'Aaa');
    await page.touchscreen.tap(...onde);
    await botao(page, 'Desfazer').tap();
    await expect(page.locator('[data-item][inert]')).toHaveCount(0);
    expect([await naTela(page), await meioDe(page, 'Aaa')]).toEqual([['Aaa', 'Bbb', 'Ccc', 'Ddd', 'Zzz'], onde]);
    await page.touchscreen.tap(...(await meioDe(page, 'Bbb')));
    await botao(page, 'Voltar').tap();
    await expect(titulo(page, 'Fábrica')).toBeVisible();
    await tudoEnviado(page);
    expect(await baixados(e, ['i1', 'i2', 'i3'])).toEqual([0, 1000, 0]);
  });

  test('toque duplo em "Salvar" não dá baixa no item atrás da folha, e em "Excluir item" não cai no "Desfazer"', async ({ page }) => {
    const muitos = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`i${i}`, produto(`Produto ${String(i).padStart(2, '0')}`)]));
    const { e } = await comLista(page, muitos);
    const duplo = async (nome: string) => {
      const c = (await botao(page, nome).boundingBox())!;
      // Na beira direita do botão, que fica por cima da coluna dos ✓ e do "Desfazer".
      const p = [c.x + c.width - 20, c.y + c.height / 2] as const;
      await tocarNaHora(page, [[...p, 0], [...p, 200]]);
      await expect(folha(page)).toBeHidden();
    };
    await numero(page, 'Produto 00').tap();
    await botao(page, 'Editar item').tap();
    await page.getByRole('textbox', { name: 'Quantidade' }).fill('7');
    await page.waitForTimeout(500); // "Salvar" fica preso no pé, onde estava "Editar item"
    await duplo('Salvar');
    await expect(botao(page, /^Produto 00(, [^:]+)?: faltam 7/)).toBeVisible();
    await page.waitForTimeout(500);
    await numero(page, 'Produto 00').tap();
    await botao(page, 'Editar item').tap();
    await page.waitForTimeout(500); // o editor acabou de abrir, e "Excluir item" está debaixo do dedo
    await duplo('Excluir item');
    await expect(aviso(page)).toContainText('Produto 00 excluído');
    await page.waitForTimeout(500);
    await tudoEnviado(page);
    expect((await itemNoBanco(e, 'i0'))!.excluidoEm).not.toBeNull();
    expect((await baixados(e, Object.keys(muitos))).filter(Boolean)).toEqual([]);
  });

  test('cinco toques em [+] viram um registro só, e esconder o app grava na hora', async ({ page }) => {
    const { e } = await comLista(page, { i1: produto('Morango', 6) });
    const mais = botao(page, 'Aumentar o pedido de Morango');
    for (let i = 0; i < 5; i++) await mais.tap();
    await expect(botao(page, /^Morango(, [^:]+)?: faltam 11\./)).toBeVisible();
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
  await expect(page.getByText('Esta lista ainda não tem itens. Toque em Novo item para incluir o primeiro. Tipo e Subtipo você cria ali mesmo, escrevendo.')).toBeVisible();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect(page.getByText(/^Esta lista ainda não tem itens/)).toBeVisible();
  await semInternet(page, true);
  await botao(page, 'Novo item').click();
  await botao(page, 'Incluir item').click();
  await expect(page.getByRole('alert').filter({ hasText: 'Preencha Produto' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Produto' }).fill('Morango');
  await botao(page, 'Picolé').click();
  await page.getByRole('textbox', { name: 'Novo em Subtipo' }).fill('Tradicionais'); // criado na hora, sem apertar "Criar"
  await page.getByRole('textbox', { name: 'Quantidade' }).fill('2,5');
  await botao(page, 'caixa A').click();
  await incluirEFechar(page);
  await expect(botao(page, /^Morango(, [^:]+)?: faltam 2,5\./)).toBeVisible();
  await page.reload();
  await expect(botao(page, /^Morango(, [^:]+)?: faltam 2,5/)).toBeVisible();
  await semInternet(page, false);
  await tudoEnviado(page);
  await expect(page.getByText(/não foi aceita/)).toBeHidden();
  const itens = await semRegras(async (b) => (await getDocs(collection(b, `${e}/listas/l1/itens`))).docs.map((d) => d.data()));
  expect(itens).toEqual([expect.objectContaining({ valores: { produto: 'Morango', tipo: 'Picolé', subtipo: 'Tradicionais' }, pedida: 2500, baixada: 0, unidade: 'caixa A' })]);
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
    await expect(botao(p, /^Morango(, [^:]+)?: faltam 6\./)).toBeVisible();
    await semInternet(p, true);
  }
  await baixar(ana, 'Morango', '1');
  await baixar(bia, 'Morango', '3');
  await expect(botao(ana, /^Morango(, [^:]+)?: faltam 5 de 6/)).toBeVisible();
  await expect(botao(bia, /^Morango(, [^:]+)?: faltam 3 de 6/)).toBeVisible();
  for (const p of [ana, bia]) await semInternet(p, false);
  for (const p of [ana, bia]) {
    await tudoEnviado(p);
    await expect(botao(p, /^Morango(, [^:]+)?: faltam 2 de 6/)).toBeVisible({ timeout: 20_000 });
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

test('no celular, um aviso de várias linhas não cobre "Novo item"', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await comLista(page, { i1: produto('Morango com um nome bem comprido, para o aviso ocupar várias linhas no pé da tela', 1) });
  await concluir(page, 'Morango').click();
  await expect(aviso(page)).toContainText('concluído');
  await page.waitForTimeout(1000);
  await botao(page, 'Novo item').click(); // o Playwright recusa tocar no que está coberto
  await expect(page.getByRole('dialog', { name: 'Novo item' })).toBeVisible();
});
