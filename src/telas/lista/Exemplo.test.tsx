// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { Exemplo } from './Exemplo';

afterEach(cleanup);

const grupo = (nome: RegExp) => screen.getByRole('button', { name: nome });
const linha = (nome: string) => within(screen.getByRole('listitem', { name: nome }));

test('o grupo recolhe e abre, e o conteúdo recolhido sai do alcance do teclado', () => {
  render(<Exemplo />);
  const botao = grupo(/^Tradicionais/);
  const conteudo = document.getElementById(botao.getAttribute('aria-controls')!)!;
  expect(botao.getAttribute('aria-expanded')).toBe('true');
  expect(conteudo.hasAttribute('inert')).toBe(false);

  fireEvent.click(botao);
  expect(botao.getAttribute('aria-expanded')).toBe('false');
  expect(conteudo.hasAttribute('inert')).toBe(true);

  fireEvent.click(botao);
  expect(botao.getAttribute('aria-expanded')).toBe('true');
  expect(conteudo.hasAttribute('inert')).toBe(false);
});

test('com baixa parcial, mostra o que falta e o total pedido', () => {
  render(<Exemplo />);
  expect(linha('Chocolate').getByRole('button', { name: /restam 4 de 6 caixa A/ })).toBeTruthy();
});

test('dar baixa conclui o item, e desfazer traz de volta com o mesmo restante', () => {
  render(<Exemplo />);
  fireEvent.click(linha('Chocolate').getByRole('button', { name: /^Baixa de tudo/ }));
  expect(screen.getByRole('status').textContent).toContain('Chocolate concluído');
  expect(linha('Chocolate').queryByRole('button', { name: /^Baixa de tudo/ })).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }));
  expect(linha('Chocolate').getByRole('button', { name: /restam 4 de 6 caixa A/ })).toBeTruthy();
});

test('[−] e [+] mudam o pedido, e [−] para em 1', () => {
  render(<Exemplo />);
  const pedido = within(linha('Morango').getByRole('group', { name: 'Pedido de Morango' }));
  const menos = pedido.getByRole('button', { name: /^Diminuir/ });
  fireEvent.click(menos);
  expect(pedido.getByText('1')).toBeTruthy();
  expect(menos.getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(menos);
  expect(pedido.getByText('1')).toBeTruthy();
});

test('quem só dá baixa não vê [−] e [+]', () => {
  render(<Exemplo papel="baixa" />);
  expect(screen.queryByRole('group', { name: /^Pedido de/ })).toBeNull();
  expect(linha('Chocolate').getByRole('button', { name: /^Baixa de tudo/ })).toBeTruthy();
});

test('o excedente aparece no item concluído', () => {
  render(<Exemplo />);
  expect(linha('Maracujá').getByText('+2 a mais')).toBeTruthy();
});
