import type { Page } from '@playwright/test';

export interface Pessoa {
  sub: string; // identificador fixo da pessoa na conta de mentira
  email: string;
  nome: string;
}

/** Entra no app com uma conta de mentira, aceita só pelo emulador. */
export async function entrarComo(page: Page, pessoa: Pessoa) {
  await page.waitForFunction(() => 'entrarComo' in window);
  await page.evaluate((dados) => window.entrarComo!(dados), pessoa);
}
