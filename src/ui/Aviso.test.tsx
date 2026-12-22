// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { Aviso } from './Aviso';

afterEach(cleanup);

test('sem texto, a região continua na página, vazia, para o leitor de tela', () => {
  render(<Aviso texto={null} />);
  expect(screen.getByRole('status').textContent).toBe('');
  expect(screen.queryByRole('button')).toBeNull();
});

test('mostra o texto e executa a ação ao tocar', () => {
  const desfazer = vi.fn();
  render(<Aviso texto="Morango concluído" acao={{ rotulo: 'Desfazer', aoTocar: desfazer }} />);
  expect(screen.getByRole('status').textContent).toContain('Morango concluído');
  fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }));
  expect(desfazer).toHaveBeenCalledOnce();
});

test('sem ação, não mostra botão', () => {
  render(<Aviso texto="Lista arquivada" />);
  expect(screen.queryByRole('button')).toBeNull();
});
