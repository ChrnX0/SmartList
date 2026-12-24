// @vitest-environment jsdom
// Mudar o nome da empresa enquanto outra pessoa também muda. O caminho com o banco está em tests/e2e/empresa.spec.ts.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { EmpresaAtual } from '../../dados/empresa';
import { membro } from '../../dominio/exemplos';

const { renomear, meuNome, remover, convidar, organizar } = vi.hoisted(() => ({ renomear: vi.fn(), meuNome: vi.fn(), remover: vi.fn(), convidar: vi.fn(), organizar: vi.fn() }));
vi.mock('../../dados/empresa', () => ({
  renomearEmpresa: renomear, mudarMeuNome: meuNome, removerMembro: remover, convidar, mudarOrganizador: organizar, membroComEmail: () => undefined,
}));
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
const outra = () => screen.queryByText(/O nome mudou para/);

beforeEach(() => {
  for (const f of [renomear, meuNome, remover, convidar, organizar]) f.mockReset();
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

test('o nome muda enquanto digito: o que digitei fica, sou avisada, e salvar vale o que está no campo', () => {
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

test('qualquer pessoa muda o próprio nome, e a folha diz que ele vale só nesta empresa', () => {
  render(tela('Teste', false));
  fireEvent.click(screen.getByRole('button', { name: 'Mudar meu nome' }));
  const meu = screen.getByRole<HTMLInputElement>('textbox', { name: 'Seu nome' });
  expect(meu.value).toBe('Ana');
  expect(screen.getByText(/nesta empresa/)).toBeTruthy();
  fireEvent.change(meu, { target: { value: ' ' } });
  salvar();
  expect(screen.getByText('Digite o nome que a equipe vê.')).toBeTruthy();
  fireEvent.change(meu, { target: { value: 'Ana da Loja' } });
  salvar();
  expect(janela()).toBeNull();
  expect(meuNome).toHaveBeenCalledExactlyOnceWith('Ana da Loja');
  expect(renomear).not.toHaveBeenCalled();
});

test('perder o cargo com a folha do meu nome aberta não a fecha: ela não depende dele', () => {
  const { rerender } = render(tela('Teste'));
  fireEvent.click(screen.getByRole('button', { name: 'Mudar meu nome' }));
  rerender(tela('Teste', false));
  expect(janela()).toBeTruthy();
});

// ---------- Segundo toque: a pergunta troca de lugar com o botão tocado, sem mudar de folha ----------

// Cada teste toca em pontos próprios: a proteção de meio segundo do anterior ainda pode estar valendo.
const tocar = (nome: string, y = 700) => fireEvent.click(screen.getByRole('button', { name: nome }), { detail: 1, clientX: 100, clientY: y });
function comBia() {
  const eu = membro({ organizador: true });
  const bia = membro({ uid: 'bia', nome: 'Bia', email: 'bia@teste.com', organizador: false });
  render(<Pessoas atual={{ empresa: { id: 'e1', nome: 'Teste' }, eu, membros: new Map([[eu.uid, eu], ['bia', bia]]) } as unknown as EmpresaAtual} convidados={[]} incompleta={false} />);
}

test('o segundo toque em "Remover da empresa" não confirma, e em "Cancelar" não muda o cargo; longe dali, vale', () => {
  comBia();
  tocar('Alterar Bia', 100);
  tocar('Remover da empresa');
  tocar('Remover');
  expect(remover).not.toHaveBeenCalled();
  tocar('Cancelar', 600);
  tocar('Tornar organizador', 600);
  expect(organizar).not.toHaveBeenCalled();
  tocar('Remover da empresa', 300);
  tocar('Remover', 500);
  expect(remover).toHaveBeenCalledExactlyOnceWith('bia');
});

test('o segundo toque em "Convidar" não confirma o convite de organizador; corrigir o e-mail e tocar de novo vale na hora', () => {
  comBia();
  const email = () => fireEvent.change(screen.getByRole('textbox', { name: 'E-mail Google da pessoa' }), { target: { value: 'caio@teste.com' } });
  email();
  fireEvent.click(screen.getByRole('checkbox'), { detail: 1, clientX: 100, clientY: 1400 });
  tocar('Convidar', 1200);
  tocar('Convidar como organizador', 1200);
  expect(convidar).not.toHaveBeenCalled();
  tocar('Fechar', 1000);
  tocar('Convidar', 1000);
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(screen.getByRole('checkbox'), { detail: 1, clientX: 100, clientY: 1600 });
  const caixa = screen.getByRole('textbox', { name: 'E-mail Google da pessoa' });
  const lidos = () => caixa.getAttribute('aria-describedby')!.split(' ').map((id) => document.getElementById(id)!.textContent).join(' ').trim();
  expect(lidos()).toBe('Use o endereço exato da conta Google da pessoa, com os mesmos pontos.');
  fireEvent.change(caixa, { target: { value: 'caio' } });
  tocar('Convidar', 1800);
  email();
  tocar('Convidar', 1800);
  expect(convidar).toHaveBeenCalledOnce();
});

test('toque duplo num convite comum: sai um só, e o recado e o link continuam na tela', async () => {
  comBia();
  fireEvent.change(screen.getByRole('textbox', { name: 'E-mail Google da pessoa' }), { target: { value: 'caio@teste.com' } });
  tocar('Convidar', 2000);
  tocar('Convidar', 2000);
  expect(convidar).toHaveBeenCalledOnce();
  expect(screen.queryByText(/Digite um e-mail completo/)).toBeNull();
  expect(screen.getByText(/O SmartList não manda e-mail/)).toBeTruthy();

  // Digitar outro e-mail prepara a proteção para o próximo convite.
  await new Promise((r) => setTimeout(r)); // o clique termina antes de alguém conseguir digitar
  fireEvent.change(screen.getByRole('textbox', { name: 'E-mail Google da pessoa' }), { target: { value: 'davi@teste.com' } });
  tocar('Convidar', 2600);
  tocar('Convidar', 2600);
  expect(convidar).toHaveBeenCalledTimes(2);
  expect(screen.queryByText(/Digite um e-mail completo/)).toBeNull();
});

test('perder o cargo com a pergunta de convidar organizador aberta a fecha; recuperar não a reabre', () => {
  const { rerender } = render(tela('Teste'));
  fireEvent.change(screen.getByRole('textbox', { name: 'E-mail Google da pessoa' }), { target: { value: 'caio@teste.com' } });
  fireEvent.click(screen.getByRole('checkbox'), { detail: 1, clientX: 100, clientY: 2200 });
  tocar('Convidar', 2400);
  expect(janela()).not.toBeNull();
  rerender(tela('Teste', false));
  rerender(tela('Teste'));
  expect(janela()).toBeNull();
  expect(convidar).not.toHaveBeenCalled();
});
