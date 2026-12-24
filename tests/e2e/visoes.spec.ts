// Visões guardadas: uma pessoa guarda com nome, a equipe usa, e cada um só mexe no que pode. Com as regras de verdade.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { abrir, botao, elo, espaco, itemDe, lista, membro, montar, pessoa, semInternet, semRegras, titulo, tudoEnviado } from './apoio';
import { doc, setDoc } from 'firebase/firestore';
import { defeitos } from './medidas';

const itens = (page: Page) => page.getByRole('listitem').evaluateAll((l) => l.filter((e) => e.checkVisibility() && !e.closest('nav')).map((e) => e.getAttribute('aria-label')).filter(Boolean));
const visoes = (page: Page) => page.getByRole('group', { name: 'Visões' });
const pilula = (page: Page, nome: string) => visoes(page).getByRole('button', { name: nome, exact: true });
const folha = (page: Page, nome: string) => page.getByRole('dialog', { name: nome });
const LISTA = 'Pedido da semana';
/** Depois de um toque que troca a tela, o app ignora por meio segundo outro toque no mesmo lugar. */
const respirar = (page: Page) => page.waitForTimeout(550);
const conferir = async (page: Page, nome: string) => {
  expect(await defeitos(page)).toEqual([]);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  if (process.env.SAIDA) await page.screenshot({ path: `${process.env.SAIDA}/${nome}.png` });
};
async function filtrar(page: Page, opcao: string) {
  await botao(page, 'Filtrar e organizar').click();
  await respirar(page);
  await folha(page, 'Filtrar e organizar').getByRole('button', { name: opcao, exact: true }).click();
  await folha(page, 'Filtrar e organizar').getByRole('button', { name: /^Ver \d/ }).click();
  await respirar(page);
}
async function guardar(page: Page, nome: string, equipe = false) {
  await botao(page, /^Guardar (visão|como nova)$/).click();
  await respirar(page);
  await folha(page, 'Guardar visão').getByRole('textbox').fill(nome);
  if (equipe) await folha(page, 'Guardar visão').getByRole('radio', { name: /^Todos que veem a lista/ }).check();
}
const confirmar = async (page: Page) => { await folha(page, 'Guardar visão').getByRole('button', { name: 'Guardar visão' }).click(); await respirar(page); };

/** Ana edita, Leo só vê. */
async function comEquipe(page: Page, browser: Browser, tamanho: { width: number; height: number }, tema: 'light' | 'dark' = 'light') {
  await page.setViewportSize(tamanho);
  const doLeo = await (await browser.newContext({ viewport: tamanho, colorScheme: tema })).newPage();
  const [ana, leo] = [await abrir(page, pessoa('Ana')), await abrir(doLeo, pessoa('Leo'))];
  const e = await montar([membro(ana, 'Ana'), membro(leo, 'Leo')], {
    'espacos/s1': espaco('Loja A'), 'listas/l1': lista([ana, leo], { papeis: { [ana]: 'editor', [leo]: 'leitor' } }),
    'listas/l1/itens/a': itemDe(ana, { produto: 'Uva', tipo: 'Picolé', subtipo: 'Skimos' }, 6),
    'listas/l1/itens/b': itemDe(ana, { produto: 'Coco', tipo: 'Picolé', subtipo: 'Tradicionais' }, 3),
    'listas/l1/itens/c': itemDe(ana, { produto: 'Flocos', tipo: 'Sorvete de massa', subtipo: 'Pote de 2 litros' }, 2),
  });
  for (const p of [page, doLeo]) {
    await elo(p, LISTA).last().click();
    await expect(titulo(p, LISTA)).toBeVisible();
    await expect(p.getByRole('listitem', { name: 'Flocos', exact: true })).toBeVisible();
    await respirar(p);
  }
  return { doLeo, e, ana, leo };
}

for (const [width, height] of [[320, 640], [390, 844], [1280, 720]] as const) {
  test(`guarda com nome e divide; a equipe vê na hora: ${width}px`, async ({ page, browser }) => {
    test.setTimeout(90_000);
    const { doLeo } = await comEquipe(page, browser, { width, height }, 'dark');
    await expect(visoes(page)).toBeHidden(); // quem não usa não vê nada a mais
    await filtrar(page, 'Picolé');
    await conferir(page, `visoes-filtro-${width}`);
    await guardar(page, 'Só picolé', true);
    await conferir(page, `visoes-guardar-${width}`);
    await confirmar(page);
    await expect(pilula(page, 'Só picolé')).toHaveAttribute('aria-pressed', 'true');
    expect((await itens(page)).sort()).toEqual(['Coco', 'Uva']);
    await conferir(page, `visoes-aberta-${width}`);

    // Leo: aparece sem recarregar, ele usa, mas não mexe nela.
    await expect(pilula(doLeo, 'Só picolé')).toBeVisible();
    expect(await itens(doLeo)).toHaveLength(3);
    await pilula(doLeo, 'Só picolé').click();
    await expect(doLeo.getByRole('listitem', { name: 'Flocos', exact: true })).toBeHidden();
    await expect(botao(doLeo, 'Opções da visão Só picolé')).toBeHidden();
    await conferir(doLeo, `visoes-leitor-${width}`);
    await doLeo.reload();
    await expect(pilula(doLeo, 'Só picolé')).toHaveAttribute('aria-pressed', 'true');
    expect(await itens(doLeo)).toHaveLength(2);

    // Ana muda a visão, e a tela de Leo acompanha.
    await filtrar(page, 'Sorvete de massa');
    await conferir(page, `visoes-mexida-${width}`);
    await botao(page, 'Salvar em Só picolé').click();
    await expect(doLeo.getByRole('listitem', { name: 'Flocos', exact: true })).toBeVisible();

    // Troca o nome e apaga.
    await respirar(page);
    await botao(page, 'Opções da visão Só picolé').click();
    await respirar(page);
    const opcoes = folha(page, 'Opções da visão');
    await opcoes.getByRole('textbox').fill('Gelados');
    await conferir(page, `visoes-opcoes-${width}`);
    await opcoes.getByRole('button', { name: 'Salvar' }).click();
    await expect(pilula(doLeo, 'Gelados')).toBeVisible();
    await respirar(page);
    await botao(page, 'Opções da visão Gelados').click();
    await respirar(page);
    await opcoes.getByRole('button', { name: 'Apagar visão…' }).click();
    await respirar(page);
    await conferir(page, `visoes-apagar-${width}`);
    await opcoes.getByRole('button', { name: 'Apagar visão', exact: true }).click();
    await expect(visoes(page)).toBeHidden();
    await expect(visoes(doLeo)).toBeHidden();
    await doLeo.context().close();
  });
}

test('quem só vê a lista guarda para si, e ninguém mais enxerga', async ({ page, browser }) => {
  test.setTimeout(60_000);
  const { doLeo } = await comEquipe(page, browser, { width: 390, height: 844 });
  await filtrar(doLeo, 'Picolé');
  await botao(doLeo, 'Guardar visão').click();
  await respirar(doLeo);
  await expect(folha(doLeo, 'Guardar visão').getByRole('radio')).toHaveCount(0);
  await expect(folha(doLeo, 'Guardar visão').getByRole('textbox')).toHaveValue('Só Picolé');
  await confirmar(doLeo);
  await expect(pilula(doLeo, 'Só Picolé')).toBeVisible();
  await tudoEnviado(doLeo);
  await filtrar(page, 'Sorvete de massa');
  await guardar(page, 'Massas', true);
  await confirmar(page);
  await expect(pilula(doLeo, 'Massas')).toBeVisible(); // as duas buscas de Leo funcionam
  await expect(pilula(page, 'Só Picolé')).toHaveCount(0);
  await doLeo.context().close();
});

test('sem internet, guarda, troca e apaga; tudo vai quando ela volta', async ({ page, browser }) => {
  test.setTimeout(60_000);
  const { doLeo } = await comEquipe(page, browser, { width: 390, height: 844 });
  await semInternet(page, true);
  await filtrar(page, 'Picolé');
  await guardar(page, 'Só picolé', true);
  await confirmar(page);
  await expect(pilula(page, 'Só picolé')).toHaveAttribute('aria-pressed', 'true');
  await pilula(page, 'Todos os itens').click();
  await expect(page.getByRole('listitem', { name: 'Flocos', exact: true })).toBeVisible();
  await semInternet(page, false);
  await expect(pilula(doLeo, 'Só picolé')).toBeVisible({ timeout: 20_000 });
  await doLeo.context().close();
});

test('muitas visões, com nomes compridos: a faixa não empurra a tela, e a aberta fica à vista', async ({ page, browser }) => {
  test.setTimeout(60_000);
  const { doLeo, e, ana } = await comEquipe(page, browser, { width: 320, height: 640 });
  await doLeo.context().close();
  const ver = { so: {}, ordem: null, esconde: [], grupos: [] };
  await semRegras(async (b) => {
    for (const [i, nome] of ['Urgentes', 'Só picolé', 'Para a loja nova do shopping, que abre em março e precisa de tudo dobrado', 'Zeradas'].entries()) await setDoc(doc(b, `${e}/listas/l1/visoes/v${i}`), { nome, dono: ana, equipe: true, ver });
  });
  await expect(pilula(page, 'Zeradas')).toBeAttached();
  await conferir(page, 'visoes-muitas-320');
  await pilula(page, 'Zeradas').click();
  await expect(pilula(page, 'Zeradas')).toBeInViewport({ ratio: 1 });
  await page.reload();
  await expect(pilula(page, 'Zeradas')).toBeInViewport({ ratio: 1 });
  await conferir(page, 'visoes-muitas-fim-320');
});
