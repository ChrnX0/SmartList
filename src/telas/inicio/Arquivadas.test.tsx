// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { hora, lista, membro } from '../../dominio/exemplos';

const banco = vi.hoisted(() => ({ listas: [] as unknown[] }));
vi.mock('../../dados/listas', () => ({
  useEspacos: () => [{ id: 'e1', nome: 'Loja A', ordem: 1, papeis: {}, criadores: [], arquivado: false }],
  useListas: () => banco.listas, useSituacaoListas: () => ({ confirmado: true, falhou: false }), arquivarEspaco: vi.fn(),
}));
vi.mock('./Inicio', () => ({ lembrarAberta: vi.fn() }));
const { Arquivadas } = await import('./Arquivadas');

afterEach(cleanup);

test('a lista arquivada mostra quando foi concluída, se foi', () => {
  banco.listas = [
    lista({ id: 'a', nome: 'Pedido 1', arquivada: true, concluidaEm: hora('2025-12-20T15:00:00Z') }), lista({ id: 'b', nome: 'Pedido 2', arquivada: true }),
  ];
  render(<Arquivadas eu={membro()} />);
  expect(screen.getByRole('link', { name: /Pedido 1/ }).textContent).toMatch(/Loja A.*Concluída em 20\/12\/2025, \d\d:00/);
  expect(screen.getByRole('link', { name: /Pedido 2/ }).textContent).not.toContain('Concluída');
});
