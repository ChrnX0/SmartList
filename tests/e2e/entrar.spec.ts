import { execFileSync } from 'node:child_process';
import { globSync, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { expect, test } from '@playwright/test';
import { entrarComo } from './apoio';

const ana = { sub: 'ana', email: 'ana@teste.com', nome: 'Ana' };
const botao = { name: 'Entrar com Google' };

test('entra e continua dentro ao recarregar sem internet', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'SmartList' })).toBeVisible();
  await expect(page.getByRole('button', botao)).toBeVisible();

  await entrarComo(page, ana);
  await expect(page.getByText('Ana', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', botao)).toBeHidden();

  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  // Anota se o botão de entrar chega a piscar enquanto a sessão carrega.
  await page.addInitScript(() => {
    new MutationObserver(() => {
      if (document.querySelector('button')?.textContent === 'Entrar com Google') sessionStorage.setItem('piscou', 'sim');
    }).observe(document, { childList: true, subtree: true });
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('Ana', { exact: true })).toBeVisible();
  await expect(page.getByText('Sem conexão', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('piscou'))).toBeNull();
});

test('sem internet e sem conta, explica que o primeiro acesso precisa de internet', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByRole('button', botao)).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText('O primeiro acesso precisa de internet.')).toBeVisible();
});

// A janela do Google de verdade carrega apis.google.com, mesmo com o emulador. Para os testes
// não dependerem da internet, aqui só conferimos o caminho da falha; os textos de cada erro
// têm teste próprio em src/dados/erros-login.test.ts.
test('mostra uma mensagem quando o login falha', async ({ page }) => {
  await page.route('https://apis.google.com/**', (rota) => rota.abort());
  await page.goto('/');
  await page.getByRole('button', botao).click();
  await expect(page.getByRole('alert')).toHaveText('Não foi possível entrar. Tente de novo.');
});

test('tocar em entrar sem internet avisa que falta conexão', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByRole('button', botao)).toBeVisible();
  await context.setOffline(true);
  await page.getByRole('button', botao).click();
  await expect(page.getByRole('alert')).toContainText('Sem conexão');
});

test('a versão de produção não leva o atalho de teste e, sem configuração, explica o que falta', async ({ page }) => {
  test.setTimeout(90_000);
  const temJs = (pasta: string, palavra: string) =>
    globSync(`${pasta}/**/*.js`).some((arquivo) => readFileSync(arquivo, 'utf8').includes(palavra));
  // Prova de que a busca funciona: a versão do emulador tem o atalho.
  expect(temJs('dist-emulador', 'entrarComo')).toBe(true);
  expect(temJs('dist-emulador', 'bancada')).toBe(true);

  const pasta = await mkdtemp(join(tmpdir(), 'producao-'));
  try {
    // Chama o Vite pelo Node: no Windows, o npx tem outro nome e não abre direto.
    execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', pasta, '--emptyOutDir'], {
      env: {
        ...process.env,
        // Mesmo ligada por engano na publicação, a variável sozinha não pode ativar o emulador.
        VITE_EMULADOR: '1',
        VITE_FIREBASE_API_KEY: '',
        VITE_FIREBASE_AUTH_DOMAIN: '',
        VITE_FIREBASE_PROJECT_ID: '',
        VITE_FIREBASE_APP_ID: '',
      },
    });
    expect(temJs(pasta, 'entrarComo')).toBe(false);
    expect(temJs(pasta, 'bancada')).toBe(false);
    // A tela de exemplo, com dados de mentira, saiu do app: nem o conteúdo, nem o endereço, nem o arquivo podem voltar.
    expect(temJs(pasta, 'Skimos')).toBe(false);
    expect(temJs(pasta, '/exemplo')).toBe(false);
    expect(globSync(`${pasta}/**/*Exemplo*`)).toEqual([]);
    expect(temJs(pasta, 'demo-smartlist')).toBe(false);
    expect(temJs(pasta, '127.0.0.1:9099')).toBe(false);

    // Serve a pasta direto do disco, sem precisar de outro servidor.
    await page.route('http://producao.test/**', (rota) => {
      const caminho = new URL(rota.request().url()).pathname;
      return rota.fulfill({ path: join(pasta, extname(caminho) ? caminho : 'index.html') });
    });
    await page.goto('http://producao.test/');
    await expect(page.getByRole('heading', { name: 'SmartList' })).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('VITE_FIREBASE_API_KEY');
  } finally {
    await rm(pasta, { recursive: true, force: true });
  }
});
