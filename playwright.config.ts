import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  // Um dos testes altera dist-emulador/sw.js, então eles não podem rodar ao mesmo tempo.
  workers: 1,
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'off',
    // O celular é onde o app mais é usado. Os outros arranjos são conferidos em larguras.spec.ts.
    viewport: { width: 390, height: 844 },
    // CHROMIUM_PATH aponta para um navegador já instalado; sem ela, usa o do Playwright.
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  webServer: {
    // Versão ligada ao emulador, numa pasta separada da de publicar.
    command: 'npx vite build --mode emulador && npx vite preview --mode emulador --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
  },
});
