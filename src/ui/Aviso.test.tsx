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

test('dois avisos ficam no mesmo lugar da página, um depois do outro', () => {
  render(<><Aviso texto="Nova versão disponível" /><Aviso texto="Morango concluído" /></>);
  const [a, b] = screen.getAllByRole('status');
  expect(a!.parentElement).toBe(b!.parentElement);
  expect(document.querySelectorAll('#avisos')).toHaveLength(1);
});

test('o mesmo texto de novo muda o conteúdo, para o leitor de tela anunciar outra vez', () => {
  const { rerender } = render(<Aviso texto="Baixa de 1 em Uva" vez={1} />);
  const antes = screen.getByRole('status').textContent;
  rerender(<Aviso texto="Baixa de 1 em Uva" vez={2} />);
  const depois = screen.getByRole('status').textContent;
  expect(depois).not.toBe(antes);
  expect(depois!.trim()).toBe(antes!.trim());
});
