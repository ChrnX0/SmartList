// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { entrar } from '../../dados/sessao';
import { Entrar } from './Entrar';

vi.mock('../../dados/sessao', () => ({ entrar: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test('ao mostrar a mensagem, deixa o erro original no console', async () => {
  const falha = { code: 'auth/unauthorized-domain' };
  vi.mocked(entrar).mockRejectedValueOnce(falha);
  const registrar = vi.spyOn(console, 'error').mockImplementation(() => {});

  render(<Entrar />);
  fireEvent.click(screen.getByRole('button'));

  await screen.findByText('Não foi possível entrar. Tente de novo.');
  expect(registrar).toHaveBeenCalledWith(falha);
});
