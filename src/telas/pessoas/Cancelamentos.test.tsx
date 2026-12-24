// @vitest-environment jsdom
// Dois avisos na tela: dispensado o primeiro, o segundo sobe para debaixo do dedo.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import type { EmpresaAtual } from '../../dados/empresa';
import { membro } from '../../dominio/exemplos';

const esquecer = vi.hoisted(() => vi.fn());
vi.mock('../../dados/cancelamentos', () => ({
  useCancelamentos: () => ['caio', 'davi'].map((n) => ({ empresaId: 'e2', nomeEmpresa: 'Outra', email: `${n}@teste.com`, resultado: 'entrou' })),
  esquecerCancelamento: esquecer, conferirDeNovo: () => {},
}));
vi.mock('../../dados/empresa', () => ({ useSituacao: () => ({ empresas: [], convidados: [] }), membroComEmail: () => undefined, abrirEmpresa: () => {} }));
const { Cancelamentos } = await import('./Cancelamentos');
afterEach(cleanup);

test('o segundo toque em "Entendi" não dispensa o aviso seguinte; longe dali, dispensa', () => {
  const eu = membro({ organizador: true });
  render(<Cancelamentos atual={{ empresa: { id: 'e1', nome: 'Teste' }, eu, membros: new Map([[eu.uid, eu]]) } as unknown as EmpresaAtual} aoDispensar={() => {}} aoRemover={() => {}} />);
  const tocar = (i: number, y: number) => fireEvent.click(screen.getAllByRole('button', { name: 'Entendi' })[i]!, { detail: 1, clientX: 100, clientY: y });
  tocar(0, 700);
  tocar(1, 700);
  expect(esquecer).toHaveBeenCalledOnce();
  tocar(1, 500);
  expect(esquecer).toHaveBeenCalledTimes(2);
});
