// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { BarraConexao } from './BarraConexao';

function simularConexao(conectado: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(conectado);
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test.each([
  [true, 0, ''],
  [true, 1, 'Enviando 1 alteração'],
  [true, 3, 'Enviando 3 alterações'],
  [false, 0, 'Sem conexão'],
  [false, 1, 'Sem conexão · 1 alteração pendente'],
  [false, 3, 'Sem conexão · 3 alterações pendentes'],
])('conectado=%s com %i pendente(s) mostra "%s"', (conectado, pendentes, texto) => {
  simularConexao(conectado);
  render(<BarraConexao pendentes={pendentes} />);
  // "status" é a região que o leitor de tela anuncia sem interromper; ela existe mesmo vazia.
  expect(screen.getByRole('status').textContent).toBe(texto);
});

test('muda sozinha quando a internet cai e volta', () => {
  simularConexao(true);
  render(<BarraConexao pendentes={3} />);

  simularConexao(false);
  act(() => void window.dispatchEvent(new Event('offline')));
  expect(screen.getByRole('status').textContent).toBe('Sem conexão · 3 alterações pendentes');

  simularConexao(true);
  act(() => void window.dispatchEvent(new Event('online')));
  expect(screen.getByRole('status').textContent).toBe('Enviando 3 alterações');
});
