// A tela de exemplo confere a base visual num navegador de verdade: janela, foco e medidas não existem no jsdom.
import { readFile, writeFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

const numero = (page: Page) => page.getByRole('button', { name: /^Chocolate: falta/ });
const folha = (page: Page) => page.getByRole('dialog', { name: 'Baixa de Chocolate' });

/**
 * Letras de largura conhecida, para o teste não depender das que a máquina tem. A Roboto só existe no Android:
 * iPhone, Windows e o robô do GitHub usam outras. As duas partem de Liberation Sans ou Arial, que têm a mesma largura
 * e estão em toda máquina de teste. A estreita mede como a Roboto; a larga, como a DejaVu ou a Verdana em negrito.
 */
const LETRAS = { estreita: 100, larga: 126 };
type Letra = keyof typeof LETRAS | 'do aparelho';

async function usarLetra(page: Page, letra: Letra) {
  if (letra === 'do aparelho') return;
  await page.addStyleTag({ content: `
    @font-face { font-family: DeTeste; src: local('Liberation Sans'), local('Arial'); size-adjust: ${LETRAS[letra]}%; }
    :root { --fonte: DeTeste; }` });
  // Largura de um algarismo, em relação à altura da letra. Se a letra não carregar, o teste para aqui e diz por quê.
  const largura = await page.evaluate(async () => {
    await document.fonts.load('100px DeTeste');
    const tela = document.createElement('canvas').getContext('2d')!;
    tela.font = '100px DeTeste, monospace';
    return tela.measureText('0').width / 100;
  });
  expect(largura, 'largura da letra de teste').toBeCloseTo((0.556 * LETRAS[letra]) / 100, 2);
}

/** O que está errado nas medidas: rolagem de lado, texto cortado ou alvo de toque pequeno. */
const defeitos = (page: Page) => page.evaluate(() => {
  const lista: string[] = [];
  const largura = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > largura) lista.push(`rola de lado: ${document.documentElement.scrollWidth}`);
  if (!document.querySelector('main li')) lista.push('a lista não apareceu');
  const visiveis = [...document.querySelectorAll<HTMLElement>('main *, #avisos *')].filter((e) => !e.closest('[inert]') && e.getClientRects().length > 0);
  for (const e of visiveis) {
    const r = e.getBoundingClientRect();
    const nome = `${e.tagName} "${(e.getAttribute('aria-label') ?? e.textContent ?? '').slice(0, 40)}"`;
    if (r.width > 0 && (r.left < -0.5 || r.right > largura + 0.5)) lista.push(`fora da tela: ${nome}`);
    if (e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1) lista.push(`cortado: ${nome}`);
    // Número que vaza do próprio botão: o começo some e ele parece outro número.
    const botao = e.parentElement?.closest('button')?.getBoundingClientRect();
    if (botao && (r.left < botao.left - 0.5 || r.right > botao.right + 0.5)) lista.push(`vaza do botão: ${nome}`);
    // Exceção combinada: [−] e [+] podem ter 40px de largura. A altura e todo o resto continuam em 48px.
    const larguraMinima = e.closest('[role="group"]') ? 39.5 : 47.5;
    if (e.matches('button, input') && (r.width < larguraMinima || r.height < 47.5)) lista.push(`toque pequeno: ${nome} ${r.width}x${r.height}`);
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

for (const jeito of ['Escape', 'Fechar']) {
  test(`abrir de novo no instante em que o foco volta funciona: ${jeito}`, async ({ page }) => {
    await page.goto('/exemplo');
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
  await expect(page.getByRole('button', { name: /^Chocolate: falta 1 de 6, caixa A/ })).toBeFocused();
  await numero(page).click();
  await expect(folha(page)).toContainText('Falta 1 de 6, caixa A');
});

test('com letra da largura da Roboto, "1.250" fica na mesma linha do nome em 360 e 320px, como no desenho', async ({ page }) => {
  for (const largura of [360, 320]) {
    await page.setViewportSize({ width: largura, height: 740 });
    await page.goto('/exemplo');
    await usarLetra(page, 'estreita');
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
  await page.goto('/exemplo');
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
    await page.goto('/exemplo?numeros=grandes');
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
  await page.goto('/exemplo');
  await page.getByRole('button', { name: /^Concluídos/ }).click();
  const tapados = await page.evaluate(() => {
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
  await page.goto('/exemplo');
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
    await page.goto(`/exemplo?papel=${papel}&numeros=grandes`);
    await expect(numero(page)).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe(`${fonte}px`);
    await usarLetra(page, letra);
    await page.getByRole('button', { name: /^Concluídos/ }).click();
    await expect(page.getByRole('listitem', { name: 'Maracujá' })).toBeVisible();
    expect(await defeitos(page)).toEqual([]);

    await page.getByRole('button', { name: /^Baixa de tudo: Morango/ }).click();
    expect(await defeitos(page)).toEqual([]);
    for (const item of ['Colherinha', 'Guardanapo', 'Coco queimado com cobertura de chocolate branco e castanha']) {
      await page.getByRole('button', { name: new RegExp(`^${item}: falta`) }).click();
      for (const texto of ['3', '1.000.000.000', '999.999.999,999']) {
        await page.getByRole('textbox').fill(texto);
        expect(await defeitos(page)).toEqual([]);
      }
      await page.keyboard.press('Escape');
    }
  });
}

test('dois avisos ficam visíveis e tocáveis, e não cobrem a folha', async ({ page }) => {
  await page.goto('/exemplo');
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
  await page.goto('/exemplo');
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
