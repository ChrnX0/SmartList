// O que muda quando a tela é maior que a do celular: a lateral com as listas, os cartões com o que falta e o botão no alto.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { abrir, botao, elo, espaco, itemDe, lista, membro, montar, pessoa, TEXTO, titulo } from './apoio';
import { defeitos } from './medidas';

const lateral = (page: Page) => page.getByRole('navigation', { name: 'Listas' });
const faltam = (page: Page, nome: string) => page.getByRole('list', { name: `O que falta em ${nome}` });
/** As marcas que esticaram e os textos espremidos em tiras: cabem na tela, mas ninguém lê. */
const espremidos = (page: Page) => page.evaluate(() => [
  ...[...document.querySelectorAll<HTMLElement>('[data-letra]')].filter((m) => Math.abs(m.offsetWidth - m.offsetHeight) > 1).map((m) => `marca ${m.offsetWidth}x${m.offsetHeight}`),
  ...[...document.querySelectorAll<HTMLElement>('main li > :is(a, button) > span:not([data-letra])')].filter((t) => t.offsetWidth < 120).map((t) => `texto em ${t.offsetWidth}px: ${t.textContent}`),
]);
const COMPRIDO = 'Distribuidora Interestadual de Sorvetes Artesanais Supercalifragilisticoespialido';
const foto = async (page: Page, nome: string) => { if (process.env.SAIDA) await page.screenshot({ path: `${process.env.SAIDA}/${nome}.png` }); };

async function preparar(page: Page) {
  const uid = await abrir(page, pessoa('Ana'));
  await montar([membro(uid, 'Ana', true), membro('bia', 'Bia Nogueira')], {
    'espacos/s1': espaco('Loja A'), 'espacos/s2': espaco('Fábrica', { ordem: 2 }),
    'listas/l1': lista([uid]),
    ...Object.fromEntries(['Chocolate', 'Coco', 'Limão', 'Morango', 'Uva', 'Maracujá'].map((produto, i) => [`listas/l1/itens/i${i}`, itemDe('bia', { produto, tipo: 'Picolé', subtipo: i % 2 ? 'Skimos' : 'Tradicionais' }, 6, i === 0 ? 2 : 0)])),
    'listas/l1/itens/pronto': itemDe('bia', { produto: 'Já saiu' }, 2, 2),
    'listas/l2': lista([uid], { nome: 'Vazia', espacoId: 's2' }),
    'listas/l3': lista([uid], { nome: 'Pedido da loja', espacoId: 's2', campos: [{ id: 'r', nome: 'Sabor', tipo: 'referencia', listaRef: 'l1', ordem: 0 }, { id: 'q', nome: 'Quantidade', tipo: 'quantidade', ordem: 1 }], agrupamento: [], referencias: ['l1'] }),
    'listas/l3/itens/a': itemDe('bia', { r: 'i4' }, 1.5),
    'listas/l4': lista([uid], { nome: COMPRIDO, espacoId: 's2', campos: [TEXTO, { id: 'q', nome: 'Quantidade', tipo: 'quantidade', ordem: 1 }], agrupamento: [] }),
    'listas/l4/itens/a': itemDe('bia', { produto: COMPRIDO }, 999_999, 0, { unidade: COMPRIDO }),
  });
  await expect(elo(page, 'Pedido da semana').last()).toBeVisible();
}

for (const [nome, width, height] of [['janela', 768, 1024], ['notebook', 1280, 720], ['monitor', 1920, 1080]] as const) {
  test.describe(nome, () => {
    test.use({ viewport: { width, height } });

    test('o início mostra o que falta, e a lateral troca de lista', async ({ page }) => {
      test.setTimeout(60_000); // três telas, com a conferência de acessibilidade
      await preparar(page);
      await expect(faltam(page, 'Pedido da semana').getByRole('listitem')).toHaveCount(5); // quatro e "e outros"
      await expect(faltam(page, 'Pedido da semana')).toContainText('Chocolate4 caixa A');
      await expect(faltam(page, 'Pedido da semana')).not.toContainText('Já saiu');
      await expect(faltam(page, 'Pedido da loja')).toHaveText('Uva1,5 caixa A'); // o nome vem da outra lista
      await expect(page.getByText('Nada em aberto')).toHaveCount(1);
      expect(await defeitos(page)).toEqual([]);
      expect(await espremidos(page)).toEqual([]);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
      await foto(page, `inicio-${nome}`);

      await lateral(page).getByRole('link', { name: 'Pedido da semana' }).click();
      await expect(titulo(page, 'Pedido da semana')).toBeFocused();
      await expect(lateral(page).getByRole('link', { name: 'Pedido da semana' })).toHaveAttribute('aria-current', 'page');
      await expect(page.getByRole('listitem', { name: 'Morango', exact: true })).toBeVisible();
      expect(await defeitos(page)).toEqual([]);
      const novo = (await botao(page, 'Novo item').boundingBox())!;
      expect(novo.y).toBeLessThan(100); // no alto, não no pé
      await foto(page, `lista-${nome}`);

      await lateral(page).getByRole('link', { name: 'Pedido da loja' }).click();
      await expect(titulo(page, 'Pedido da loja')).toBeFocused();
      await lateral(page).getByRole('link', { name: 'Início' }).click();
      await expect(faltam(page, 'Pedido da semana')).toBeVisible();
      // O cartão inteiro abre a lista, também tocando no que falta.
      const caixa = (await faltam(page, 'Pedido da semana').boundingBox())!;
      await page.mouse.click(caixa.x + 20, caixa.y + 30);
      await expect(titulo(page, 'Pedido da semana')).toBeVisible();
    });

    test('a galeria de modelos cabe', async ({ page }) => {
      await preparar(page);
      await lateral(page).getByRole('link', { name: 'Nova lista' }).click();
      await expect(botao(page, /^Pedido de loja/)).toBeVisible();
      expect(await defeitos(page)).toEqual([]);
      expect(await espremidos(page)).toEqual([]);
      await foto(page, `nova-${nome}`);
      await botao(page, /^Compras/).click();
      await expect(page.getByRole('textbox', { name: 'Nome da lista' })).toHaveValue('Compras');
      expect((await defeitos(page)).filter((d) => d !== 'a lista não apareceu')).toEqual([]);
    });
  });
}

test('no celular não há lateral nem prévia', async ({ page }) => {
  await preparar(page);
  await expect(lateral(page)).toHaveCount(0);
  await expect(faltam(page, 'Pedido da semana')).toHaveCount(0);
  await foto(page, 'inicio-celular');
});

test('a lateral pergunta antes de largar uma mudança por salvar', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await preparar(page);
  await page.goto('/lista/l1/campos');
  await botao(page, 'Descer Produto').click();
  await lateral(page).getByRole('link', { name: 'Início' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/lista/l1/campos');
});

test('mudar o tamanho da janela troca o arranjo sem perder o item que está sendo escrito', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await preparar(page);
  await lateral(page).getByRole('link', { name: 'Pedido da semana' }).click();
  await botao(page, 'Novo item').click();
  await page.getByRole('textbox', { name: 'Produto' }).fill('Goiaba');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(lateral(page)).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Produto' })).toHaveValue('Goiaba');
});
