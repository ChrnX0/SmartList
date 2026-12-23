// @vitest-environment jsdom
// O aviso de cópia recente, com relógio e dados de mentira. O resto está em tests/e2e/compartilhar.spec.ts.
import { Timestamp } from 'firebase/firestore';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { EmpresaAtual } from '../../dados/empresa';
import { lista, membro } from '../../dominio/exemplos';
import type { Lista } from '../../dominio/tipos';

const banco = vi.hoisted(() => ({ listas: [] as unknown[], pendente: null as string | null }));
vi.mock('../../dados/listas', () => ({ useListas: () => banco.listas, useEspacos: () => [], useSituacaoListas: () => ({ confirmado: true, falhou: false }) }));
vi.mock('../../dados/useItens', () => ({ useSoNoAparelho: (caminho: string) => caminho === banco.pendente }));
vi.mock('../../dados/empresa', () => ({ useSituacao: () => ({ daCopia: false, entrando: new Map(), faltamConvites: null }) }));
vi.mock('../../dados/pendentes', () => ({ useRecusas: () => [] }));
const { Compartilhar } = await import('./Compartilhar');

const AGORA = new Date('2026-12-23T12:00:00Z').getTime();
const eu = membro({ organizador: true });
const atual = { empresa: { id: 'e1' }, eu, membros: new Map([[eu.uid, eu]]) } as unknown as EmpresaAtual;
const tela = (dados: Partial<Lista>) => { banco.listas = [lista({ duplicadaDe: 'l0', ...dados })]; return <Compartilhar id="l1" atual={atual} />; };
const criada = (haSegundos: number) => ({ criadoEm: Timestamp.fromMillis(AGORA - haSegundos * 1000) });
const aviso = () => screen.queryByText('Cópia recente: quem tem acesso à lista original ainda vai aparecer aqui. Para deixar alguém de fora, espere a pessoa aparecer e tire o acesso.');
const passar = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

beforeEach(() => {
  vi.useFakeTimers({ now: AGORA });
  banco.pendente = null;
  HTMLDialogElement.prototype.showModal = () => {};
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

test('cópia com menos de 1 minuto: avisa, e o aviso some sozinho', () => {
  render(tela(criada(20)));
  expect(aviso()).toBeTruthy();
  passar(39_999);
  expect(aviso()).toBeTruthy();
  passar(1);
  expect(aviso()).toBeNull();
});

test('sair da tela antes do fim não deixa relógio', () => {
  const { unmount } = render(tela(criada(20)));
  passar(0); // o que o React marca para si já foi
  const antes = vi.getTimerCount();
  unmount();
  passar(0);
  expect(vi.getTimerCount()).toBe(antes - 1);
});

test('criação ainda por enviar: avisa enquanto durar, e por mais 1 minuto depois de aceita', () => {
  banco.pendente = 'empresas/e1/listas/l1';
  const { rerender } = render(tela(criada(0)));
  passar(300_000);
  expect(aviso()).toBeTruthy();
  banco.pendente = null;
  rerender(tela(criada(-300)));
  passar(59_999);
  expect(aviso()).toBeTruthy();
  passar(1);
  expect(aviso()).toBeNull();
});

test('relógio do aparelho atrasado: o aviso não fica para sempre', () => {
  render(tela(criada(-3600)));
  expect(aviso()).toBeTruthy();
  passar(60_000);
  expect(aviso()).toBeNull();
});

test('cópia antiga ou lista que não é cópia: sem aviso', () => {
  const { rerender } = render(tela(criada(60)));
  expect(aviso()).toBeNull();
  rerender(tela({ ...criada(0), duplicadaDe: null }));
  expect(aviso()).toBeNull();
});
