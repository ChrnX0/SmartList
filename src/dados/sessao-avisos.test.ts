// @vitest-environment jsdom
// Toda saída ou troca de conta desliga os avisos do aparelho, e no momento certo.
import { beforeEach, expect, test, vi } from 'vitest';

const falso = vi.hoisted(() => ({
  passos: [] as string[], dono: null as string | null, saindo: null as string | null, outraSaindo: false,
  auth: { currentUser: null as { uid: string } | null, authStateReady: async () => {} }, aoMudarConta: async (_: unknown) => {},
}));
const passo = (nome: string, volta: unknown = true) => async () => { falso.passos.push(nome); return volta; };
vi.mock('./firebase', () => ({ auth: falso.auth, db: {} }));
vi.mock('firebase/auth', () => ({
  GoogleAuthProvider: class {}, signOut: passo('signOut'),
  onAuthStateChanged: (_: unknown, f: typeof falso.aoMudarConta) => { falso.aoMudarConta = f; return () => {}; },
}));
vi.mock('firebase/firestore', () => ({ terminate: passo('encerrou') }));
vi.mock('./cancelamentos', () => ({ esquecerCancelamentos: () => {} }));
vi.mock('./pendentes', () => ({ esquecerPessoa: () => {} }));
vi.mock('./espera', () => ({ desligarEspera: () => {} }));
vi.mock('./aparelho', () => ({ desligarAparelho: passo('desligou avisos') }));
vi.mock('./limpeza', () => ({
  apagarChavesAntigas: () => {}, avisarOutrasAbas: () => {}, CHAVE_RECOMECAR: 'x', limparCopia: passo('limpou'),
  comPrazo: async (p: Promise<unknown>) => (await p) !== false, umaPorVez: (f: () => unknown) => f(), saindoNestaAba: (f: () => unknown) => f(),
  seNinguemSai: async (f: () => Promise<unknown>) => { if (!falso.outraSaindo) await f(); },
  lerControle: async () => ({ dono: falso.dono, saindo: falso.saindo }),
  gravarControle: async (m: Partial<typeof falso>) => { Object.assign(falso, m); falso.passos.push(`gravou ${JSON.stringify(m)}`); return true; },
}));
vi.stubGlobal('location', { ...window.location, replace: () => falso.passos.push('recarregou') });

beforeEach(() => {
  vi.resetModules(); // a sessão guarda se está saindo
  Object.assign(falso, { passos: [], dono: null, saindo: null, outraSaindo: false });
  falso.auth.currentUser = null;
});
async function abrir() {
  const { useSessao, sairMesmoAssim } = await import('./sessao');
  const { act, renderHook } = await import('@testing-library/react');
  const { result } = renderHook(() => useSessao());
  await act(async () => {});
  const entra = (uid: string | null) => act(async () => { falso.auth.currentUser = uid ? { uid } : null; await falso.aoMudarConta(falso.auth.currentUser); });
  return { result, entra, sairMesmoAssim };
}

test('Sair: marca a saída, desliga os avisos e só então encerra a conta', async () => {
  falso.dono = 'ana';
  const { entra, sairMesmoAssim } = await abrir();
  await entra('ana');
  await sairMesmoAssim();
  expect(falso.passos.slice(0, 3)).toEqual(['gravou {"saindo":"ana"}', 'desligou avisos', 'signOut']);
  expect(falso.passos.at(-1)).toBe('recarregou');
});

test('o app fechou no meio da saída: a próxima abertura desliga antes de encerrar a conta', async () => {
  Object.assign(falso, { dono: 'ana', saindo: 'ana' });
  await abrir();
  expect(falso.passos.slice(0, 2)).toEqual(['desligou avisos', 'signOut']);
});

test('a sessão acabou sem o botão Sair: os avisos param já, sem esperar outra pessoa', async () => {
  falso.dono = 'ana';
  const { result, entra } = await abrir();
  await entra('ana');
  expect(falso.passos).toEqual([]);
  await entra(null);
  expect(result.current.estado).toBe('fora');
  expect(falso.passos).toEqual(['desligou avisos']);
});

test('outra pessoa entra numa cópia que ficou: desliga antes de ela virar a dona', async () => {
  falso.dono = 'ana';
  const { entra } = await abrir();
  await entra('bia');
  expect(falso.passos.indexOf('desligou avisos')).toBe(0);
  expect(falso.passos).toContain('gravou {"dono":"bia"}');
});

test('a mesma pessoa abre o app de novo: continua ligado', async () => {
  falso.dono = 'ana';
  const { entra } = await abrir();
  await entra('ana');
  expect(falso.passos).toEqual([]);
});

// A marca sobrou de uma saída que não terminou. Se ficasse, a próxima abertura tiraria da conta quem acabou de entrar.
test.each(['ana', 'bia', null])('entrar com a marca de uma saída antiga (cópia de %s) apaga a marca', async (dono) => {
  const { entra } = await abrir();
  Object.assign(falso, { dono, saindo: 'bia' });
  await entra('ana');
  expect(falso).toMatchObject({ dono: 'ana', saindo: null });
});

test('outra aba está saindo neste instante: a marca é dela e fica', async () => {
  const { result, entra } = await abrir();
  Object.assign(falso, { dono: 'ana', saindo: 'ana', outraSaindo: true });
  await entra('ana');
  expect(falso.saindo).toBe('ana');
  expect(result.current.estado).toBe('dentro');
});
