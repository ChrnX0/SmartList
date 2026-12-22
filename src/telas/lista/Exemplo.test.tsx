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
  expect(linha('Chocolate').getByRole('button', { name: /faltam 4 de 6, caixa A/ })).toBeTruthy();
});

test('o anel da baixa mostra quanto já saiu, e fica vazio antes da primeira baixa', () => {
  render(<Exemplo />);
  const feito = (nome: string) => linha(nome).getByRole('button', { name: /^Baixa de tudo/ }).querySelector('[data-progresso]');
  // Limão: saíram 5 de 8, ou 62,5%.
  expect(feito('Limão')!.getAttribute('stroke-dasharray')).toBe('62.5 100');
  expect(feito('Morango')).toBeNull();
});

test('quem só dá baixa vê a quantidade, mesmo sem [−] e [+]', () => {
  render(<Exemplo papel="baixa" />);
  expect(linha('Coco queimado com castanha').getByText('1.250')).toBeTruthy();
});

test('dar baixa conclui o item, e desfazer traz de volta com o mesmo restante', () => {
  render(<Exemplo />);
  fireEvent.click(linha('Chocolate').getByRole('button', { name: /^Baixa de tudo/ }));
  expect(screen.getByRole('status').textContent).toContain('Chocolate concluído');
  expect(linha('Chocolate').queryByRole('button', { name: /^Baixa de tudo/ })).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }));
  expect(linha('Chocolate').getByRole('button', { name: /faltam 4 de 6, caixa A/ })).toBeTruthy();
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
  const concluidos = grupo(/^Concluídos/);
  expect(concluidos.getAttribute('aria-expanded')).toBe('false'); // começa recolhido, como no desenho
  fireEvent.click(concluidos);
  expect(linha('Maracujá').getByText('+2 a mais')).toBeTruthy();
});

/** Toca como quem usa teclado: o foco está no botão na hora do toque. */
function tocar(botao: HTMLElement) {
  botao.focus();
  fireEvent.click(botao);
}
const falta = (nome: string) => linha(nome).getByRole('button', { name: /falta/ });

test('depois de concluir, o foco vai para o próximo item; desfazer leva ao item que voltou', () => {
  render(<Exemplo />);
  tocar(linha('Chocolate').getByRole('button', { name: /^Baixa de tudo/ }));
  expect(document.activeElement).toBe(falta('Morango'));
  tocar(screen.getByRole('button', { name: 'Desfazer' }));
  expect(document.activeElement).toBe(falta('Chocolate'));
});

test('concluir o último item leva o foco ao anterior', () => {
  render(<Exemplo />);
  tocar(linha('Casquinha crocante').getByRole('button', { name: /^Baixa de tudo/ }));
  expect(document.activeElement).toBe(falta('Creme'));
});

test('restaurar leva o foco ao item de volta na lista; com o grupo recolhido, ao título', () => {
  render(<Exemplo />);
  tocar(screen.getByRole('button', { name: 'Restaurar Abacaxi' }));
  expect(document.activeElement).toBe(falta('Abacaxi'));

  fireEvent.click(grupo(/^Tradicionais/));
  tocar(screen.getByRole('button', { name: 'Restaurar Maracujá' }));
  expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
});

test('[−] que conclui o item avisa, oferece desfazer e não perde o foco', () => {
  render(<Exemplo />);
  // Limão: pedido 8, baixado 5. Três toques em [−] deixam o pedido igual ao que já saiu.
  const menos = () => linha('Limão').getByRole('button', { name: /^Diminuir/ });
  tocar(menos());
  tocar(menos());
  expect(screen.getByRole('status').textContent).toBe('');
  tocar(menos());
  expect(screen.getByRole('status').textContent).toContain('Limão concluído');
  expect(document.activeElement).toBe(falta('Uva'));
  tocar(screen.getByRole('button', { name: 'Desfazer' }));
  expect(falta('Limão').getAttribute('aria-label')).toMatch(/falta 1 de 6, caixa A/);
});

test('"falta 1" e "faltam 2"', () => {
  render(<Exemplo />);
  expect(falta('Morango').getAttribute('aria-label')).toContain('faltam 2,');
  fireEvent.click(linha('Morango').getByRole('button', { name: /^Diminuir/ }));
  expect(falta('Morango').getAttribute('aria-label')).toContain('falta 1,');
});
