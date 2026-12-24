// @vitest-environment jsdom
// Mudar o nome da empresa enquanto outra pessoa também muda. O caminho com o banco está em tests/e2e/empresa.spec.ts.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { EmpresaAtual } from '../../dados/empresa';
import { membro } from '../../dominio/exemplos';

const renomear = vi.hoisted(() => vi.fn());
vi.mock('../../dados/empresa', () => ({ renomearEmpresa: renomear, membroComEmail: () => undefined }));
vi.mock('../../dados/cancelamentos', () => ({ useCancelamentos: () => [] }));
vi.mock('../../dados/pendentes', () => ({ aoRecusar: () => () => {} }));
vi.mock('./Cancelamentos', () => ({ Cancelamentos: () => null }));
const { Pessoas } = await import('./Pessoas');

const tela = (nome: string, organizador = true) => {
  const eu = membro({ organizador });
  return <Pessoas atual={{ empresa: { id: 'e1', nome }, eu, membros: new Map([[eu.uid, eu]]) } as unknown as EmpresaAtual} convidados={[]} incompleta={false} />;
};
const abrir = () => fireEvent.click(screen.getByRole('button', { name: 'Mudar nome da empresa' }));
const campo = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Nome da empresa' });
const digitar = (value: string) => fireEvent.change(campo(), { target: { value } });
const salvar = () => fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
const janela = () => screen.queryByRole('dialog');
const outra = () => screen.queryByText(/Outra pessoa mudou o nome/);

beforeEach(() => {
  renomear.mockReset();
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(cleanup);

test('começa com o nome atual; salvar igual, mesmo com espaços em volta, fecha sem gravar', () => {
  render(tela('Teste'));
  abrir();
  expect(campo().value).toBe('Teste');
  digitar(' Teste ');
  salvar();
  expect(janela()).toBeNull();
  expect(renomear).not.toHaveBeenCalled();
});

test('vazio ou só espaços: explica, continua aberta e não grava', () => {
  render(tela('Teste'));
  abrir();
  digitar('   ');
  salvar();
  expect(screen.getByText('Digite o nome da empresa.')).toBeTruthy();
  expect(document.activeElement).toBe(campo());
  expect(renomear).not.toHaveBeenCalled();
});

test('outra pessoa muda o nome enquanto digito: o que digitei fica, sou avisada, e salvar vale o que está no campo', () => {
  const { rerender } = render(tela('Teste'));
  abrir();
  digitar('Sorvetes da Ana');
  expect(outra()).toBeNull();
  rerender(tela('Sorvetes do Otto'));
  expect(campo().value).toBe('Sorvetes da Ana');
  expect(outra()?.textContent).toContain('Sorvetes do Otto');
  salvar();
  expect(renomear).toHaveBeenCalledExactlyOnceWith('Sorvetes da Ana');
});

test('sem ter digitado nada, o campo acompanha o nome novo, e salvar não traz o velho de volta', () => {
  const { rerender } = render(tela('Teste'));
  abrir();
  rerender(tela('Sorvetes do Otto'));
  expect(campo().value).toBe('Sorvetes do Otto');
  expect(outra()).toBeNull();
  salvar();
  expect(renomear).not.toHaveBeenCalled();
});

test('fechar descarta: ao abrir de novo, o campo tem o nome atual', () => {
  render(tela('Teste'));
  abrir();
  digitar('Outro');
  fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
  abrir();
  expect(campo().value).toBe('Teste');
});

test('quem não organiza não tem o botão; perder o cargo com a folha aberta a fecha e leva o foco a Pessoas', () => {
  const { rerender } = render(tela('Teste'));
  screen.getByRole('button', { name: 'Mudar nome da empresa' }).focus();
  abrir();
  rerender(tela('Teste', false));
  expect(janela()).toBeNull();
  expect(screen.queryByRole('button', { name: 'Mudar nome da empresa' })).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Pessoas' }));
  rerender(tela('Teste'));
  expect(janela()).toBeNull(); // recuperar o cargo não reabre a folha sozinha
  expect(renomear).not.toHaveBeenCalled();
});
