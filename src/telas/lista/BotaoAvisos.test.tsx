// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { EstadoAvisos } from '../../dados/avisos';
import { lista, membro } from '../../dominio/exemplos';
import type { Membro } from '../../dominio/tipos';

const falso = vi.hoisted(() => ({ estado: 'desligado' as EstadoAvisos, ligar: vi.fn(), definir: vi.fn(), online: true }));
vi.mock('../../dados/avisos', () => ({ useEstadoAvisos: () => falso.estado, ligarAvisos: falso.ligar, definirAviso: falso.definir }));
Object.defineProperty(navigator, 'onLine', { get: () => falso.online });
const { BotaoAvisos } = await import('./BotaoAvisos');

const pedido = lista({ papeis: { ana: 'editor' } });
const mostrar = (estado: EstadoAvisos, eu: Partial<Membro> = {}, l = pedido) => {
  falso.estado = estado;
  return render(<BotaoAvisos lista={l} eu={membro(eu)} />);
};
beforeEach(() => { falso.ligar.mockReset().mockResolvedValue('ligado'); falso.definir.mockReset(); falso.online = true; });
afterEach(cleanup);
const botao = (nome: string) => screen.getByRole('button', { name: nome });

test.each(['desconfigurado', 'vendo'] as const)('%s: não aparece nada', (estado) => {
  expect(mostrar(estado).container.textContent).toBe('');
});
test('lista arquivada não avisa: nada aparece', () => {
  expect(mostrar('desligado', {}, { ...pedido, arquivada: true }).container.textContent).toBe('');
});

test('desligado: explica que vale para as outras listas, e o toque liga sem mexer na preferência que já é "sim"', async () => {
  mostrar('desligado');
  expect(screen.getByText(/também das suas outras listas/)).toBeTruthy();
  botao('Receber avisos').click();
  await waitFor(() => expect(falso.ligar).toHaveBeenCalledOnce());
  expect(falso.definir).not.toHaveBeenCalled();
});

test('organizadora sem papel, ou quem tinha desligado esta lista: ligar liga a lista também', async () => {
  mostrar('desligado', { uid: 'olga', organizador: true });
  botao('Receber avisos').click();
  await waitFor(() => expect(falso.definir).toHaveBeenLastCalledWith(pedido, true));
  cleanup();
  mostrar('desligado', { avisos: { l1: false } });
  botao('Receber avisos').click();
  await waitFor(() => expect(falso.definir).toHaveBeenCalledTimes(2));
});

test('se a pessoa não deixar, a preferência não muda', async () => {
  falso.ligar.mockResolvedValue('negado');
  mostrar('desligado', { avisos: { l1: false } });
  botao('Receber avisos').click();
  await waitFor(() => expect(falso.ligar).toHaveBeenCalled());
  expect(falso.definir).not.toHaveBeenCalled();
});

test('ligado: para só esta lista, e volta a ligar', () => {
  const { rerender } = mostrar('ligado');
  botao('Parar avisos desta lista').click();
  expect(falso.definir).toHaveBeenLastCalledWith(pedido, false);
  rerender(<BotaoAvisos lista={pedido} eu={membro({ avisos: { l1: false } })} />);
  expect(screen.getByRole('status').textContent).toBe('Os avisos desta lista estão desligados.');
  botao('Receber avisos').click();
  expect(falso.definir).toHaveBeenLastCalledWith(pedido, true);
  expect(falso.ligar).not.toHaveBeenCalled();
});

test('negado: ensina a liberar no Android', () => {
  mostrar('negado');
  expect(screen.getByRole('status').textContent).toMatch(/bloqueadas.*Informações do app.*Notificações/);
  expect(botao('Já liberei')).toBeTruthy();
});
test('sem suporte: explica, sem botão', () => {
  mostrar('sem-suporte');
  expect(screen.getByRole('status').textContent).toContain('não recebe avisos');
  expect(screen.queryByRole('button')).toBeNull();
});
test('pedindo: o botão espera', () => {
  mostrar('pedindo');
  expect(botao('Receber avisos').getAttribute('aria-disabled')).toBe('true');
  botao('Receber avisos').click();
  expect(falso.ligar).not.toHaveBeenCalled();
});
test('falhou: diz e deixa tentar', () => {
  mostrar('falhou');
  expect(screen.getByRole('status').textContent).toContain('Tente de novo');
  botao('Receber avisos').click();
  expect(falso.ligar).toHaveBeenCalled();
});
test('sem internet: ligar espera; desligar a lista funciona', () => {
  falso.online = false;
  mostrar('desligado');
  expect(screen.getByRole('status').textContent).toContain('Sem internet');
  botao('Receber avisos').click();
  expect(falso.ligar).not.toHaveBeenCalled();
  cleanup();
  mostrar('ligado');
  botao('Parar avisos desta lista').click();
  expect(falso.definir).toHaveBeenCalledWith(pedido, false);
});
