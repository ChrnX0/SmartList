// A tela da lista num navegador de verdade: janela, foco e medidas não existem no jsdom.
import { readFile, writeFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { abrirPedido } from './apoio';
import { defeitos, usarLetra } from './medidas';

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

const numero = (page: Page) => page.getByRole('button', { name: /^Chocolate(, [^:]+)?: falta/ });
const folha = (page: Page) => page.getByRole('dialog', { name: 'Baixa de Chocolate' });

test('a folha recebe o foco, fecha com Esc e devolve o foco', async ({ page }) => {
  await abrirPedido(page);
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

for (const jeito of ['Escape', 'Fechar']) {
  test(`abrir de novo no instante em que o foco volta funciona: ${jeito}`, async ({ page }) => {
    await abrirPedido(page);
    await numero(page).click();
    await expect(folha(page).getByRole('textbox')).toBeFocused();
    // Quem aperta Enter muito rápido: o toque chega assim que o foco volta, antes de qualquer outra coisa.
    await numero(page).evaluate((botao: HTMLElement) => botao.addEventListener('focus', () => botao.click(), { once: true }));
    if (jeito === 'Escape') await page.keyboard.press('Escape');
    else await folha(page).getByRole('button', { name: 'Fechar' }).click();
    await expect(folha(page).getByRole('textbox')).toBeFocused();
    // E continua aberta depois que o aviso de fechamento da primeira vez, que chega atrasado, já passou.
    await page.evaluate(() => new Promise((pronto) => requestAnimationFrame(() => setTimeout(pronto))));
    await expect(folha(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(folha(page)).toBeHidden();
  });
}

test('tocar fora fecha a folha; tocar dentro ou arrastar para fora, não', async ({ page }) => {
  await abrirPedido(page);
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
  await abrirPedido(page);
  await numero(page).click();
  const campo = folha(page).getByRole('textbox');
  await expect(folha(page)).toContainText('Faltam 4 de 6, caixa A');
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
  await expect(page.getByRole('button', { name: /^Chocolate(, [^:]+)?: falta 1 de 6, caixa A/ })).toBeFocused();
  await numero(page).click();
  await expect(folha(page)).toContainText('Falta 1 de 6, caixa A');
});

test('com letra da largura da Roboto, "1.250" fica na mesma linha do nome em 360 e 320px, como no desenho', async ({ page }) => {
  await abrirPedido(page);
  await usarLetra(page, 'estreita');
  for (const largura of [360, 320]) {
    await page.setViewportSize({ width: largura, height: 740 });
    const linha = page.getByRole('listitem', { name: 'Coco queimado com castanha' });
    const nome = (await linha.getByRole('button', { name: /falta/ }).boundingBox())!;
    const pedido = (await linha.getByRole('group').boundingBox())!;
    expect(pedido.x).toBeGreaterThanOrEqual(nome.x + nome.width);
    expect(pedido.y).toBeLessThan(nome.y + nome.height);
    expect(await defeitos(page)).toEqual([]);
  }
});

test('com letra larga em 320px, "1.250" desce inteiro para baixo do nome', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await abrirPedido(page);
  await usarLetra(page, 'larga');
  const linha = page.getByRole('listitem', { name: 'Coco queimado com castanha' });
  const nome = (await linha.getByRole('button', { name: /falta/ }).boundingBox())!;
  const pedido = (await linha.getByRole('group').boundingBox())!;
  expect(pedido.y).toBeGreaterThanOrEqual(nome.y + nome.height - 0.5);
  // Desceu para não encolher: o número continua com a letra de 16px.
  expect(await linha.getByText('1.250', { exact: true }).evaluate((e) => getComputedStyle(e).fontSize)).toBe('16px');
  expect(await defeitos(page)).toEqual([]);
});

for (const letra of ['do aparelho', 'larga'] as const) for (const [largura, fonte] of [[360, 16], [320, 16], [360, 32], [320, 32]] as const) {
  test(`entre [+] e a baixa há 8px que não fazem nada: letra ${letra}, ${largura}px, tamanho ${fonte}px`, async ({ page, context }) => {
    await page.setViewportSize({ width: largura, height: 740 });
    await (await context.newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: fonte } });
    await abrirPedido(page, { numerosGrandes: true });
    await expect(numero(page)).toBeVisible();
    await usarLetra(page, letra);
    const tela = () => page.locator('main').innerText();
    const antes = await tela();
    const linhas = await page.locator('[data-item]').all();
    expect(linhas.length).toBeGreaterThan(10);
    for (const linha of linhas) {
      const nome = (await linha.getAttribute('aria-label'))!;
      await linha.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      const mais = (await linha.getByRole('button', { name: /^Aumentar/ }).boundingBox())!;
      const baixa = (await linha.getByRole('button', { name: /^Baixa de tudo/ }).boundingBox())!;
      const fim = mais.x + mais.width;
      expect(baixa.x - fim, nome).toBeGreaterThanOrEqual(7.99); // 8px, com folga para arredondamento
      // Nas duas beiras e no meio do vão.
      for (const x of [fim + 1, (fim + baixa.x) / 2, baixa.x - 1]) await page.touchscreen.tap(x, baixa.y + baixa.height / 2);
      expect(await tela(), nome).toBe(antes);
      await expect(page.getByRole('dialog')).toBeHidden();
      await expect(page.getByRole('button', { name: 'Desfazer' })).toBeHidden();
    }
  });
}

test('os títulos não tapam os cantos arredondados dos blocos', async ({ page }) => {
  await abrirPedido(page);
  await page.getByRole('button', { name: /^Concluídos/ }).click();
  const tapados = await page.evaluate(async () => {
    await Promise.all(document.getAnimations().map((a) => a.finished)); // enquanto abre, o bloco ainda está escondido em parte
    window.scrollTo(0, 0);
    const caixa = (e: Element) => e.getBoundingClientRect();
    const titulos = [...document.querySelectorAll('h2, h3')].filter((t) => !t.closest('[inert]'));
    // Cada lista mora num bloco. Com a página no alto, nenhum título está preso, então nada pode se cruzar.
    return [...document.querySelectorAll('ul')].map((u) => u.parentElement!).flatMap((bloco) =>
      titulos.filter((t) => caixa(t).bottom > caixa(bloco).top + 0.5 && caixa(t).top < caixa(bloco).bottom - 0.5).map((t) => t.textContent));
  });
  expect(tapados).toEqual([]);
});

test('os cabeçalhos do grupo ficam no alto ao rolar', async ({ page }) => {
  await abrirPedido(page);
  await page.getByRole('listitem', { name: 'Uva' }).evaluate((e) => e.scrollIntoView({ block: 'center' }));
  const tipo = (await page.getByRole('button', { name: /^Picolé/ }).boundingBox())!;
  const subtipo = (await page.getByRole('button', { name: /^Tradicionais/ }).boundingBox())!;
  expect(Math.abs(tipo.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(subtipo.y - (tipo.y + tipo.height))).toBeLessThanOrEqual(1);
});

for (const letra of ['do aparelho', 'larga'] as const) for (const papel of ['editor', 'baixa']) for (const [largura, fonte] of [[360, 16], [320, 16], [360, 32], [320, 32]] as const) {
  test(`nada cortado nem sobreposto: letra ${letra}, ${papel}, ${largura}px, tamanho ${fonte}px`, async ({ page, context }) => {
    await page.setViewportSize({ width: largura, height: 740 });
    // Igual a mudar o tamanho da letra nas configurações do navegador.
    await (await context.newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: fonte } });
    await abrirPedido(page, { papel, numerosGrandes: true });
    await expect(numero(page)).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe(`${fonte}px`);
    await usarLetra(page, letra);
    await page.getByRole('button', { name: /^Concluídos/ }).click();
    await expect(page.getByRole('listitem', { name: 'Maracujá' })).toBeVisible();
    expect(await defeitos(page)).toEqual([]);

    await page.getByRole('button', { name: /^Baixa de tudo: Morango/ }).click();
    expect(await defeitos(page)).toEqual([]);
    for (const item of ['Colherinha', 'Guardanapo', 'Coco queimado com cobertura de chocolate branco e castanha']) {
      await page.getByRole('button', { name: new RegExp(`^${item}(, [^:]+)?: falta`) }).click();
      for (const texto of ['3', '1.000.000.000', '999.999.999,999']) {
        await page.getByRole('textbox').fill(texto);
        expect(await defeitos(page)).toEqual([]);
      }
      await page.keyboard.press('Escape');
    }

    // O que o exemplo não tinha: histórico, editor de item, pergunta antes de descartar e excluídos.
    await page.getByRole('listitem', { name: 'Morango' }).getByRole('button', { name: /Ver histórico$/ }).click();
    await expect(page.getByRole('dialog').getByRole('listitem')).toHaveCount(1);
    expect(await defeitos(page)).toEqual([]);
    await page.keyboard.press('Escape');
    if (papel !== 'editor') return;
    await page.getByRole('button', { name: 'Novo item' }).click();
    await page.getByRole('button', { name: 'Incluir item' }).click();
    expect(await defeitos(page)).toEqual([]);
    await page.getByRole('textbox', { name: 'Produto' }).fill('Uva');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Continuar editando' })).toBeVisible();
    expect(await defeitos(page)).toEqual([]);
    await page.getByRole('button', { name: 'Descartar' }).click();
    await page.getByRole('button', { name: /^Colherinha(, [^:]+)?: falta/ }).click();
    await page.getByRole('button', { name: 'Editar item' }).click();
    await page.waitForTimeout(500); // o editor acabou de abrir, e "Excluir item" está debaixo do dedo
    await page.getByRole('button', { name: 'Excluir item' }).click();
    await page.waitForTimeout(500); // o mesmo ao fechar: "Excluídos" aparece no lugar do botão que acabou de ser tocado
    await page.getByRole('button', { name: /^Excluídos/ }).click();
    await expect(page.getByRole('button', { name: 'Recuperar Colherinha' })).toBeVisible();
    expect(await defeitos(page)).toEqual([]);
  });
}

test('dois avisos ficam visíveis e tocáveis, e não cobrem a folha', async ({ page }) => {
  await abrirPedido(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  const original = await readFile('dist-emulador/sw.js', 'utf8');
  try {
    // Um byte diferente basta para o navegador tratar como versão nova.
    await writeFile('dist-emulador/sw.js', `${original}\n// versão nova`);
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.update());
    const atualizar = page.getByRole('button', { name: 'Atualizar' });
    const desfazer = page.getByRole('button', { name: 'Desfazer' });
    await expect(atualizar).toBeVisible();
    await page.getByRole('button', { name: /^Baixa de tudo: Morango/ }).click();
    await expect(desfazer).toBeVisible();
    // `trial` confere que o toque chegaria ao botão, sem nada por cima, mas não toca.
    await atualizar.click({ trial: true });
    await desfazer.click({ trial: true });

    await numero(page).click();
    const confirmar = folha(page).getByRole('button', { name: 'Dar baixa' });
    await confirmar.click({ trial: true });
    await folha(page).getByRole('button', { name: 'Fechar' }).click();

    // No fim da lista, os avisos não tampam o último título.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.getByRole('button', { name: /^Concluídos/ }).click({ trial: true });
    await desfazer.click();
    await expect(desfazer).toBeHidden();
    await expect(atualizar).toBeVisible();
  } finally {
    await writeFile('dist-emulador/sw.js', original);
  }
});

test('voltando com o teclado, o foco não fica atrás dos cabeçalhos presos', async ({ page }) => {
  await abrirPedido(page);
  await page.getByRole('listitem', { name: 'Uva' }).evaluate((e) => e.scrollIntoView({ block: 'start' }));
  await page.getByRole('button', { name: /^Baixa de tudo: Uva/ }).focus();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Shift+Tab');
    const [topo, limite, nome] = await page.evaluate(() => {
      const presos = [...document.querySelectorAll('h2 button, h3 button')].slice(0, 2).map((b) => b.getBoundingClientRect().bottom);
      const foco = document.activeElement!;
      return [foco.getBoundingClientRect().top, Math.max(...presos), foco.getAttribute('aria-label')] as const;
    });
    expect(topo, nome ?? '').toBeGreaterThanOrEqual(limite);
  }
});

test('só o recolher tem animação, e ela some para quem pediu menos movimento', async ({ page }) => {
  await abrirPedido(page);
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
