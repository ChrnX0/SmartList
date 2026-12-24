// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { EmpresaAtual } from '../../dados/empresa';
import { membro } from '../../dominio/exemplos';
import type { Espaco } from '../../dominio/tipos';

const banco = vi.hoisted(() => ({ espacos: [] as unknown[], renomear: vi.fn() }));
vi.mock('../../dados/listas', () => ({
  useEspacos: () => banco.espacos, useListas: () => [], useSituacaoListas: () => ({ confirmado: true, falhou: false }), arquivarEspaco: vi.fn(), renomearEspaco: banco.renomear,
}));
vi.mock('../../dados/empresa', () => ({ useSituacao: () => ({ daCopia: false, entrando: new Map(), faltamConvites: null }) }));
vi.mock('./Inicio', () => ({ lembrarAberta: vi.fn() }));
const { CompartilharEspaco } = await import('./CompartilharEspaco');

const S1: Espaco = { id: 's1', nome: 'Loja A', ordem: 1, papeis: {}, criadores: [], arquivado: false };
function tela(organizador = true) {
  const eu = membro({ organizador });
  return <CompartilharEspaco id="s1" atual={{ empresa: { id: 'e1', nome: 'Teste', criadoPor: 'ana', criadoEm: null }, eu, membros: new Map([['ana', eu]]) } as EmpresaAtual} />;
}
const botao = () => screen.queryByRole('button', { name: 'Mudar nome do espaço' });
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(cleanup);

test('mudar o nome do espaço: só quem organiza, e não no arquivado', () => {
  banco.espacos = [S1];
  const { rerender } = render(tela(false));
  expect(botao()).toBeNull();
  rerender(tela());
  fireEvent.click(botao()!);
  const campo = screen.getByRole<HTMLInputElement>('textbox', { name: 'Nome do espaço' });
  expect(campo.value).toBe('Loja A');
  fireEvent.change(campo, { target: { value: 'Loja Centro' } });
  fireEvent.submit(campo);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(banco.renomear).toHaveBeenCalledExactlyOnceWith(S1, 'Loja Centro');

  fireEvent.click(botao()!);
  banco.espacos = [{ ...S1, arquivado: true }]; // por outra pessoa, com a folha aberta
  rerender(tela());
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(botao()).toBeNull();
  expect(document.activeElement!.id).toBe('titulo');
});
