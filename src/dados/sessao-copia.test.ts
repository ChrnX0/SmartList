// @vitest-environment jsdom
// Entrar e sair enquanto o IndexedDB dos registros ainda não respondeu: nada de dizer que não há nada, nem de esperar para sempre.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { criarBancoFalso } from './bancoFalso';

const falso = vi.hoisted(() => ({
  auth: { currentUser: { uid: 'ana' } as { uid: string } | null, authStateReady: async () => {} },
  aoMudarConta: async (_: unknown) => {}, saindo: null as string | null, passos: [] as string[],
}));
vi.mock('./firebase', () => ({ auth: falso.auth, db: {} }));
vi.mock('firebase/auth', () => ({
  GoogleAuthProvider: class {}, signOut: async () => { falso.passos.push('signOut'); },
  onAuthStateChanged: (_: unknown, f: typeof falso.aoMudarConta) => { falso.aoMudarConta = f; void f(falso.auth.currentUser); return () => {}; },
}));
vi.mock('firebase/firestore', () => ({ terminate: async () => {}, waitForPendingWrites: async () => {} }));
vi.mock('./aparelho', () => ({ desligarAparelho: async () => {} }));
vi.mock('./espera', () => ({ desligarEspera: () => {} }));
vi.mock('./limpeza', async () => ({
  apagarChavesAntigas: () => {}, avisarOutrasAbas: () => {}, CHAVE_RECOMECAR: 'x', limparCopia: async () => true,
  comPrazo: (await vi.importActual<typeof import('./controle')>('./controle')).comPrazo, umaPorVez: (f: () => unknown) => f(), saindoNestaAba: (f: () => unknown) => f(), seNinguemSai: async () => {},
  lerControle: async () => ({ dono: 'ana', saindo: falso.saindo }),
  gravarControle: async (m: { saindo?: string | null }) => { if (m.saindo === null) falso.passos.push('saída concluída'); return true; },
}));

const op = { id: 'a', uid: 'ana', em: 1, caminho: 'l/h1', descricao: 'Baixa de 2 em Morango', historicoNovo: true };
let banco: ReturnType<typeof criarBancoFalso>;
beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  vi.stubGlobal('location', { ...window.location, replace: () => falso.passos.push('recarregou') });
  localStorage.clear();
  banco = criarBancoFalso();
  vi.stubGlobal('indexedDB', banco.indexedDB);
  Object.assign(falso, { saindo: null, passos: [] });
  falso.auth.currentUser = { uid: 'ana' };
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const passar = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

test('Sair logo na abertura: espera a cópia, e a recusa que só estava nela aparece', async () => {
  banco.dados.set('a', { ...op, recusada: true } as never);
  const soltar = banco.travar();
  const { sair } = await import('./sessao');
  const resultado = sair();
  await passar(500);
  soltar();
  await passar(100);
  expect(await resultado).toBe('ha-recusas');
});

test('a cópia não responde: Sair não conclui que não há nada, e pergunta no mesmo prazo de sempre', async () => {
  banco.travar();
  const { sair } = await import('./sessao');
  const fim = vi.fn();
  void sair().then(fim);
  await passar(1990);
  expect(fim).not.toHaveBeenCalled();
  await passar(20);
  expect(fim).toHaveBeenCalledWith('talvez-pendentes');
  expect(falso.passos).toEqual([]);
});

test('ninguém aparece dentro antes de a contagem estar completa, e a cópia travada segura no máximo um segundo', async () => {
  banco.dados.set('a', op as never);
  const soltar = banco.travar();
  const { useSessao } = await import('./sessao');
  const { usePendentes } = await import('./pendentes');
  const vistos: string[] = [];
  const { result } = renderHook(() => { const s = useSessao(); const n = usePendentes(); vistos.push(`${s.estado} ${n}`); return s; });
  await passar(300);
  expect(result.current.estado).toBe('carregando');
  soltar();
  await passar(10);
  expect(result.current.estado).toBe('dentro');
  expect(vistos.filter((v) => v.startsWith('dentro') && v !== 'dentro 1')).toEqual([]);

  cleanup();
  vi.resetModules();
  banco.travar();
  const outra = await import('./sessao');
  const travada = renderHook(() => outra.useSessao());
  await passar(1010);
  expect(travada.result.current.estado).toBe('dentro');
});

test('"Sair e perder" e a saída terminada na abertura: apagam a cópia antes de concluir e não prendem se ela travar', async () => {
  const { sairMesmoAssim } = await import('./sessao');
  const { enviar } = await import('./pendentes');
  enviar({ caminho: op.caminho, descricao: op.descricao, historicoNovo: true }, () => new Promise(() => {}));
  const soltar = banco.travar();
  const saida = sairMesmoAssim();
  await passar(500);
  expect(falso.passos).toEqual(['signOut']);
  soltar();
  await passar(10);
  await saida;
  expect(falso.passos).toEqual(['signOut', 'saída concluída', 'recarregou']);
  expect([...banco.dados.values()].filter((l) => !('apagada' in l))).toEqual([]);

  vi.resetModules();
  Object.assign(falso, { saindo: 'ana', passos: [] });
  banco.travar();
  const { useSessao } = await import('./sessao');
  renderHook(() => useSessao());
  await passar(500);
  expect(falso.passos).toEqual(['signOut']); // ainda espera a cópia ser apagada
  await passar(600);
  expect(falso.passos).toEqual(['signOut', 'saída concluída']);
});
