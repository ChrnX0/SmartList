// @vitest-environment jsdom
// A conta acabou: as buscas da lista que ficou para trás desligam na hora, antes de o Firestore ser encerrado.
import { afterEach, expect, test, vi } from 'vitest';

const falso = vi.hoisted(() => ({ aoMudarConta: (_: unknown) => {}, encerrar: vi.fn(async () => {}) }));
vi.mock('./firebase', () => ({ auth: {}, db: {} }));
vi.mock('firebase/auth', () => ({ GoogleAuthProvider: class {}, onAuthStateChanged: (_: unknown, f: typeof falso.aoMudarConta) => { falso.aoMudarConta = f; return () => {}; } }));
vi.mock('firebase/firestore', () => ({ terminate: falso.encerrar }));
vi.mock('./cancelamentos', () => ({}));
vi.mock('./pendentes', () => ({}));
vi.mock('./empresa', () => ({ observarEmpresa: () => () => {} }));
vi.mock('./limpeza', () => ({ apagarChavesAntigas: () => {}, lerControle: async () => ({ dono: 'ana', saindo: null }) }));
const { useSessao } = await import('./sessao');
const { porEmEspera } = await import('./espera');
const { act, cleanup, renderHook } = await import('@testing-library/react');
afterEach(cleanup);

test('sair ou trocar de conta desliga as buscas em espera, sem depender de outra parte do app', async () => {
  const { result } = renderHook(() => useSessao());
  await act(async () => {});
  await act(async () => falso.aoMudarConta({ uid: 'ana' }));
  expect(result.current.estado).toBe('dentro');
  const parar = vi.fn();
  porEmEspera('ana/l1', () => true, [parar]);
  expect(parar).not.toHaveBeenCalled();
  act(() => falso.aoMudarConta(null));
  expect(parar).toHaveBeenCalledOnce();
  expect(falso.encerrar).not.toHaveBeenCalled();
});
