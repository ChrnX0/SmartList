// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import type { Operacao } from '../dados/pendentes';
import { AvisoRecusa } from './AvisoRecusa';

afterEach(cleanup);

const op = (descricao: string, incerta = false): Operacao =>
  ({ id: descricao, uid: 'ana', em: 1, caminho: 'x', historicoNovo: true, recusada: true, descricao, incerta });

test('sem recusa, não mostra nada', () => {
  render(<AvisoRecusa recusas={[]} aoDispensar={() => {}} />);
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.getByRole('alert').textContent).toBe('');
});

test.each([
  [[op('Baixa de 2 em Morango')], ['1 alteração não foi aceita: Baixa de 2 em Morango']],
  [[op('Baixa de 2 em Morango'), op('Restauração de Uva')], ['2 alterações não foram aceitas: Baixa de 2 em Morango; Restauração de Uva']],
  [[op('Edição de Uva'), op('Nome da lista: Loja A', true)], ['1 alteração não foi aceita: Edição de Uva', '1 alteração pode não ter sido aceita: Nome da lista: Loja A']],
  [[op('A', true), op('B', true)], ['2 alterações podem não ter sido aceitas: A; B']],
])('diz quantas e quais', (recusas, textos) => {
  const { container } = render(<AvisoRecusa recusas={recusas} aoDispensar={() => {}} />);
  expect([...container.querySelectorAll('p')].map((p) => p.textContent)).toEqual(textos);
});

test('só some com o toque', () => {
  const dispensar = vi.fn();
  const recusas = [op('Baixa de 2 em Morango')];
  render(<AvisoRecusa recusas={recusas} aoDispensar={dispensar} />);
  fireEvent.click(screen.getByRole('button', { name: 'Entendi' }));
  expect(dispensar).toHaveBeenCalledWith(recusas);
});
