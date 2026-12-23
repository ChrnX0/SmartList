// @vitest-environment jsdom
// O convite que o servidor ainda está usando, com dados de mentira. O caminho com o banco está em tests/e2e/compartilhar.spec.ts.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { EmpresaAtual } from '../../dados/empresa';
import { membro } from '../../dominio/exemplos';

const banco = vi.hoisted(() => ({ situacao: { daCopia: false, entrando: new Set<string>(), faltamConvites: false } }));
vi.mock('../../dados/empresa', () => ({ useSituacao: () => banco.situacao }));
const { PessoasComPapel, Salvar } = await import('./Papeis');

const olga = membro({ id: 'olga', uid: 'olga', nome: 'Olga', organizador: true });
const bia = membro({ id: 'bia', uid: 'bia', nome: 'Bia' });
const atual = { empresa: { id: 'e1' }, eu: olga, membros: new Map([olga, bia].map((m) => [m.uid, m])) } as unknown as EmpresaAtual;
const salvou = vi.fn();
const tela = () => <PessoasComPapel atual={atual} acessoDe={() => ['Sem acesso']} miolo={(_, fechar) => <><input aria-label="Escolha" /><Salvar aoSalvar={() => { salvou(); fechar(); }} /></>} />;
const alterar = () => screen.queryByRole('button', { name: 'Alterar acesso de Bia' });
const TEXTO = 'Entrando na empresa. O acesso aparece em instantes.';

beforeEach(() => {
  salvou.mockReset();
  banco.situacao = { daCopia: false, entrando: new Set(), faltamConvites: false };
  HTMLDialogElement.prototype.showModal = function abre() { this.open = true; };
  HTMLDialogElement.prototype.close = function fecha() { this.open = false; };
});
afterEach(cleanup);

test('sem saber dos convites, "Alterar" fica à vista e espera', () => {
  banco.situacao = { ...banco.situacao, faltamConvites: true };
  const { rerender } = render(tela());
  expect(alterar()!.getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(alterar()!);
  expect(screen.queryByRole('dialog')).toBeNull();
  banco.situacao = { ...banco.situacao, faltamConvites: false };
  rerender(tela());
  fireEvent.click(alterar()!);
  expect(screen.getByRole('dialog', { name: 'Bia' })).toBeTruthy();
});

test('o convite aparece com a folha aberta: nada é gravado por cima, e a escolha não se perde', () => {
  const { rerender } = render(tela());
  fireEvent.click(alterar()!);
  fireEvent.change(screen.getByLabelText('Escolha'), { target: { value: 'editor' } });
  banco.situacao = { ...banco.situacao, entrando: new Set(['bia']) };
  rerender(tela());
  expect(alterar()).toBeNull();
  expect(screen.getAllByText(TEXTO)).toHaveLength(2); // na linha e na folha
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  expect(salvou).not.toHaveBeenCalled();
  banco.situacao = { ...banco.situacao, entrando: new Set() };
  rerender(tela());
  expect((screen.getByLabelText('Escolha') as HTMLInputElement).value).toBe('editor');
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  expect(salvou).toHaveBeenCalledTimes(1);
});
