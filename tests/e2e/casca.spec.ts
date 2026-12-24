import { readFile, writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('abre sem internet depois da primeira visita', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await context.setOffline(true);
  await page.goto('/qualquer/rota');
  await expect(page.getByRole('heading', { name: 'SmartList' })).toBeVisible();
});

test('tem manifesto e ícones para instalar', async ({ page, request }) => {
  await page.goto('/');
  const endereco = await page.locator('link[rel="manifest"]').getAttribute('href', { timeout: 5000 });
  const manifesto = await (await request.get(endereco!)).json();
  expect(manifesto).toMatchObject({ name: 'SmartList', lang: 'pt-BR', display: 'standalone' });

  const icones: { src: string; sizes: string; purpose?: string }[] = manifesto.icons;
  expect(icones.map((i) => `${i.sizes} ${i.purpose ?? 'any'}`)).toEqual([
    '192x192 any',
    '512x512 any',
    '512x512 maskable',
  ]);
  for (const icone of icones) {
    const resposta = await request.get(icone.src);
    expect(resposta.headers()['content-type']).toBe('image/png');
  }
});

test('os cabeçalhos do Cloudflare chegam à pasta publicada: proteção em tudo e sw.js sempre conferido', async () => {
  const regras = new Map<string, string[]>();
  let caminho = '';
  for (const linha of (await readFile('dist-emulador/_headers', 'utf8')).split(/\r?\n/)) {
    if (!linha.trim() || linha.startsWith('#')) continue;
    if (/^\s/.test(linha)) regras.get(caminho)!.push(linha.trim());
    else regras.set(caminho = linha.trim(), []);
  }
  expect(Object.fromEntries(regras)).toEqual({
    '/*': ['X-Frame-Options: DENY', 'X-Content-Type-Options: nosniff'],
    '/sw.js': ['Cache-Control: no-cache'],
  });
});

test('avisa que há versão nova e atualiza ao tocar em Atualizar', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();

  const original = await readFile('dist-emulador/sw.js', 'utf8');
  try {
    // Um byte diferente basta para o navegador tratar como versão nova.
    await writeFile('dist-emulador/sw.js', `${original}\n// versão nova`);
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.update());

    await expect(page.getByRole('status').filter({ hasText: 'Nova versão disponível' })).toHaveCount(1);
    const recarregou = page.waitForEvent('load');
    await page.getByRole('button', { name: 'Atualizar' }).click();
    await recarregou;

    await expect(page.getByRole('heading', { name: 'SmartList' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Atualizar' })).toBeHidden();
  } finally {
    await writeFile('dist-emulador/sw.js', original);
  }
});

test('o ícone da aba também funciona sem internet', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await context.setOffline(true);
  const ok = await page.evaluate(() => fetch('/icones/icone.svg').then((r) => r.ok, () => false));
  expect(ok).toBe(true);
});
