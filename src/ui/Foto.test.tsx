// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { Foto } from './Foto';

afterEach(cleanup);

test.each([
  ['Bia Nogueira', 'BN'],
  ['Bia de Souza Nogueira', 'BN'],
  ['bia', 'B'],
  [' Érica  lima ', 'ÉL'],
  ['', '?'],
])('sem foto, "%s" vira "%s"', (nome, iniciais) => {
  const { container } = render(<Foto membro={{ nome, fotoUrl: '' }} />);
  expect(container.firstElementChild!.getAttribute('data-iniciais')).toBe(iniciais);
  expect(container.querySelector('img')).toBeNull();
  expect(screen.getByRole('img', { name: nome.trim().replace(/ +/g, ' ') || 'Pessoa sem nome' })).toBeTruthy();
});

test('com foto, mostra a imagem com o nome da pessoa', () => {
  render(<Foto membro={{ nome: 'Bia', fotoUrl: 'https://exemplo.test/bia.jpg' }} />);
  expect(screen.getByRole('img', { name: 'Bia' }).querySelector('img')?.getAttribute('src')).toBe('https://exemplo.test/bia.jpg');
});

test('foto que não carrega vira iniciais; uma foto nova é tentada de novo', () => {
  const { container, rerender } = render(<Foto membro={{ nome: 'Bia', fotoUrl: 'https://exemplo.test/velha.jpg' }} />);
  fireEvent.error(container.querySelector('img')!);
  expect(container.querySelector('img')).toBeNull();
  expect(container.firstElementChild!.getAttribute('data-iniciais')).toBe('B');

  rerender(<Foto membro={{ nome: 'Bia', fotoUrl: 'https://exemplo.test/nova.jpg' }} />);
  expect(container.querySelector('img')?.getAttribute('src')).toBe('https://exemplo.test/nova.jpg');
});

test('foto que falhou sem internet é tentada de novo quando a internet volta', () => {
  const { container } = render(<Foto membro={{ nome: 'Bia', fotoUrl: 'https://exemplo.test/bia.jpg' }} />);
  fireEvent.error(container.querySelector('img')!);
  expect(container.querySelector('img')).toBeNull();
  fireEvent(window, new Event('online'));
  expect(container.querySelector('img')).not.toBeNull();
});

test('a cor das iniciais vem do nome: a mesma pessoa tem sempre a mesma', () => {
  const cor = (nome: string) => render(<Foto membro={{ nome, fotoUrl: '' }} />).container.firstElementChild!.className;
  expect(cor('Bia Nogueira')).toBe(cor('Bia Nogueira'));
  expect(new Set(['Bia Nogueira', 'Caio Prado', 'Duda Reis'].map(cor)).size).toBe(3);
});

test('nome só com caracteres invisíveis conta como sem nome', () => {
  render(<Foto membro={{ nome: ' \u200B\u3164', fotoUrl: '' }} />);
  expect(screen.getByRole('img', { name: 'Pessoa sem nome' }).dataset.iniciais).toBe('?');
});
