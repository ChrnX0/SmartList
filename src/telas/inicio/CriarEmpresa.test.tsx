// @vitest-environment jsdom
// Quem ainda não tem empresa precisa saber com que endereço pedir o convite. O resto está em tests/e2e/empresa.spec.ts.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';

vi.mock('../../dados/empresa', () => ({ criarEmpresa: vi.fn() }));
const { CriarEmpresa } = await import('./CriarEmpresa');
afterEach(cleanup);

test('sem convite, a tela diz o e-mail da conta', () => {
  render(<CriarEmpresa principal escondido={false} email="fulano@teste.com" />);
  expect(screen.getByText('Para entrar numa empresa que já usa o SmartList, peça um convite para fulano@teste.com. Ou crie a sua:')).toBeTruthy();
});
