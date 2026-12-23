// Lista grande em celular lento: 500 itens, já guardados no aparelho, com a CPU 4 vezes mais lenta.
import { expect, test, type Page } from '@playwright/test';
import { doc, writeBatch } from 'firebase/firestore';
import { abrir, elo, espaco, itemDe, lista, membro, montar, pessoa, semRegras } from './apoio';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

const TOTAL = 500;
const LIMITE = 1500; // milissegundos

/** Toca e conta até a tela estar pintada com `quantos` itens. O relógio é o da página, que também está lenta. */
const cronometrar = (page: Page, seletor: string, quantos: number) => page.evaluate(async ([s, n]) => {
  const quadro = () => new Promise(requestAnimationFrame);
  const inicio = performance.now();
  document.querySelector<HTMLElement>(s)!.click();
  while (document.querySelectorAll('[data-item]').length !== n) await quadro();
  await quadro();
  await quadro(); // o primeiro quadro começa antes da pintura; no segundo, ela já saiu
  return Math.round(performance.now() - inicio);
}, [seletor, quantos] as const);

test('500 itens, CPU 4× mais lenta: a lista já em cache abre em menos de 1,5 s', async ({ page, context }) => {
  test.setTimeout(120_000);
  const uid = await abrir(page, pessoa('Ana'));
  const e = await montar([membro(uid, 'Ana'), membro('B', 'Bia Nogueira')], { 'espacos/s1': espaco('Fábrica'), 'listas/l1': lista([uid]) });
  await semRegras(async (b) => {
    for (let de = 0; de < TOTAL; de += 250) {
      const lote = writeBatch(b); // cada lote leva até 500 gravações
      for (let i = de; i < de + 250; i++) {
        const valores = { produto: `Produto ${i}`, tipo: `Tipo ${i % 10}`, subtipo: `Subtipo ${i % 50}` };
        lote.set(doc(b, `${e}/listas/l1/itens/i${i}`), itemDe(i % 2 ? uid : 'B', valores, (i % 20) + 2, i % 2));
      }
      await lote.commit();
    }
  });
  await elo(page, 'Pedido da semana').click();
  await expect(page.locator('[data-item]')).toHaveCount(TOTAL, { timeout: 30_000 });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.goto('/');
  await expect(elo(page, 'Pedido da semana')).toBeVisible();

  await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const tempos: number[] = [];
  const sossegar = () => page.waitForTimeout(1500); // com a CPU lenta, desmontar a lista anterior ainda ocupa a página
  for (let vez = 0; vez < 5; vez++) {
    await sossegar();
    tempos.push(await cronometrar(page, 'a[href="/lista/l1"]', TOTAL));
    await page.goBack();
    await expect(elo(page, 'Pedido da semana')).toBeVisible();
  }
  // Dar baixa em uma lista deste tamanho também não pode demorar.
  await sossegar();
  await cronometrar(page, 'a[href="/lista/l1"]', TOTAL);
  await sossegar();
  const baixa = await cronometrar(page, '[data-item] button[aria-label^="Baixa de tudo"]', TOTAL - 1);
  // Só para saber, sem limite: recarregar o app já dentro da lista, com o código e a sessão frios.
  const antes = Date.now();
  await page.reload();
  await page.waitForFunction((n) => document.querySelectorAll('[data-item]').length === n, TOTAL - 1);
  const recarregar = Date.now() - antes;
  test.info().annotations.push({ type: 'medida', description: `abrir: ${tempos.join(', ')} ms; dar baixa: ${baixa} ms; recarregar: ${recarregar} ms` });
  console.log(`500 itens, CPU 4×: abrir ${tempos.join(', ')} ms; dar baixa ${baixa} ms; recarregar ${recarregar} ms`);
  expect(Math.max(...tempos)).toBeLessThan(LIMITE);
  expect(baixa).toBeLessThan(LIMITE);
});
