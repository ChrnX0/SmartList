// @vitest-environment jsdom
// "Sair e perder" pode aparecer debaixo do dedo que tocou em "Sair". O caminho com o banco está em tests/e2e/pendentes.spec.ts.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const { sair, mesmoAssim } = vi.hoisted(() => ({ sair: vi.fn(), mesmoAssim: vi.fn() }));
vi.mock('../dados/sessao', () => ({ sair, sairMesmoAssim: mesmoAssim, filaEnviada: () => new Promise(() => {}) }));
vi.mock('./AvisoRecusa', () => ({ TextoRecusas: () => null }));
const { BotaoSair } = await import('./BotaoSair');

const tocar = (nome: string, detail = 1) => fireEvent.click(screen.getByRole('button', { name: nome }), { detail, clientX: 100, clientY: 700 });
let responder: (resultado: string) => void;

beforeEach(() => {
  vi.useFakeTimers();
  mesmoAssim.mockReset().mockResolvedValue('saiu');
  sair.mockReset().mockImplementation(() => new Promise((r) => { responder = r; }));
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  render(<BotaoSair pendentes={2} recusas={[]} avisos={[]} conferindo={false} />);
});
afterEach(() => { cleanup(); vi.advanceTimersByTime(600); vi.useRealTimers(); });

// A pergunta pode demorar: a proteção conta de quando ela aparece, e não do toque.
test.each([0, 1900])('a pergunta abre %i ms depois do toque: o segundo toque não sai e perde; passado meio segundo, vale', async (demora) => {
  tocar('Sair');
  vi.advanceTimersByTime(demora);
  await act(async () => responder('ha-pendentes'));
  tocar('Sair e perder');
  expect(mesmoAssim).not.toHaveBeenCalled();
  vi.advanceTimersByTime(600);
  await act(async () => { tocar('Sair e perder'); });
  expect(mesmoAssim).toHaveBeenCalledOnce();
});

test('o aviso de que fechou chega com a janela já aberta de novo: o texto continua nela', async () => {
  tocar('Sair');
  await act(async () => responder('ha-pendentes'));
  const janela = screen.getByRole('dialog') as HTMLDialogElement;
  fireEvent(janela, new Event('close')); // atrasado: é da vez anterior
  expect(screen.getByRole('button', { name: 'Continuar aqui' })).toBeTruthy();
  janela.close();
  fireEvent(janela, new Event('close'));
  expect(screen.queryByText('Continuar aqui')).toBeNull();
});

test('pelo teclado não há segundo toque: vale na hora', async () => {
  tocar('Sair', 0);
  await act(async () => responder('ha-pendentes'));
  await act(async () => { tocar('Sair e perder', 0); });
  expect(mesmoAssim).toHaveBeenCalledOnce();
});
