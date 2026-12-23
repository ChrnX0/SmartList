// @vitest-environment jsdom
// O convite que o servidor ainda está usando, com dados de mentira. O caminho com o banco está em tests/e2e/compartilhar.spec.ts.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { EmpresaAtual } from '../../dados/empresa';
import { membro } from '../../dominio/exemplos';

const banco = vi.hoisted(() => ({ situacao: { daCopia: false, entrando: new Map<string, string>(), faltamConvites: null as string | null } }));
vi.mock('../../dados/empresa', () => ({ useSituacao: () => banco.situacao }));
const { PessoasComPapel, Salvar } = await import('./Papeis');

const olga = membro({ id: 'olga', uid: 'olga', nome: 'Olga', organizador: true });
const bia = membro({ id: 'bia', uid: 'bia', nome: 'Bia' });
const atual = { empresa: { id: 'e1' }, eu: olga, membros: new Map([olga, bia].map((m) => [m.uid, m])) } as unknown as EmpresaAtual;
const salvou = vi.fn();
const tela = () => <PessoasComPapel atual={atual} acessoDe={() => ['Sem acesso']} miolo={(_, fechar) => <><input aria-label="Escolha" /><Salvar aoSalvar={() => { salvou(); fechar(); }} /></>} />;
const alterar = () => screen.queryByRole('button', { name: 'Alterar acesso de Bia' });
const DEMORA = 'Está demorando. Se mudar agora, confira depois se ficou.';
const TEXTO = 'Entrando na empresa. O acesso aparece em instantes.';

beforeEach(() => {
  salvou.mockReset();
  banco.situacao = { daCopia: false, entrando: new Map(), faltamConvites: null };
  HTMLDialogElement.prototype.showModal = function abre() { this.open = true; };
  HTMLDialogElement.prototype.close = function fecha() { this.open = false; };
});
afterEach(cleanup);

test('sem saber dos convites, "Alterar" fica à vista e espera', () => {
  banco.situacao = { ...banco.situacao, faltamConvites: 'esperando' };
  const { rerender } = render(tela());
  expect(alterar()!.getAttribute('aria-disabled')).toBe('true');
  expect(screen.getAllByText('Conferindo os convites…')).toHaveLength(1);
  fireEvent.click(alterar()!);
  expect(screen.queryByRole('dialog')).toBeNull();
  banco.situacao = { ...banco.situacao, faltamConvites: null };
  rerender(tela());
  expect(screen.queryByText('Conferindo os convites…')).toBeNull();
  fireEvent.click(alterar()!);
  expect(screen.getByRole('dialog', { name: 'Bia' })).toBeTruthy();
  // Com a folha já aberta, ela também diz por que "Salvar" não responde.
  banco.situacao = { ...banco.situacao, faltamConvites: 'esperando' };
  rerender(tela());
  expect(within(screen.getByRole('dialog')).getByText('Conferindo os convites…')).toBeTruthy();
});

test.each([
  ['o convite', DEMORA, { entrando: new Map([['bia', 'demorou']]) }],
  ['a lista de convites', 'A conferência dos convites está demorando. Se mudar agora, confira depois se ficou.', { faltamConvites: 'demorou' }],
])('%s demora: "Alterar" e "Salvar" voltam, com aviso', (_, texto, demora) => {
  banco.situacao = { ...banco.situacao, ...demora };
  render(tela());
  expect(screen.getAllByText(texto)).toHaveLength(1);
  expect(alterar()!.getAttribute('aria-disabled')).toBe('false');
  fireEvent.click(alterar()!);
  expect(within(screen.getByRole('dialog')).getByText(texto)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  expect(salvou).toHaveBeenCalledTimes(1);
});

test('o convite aparece com a folha aberta: nada é gravado por cima, e a escolha não se perde', () => {
  const { rerender } = render(tela());
  fireEvent.click(alterar()!);
  fireEvent.change(screen.getByLabelText('Escolha'), { target: { value: 'editor' } });
  banco.situacao = { ...banco.situacao, entrando: new Map([['bia', 'esperando']]) };
  rerender(tela());
  expect(alterar()).toBeNull();
  expect(screen.getAllByText(TEXTO)).toHaveLength(2); // na linha e na folha
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  expect(salvou).not.toHaveBeenCalled();
  banco.situacao = { ...banco.situacao, entrando: new Map() };
  rerender(tela());
  expect((screen.getByLabelText('Escolha') as HTMLInputElement).value).toBe('editor');
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  expect(salvou).toHaveBeenCalledTimes(1);
});

test('a espera acaba com a folha aberta: "Salvar" volta, e a escolha fica', () => {
  const { rerender } = render(tela());
  fireEvent.click(alterar()!);
  fireEvent.change(screen.getByLabelText('Escolha'), { target: { value: 'editor' } });
  banco.situacao = { ...banco.situacao, entrando: new Map([['bia', 'esperando']]) };
  rerender(tela());
  const salvar = screen.getByRole('button', { name: 'Salvar' });
  expect(salvar.getAttribute('aria-disabled')).toBe('true');
  banco.situacao = { ...banco.situacao, entrando: new Map([['bia', 'demorou']]) };
  rerender(tela());
  expect(within(screen.getByRole('dialog')).getByText(DEMORA)).toBeTruthy();
  expect(salvar.getAttribute('aria-disabled')).toBe('false');
  expect((screen.getByLabelText('Escolha') as HTMLInputElement).value).toBe('editor');
  fireEvent.click(salvar);
  expect(salvou).toHaveBeenCalledTimes(1);
});
