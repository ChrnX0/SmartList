// @vitest-environment jsdom
// As escutas com um Firestore de mentira: aqui importa quando o app repete e o que ele conclui de cada falha.
// O caminho com o banco de verdade está em tests/e2e/empresa.spec.ts.
import type { User } from 'firebase/auth';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

type Escuta = { alvo: string; dados: (s: unknown) => void; falhou: (e: unknown) => void };
const falso = vi.hoisted(() => ({ escutas: [] as unknown[], ler: vi.fn<(caminho: string) => Promise<unknown>>() }));
const escutas = falso.escutas as Escuta[];

vi.mock('./firebase', () => ({ db: {}, auth: { currentUser: null }, app: { options: { projectId: 'p' } }, enderecoFirestore: 'http://banco' }));
vi.mock('firebase/firestore', async (original) => ({
  ...(await original<typeof import('firebase/firestore')>()),
  collection: (_: unknown, caminho: string) => caminho,
  collectionGroup: (_: unknown, nome: string) => `grupo:${nome}`,
  doc: (_: unknown, caminho: string) => caminho,
  query: (alvo: string) => alvo,
  where: () => null,
  getDocFromServer: falso.ler,
  onSnapshot: (alvo: string, _: unknown, dados: Escuta['dados'], falhou: Escuta['falhou']) => {
    const parar = () => { if (falso.escutas.includes(escuta)) falso.escutas.splice(falso.escutas.indexOf(escuta), 1); };
    const escuta = { alvo, dados, falhou: (e: unknown) => { parar(); falhou(e); } }; // recusada, a escuta acaba, como na de verdade
    falso.escutas.push(escuta);
    return parar;
  },
}));
const { useEmpresa, useSituacao, vigiarEmpresa } = await import('./empresa');
const { renderHook, act } = await import('@testing-library/react');

const cadastro = { id: 'ana', ref: { parent: { parent: { id: 'e1' } } }, exists: () => true, data: () => ({ uid: 'ana', nome: 'Ana', email: 'ana@teste.com', organizador: false }) };
const lista = (docs: unknown[]) => ({ docs, size: docs.length, empty: docs.length === 0, metadata: { fromCache: false }, docChanges: () => docs });
const escuta = (alvo: string) => escutas.findLast((x) => x.alvo === alvo);
const recusa = Object.assign(new Error('recusado'), { code: 'permission-denied' });

let parar: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  localStorage.clear();
  parar = vigiarEmpresa({ uid: 'ana', email: 'ana@teste.com' } as User);
});
afterEach(() => { parar(); vi.useRealTimers(); vi.restoreAllMocks(); });

test('cada nova tentativa espera mais, até 5 minutos, e um sucesso volta ao começo', () => {
  const segundos = () => {
    escuta('grupo:membros')!.falhou(recusa);
    let quantos = 0;
    while (!escuta('grupo:membros')) { vi.advanceTimersByTime(1000); quantos++; }
    return quantos;
  };
  expect([1, 2, 3, 4, 5, 6, 7].map(segundos)).toEqual([10, 20, 40, 80, 160, 300, 300]);
  escuta('grupo:membros')!.dados(lista([]));
  expect(segundos()).toBe(10);
});

test('recusa na empresa só tira a pessoa se o servidor confirmar; falta de internet não tira ninguém', async () => {
  const { result } = renderHook(() => ({ ...useSituacao(), minha: useEmpresa() }));
  const recusar = () => act(async () => { escuta('empresas/e1/membros')!.falhou(recusa); await vi.advanceTimersByTimeAsync(0); });
  await act(async () => {
    escuta('grupo:convites')!.dados(lista([]));
    escuta('grupo:membros')!.dados(lista([cadastro]));
    escuta('empresas/e1')!.dados({ id: 'e1', exists: () => true, data: () => ({ nome: 'Sorvetes Teste' }), metadata: { fromCache: false } });
    escuta('empresas/e1/membros')!.dados(lista([cadastro]));
  });
  expect(result.current.minha?.empresa.nome).toBe('Sorvetes Teste');

  falso.ler.mockRejectedValue(Object.assign(new Error('sem internet'), { code: 'unavailable' }));
  await recusar();
  expect(falso.ler).toHaveBeenCalledWith('empresas/e1/membros/ana');
  expect(result.current.minha?.empresa.nome).toBe('Sorvetes Teste');

  falso.ler.mockRejectedValue(recusa);
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); }); // religa
  await recusar();
  expect(result.current).toMatchObject({ estado: 'sem-empresa', minha: null, empresas: [] });

  // A escuta muda continua contando a empresa: não vale, até o servidor confirmar o cadastro.
  await act(async () => escuta('grupo:membros')!.dados(lista([cadastro])));
  expect(result.current.estado).toBe('sem-empresa');
  falso.ler.mockResolvedValue(cadastro);
  await act(async () => { await vi.advanceTimersByTimeAsync(5 * 60_000); });
  expect(result.current.empresas).toHaveLength(1);
});

const semInternet = Object.assign(new Error('sem internet'), { code: 'unavailable' });
/** Abre o app sem internet, num aparelho que tinha anotado a saída da empresa e1. */
async function abrirForaDaE1() {
  parar();
  localStorage.setItem('smartlist:fora:ana', '["e1"]');
  falso.ler.mockReset().mockRejectedValue(semInternet);
  await act(async () => { parar = vigiarEmpresa({ uid: 'ana', email: 'ana@teste.com' } as User); });
  const { result } = renderHook(() => useSituacao());
  await act(async () => { escuta('grupo:convites')!.dados(lista([])); });
  return result;
}

test('voltou por outro aparelho: a empresa aparece logo que a internet volta', async () => {
  const result = await abrirForaDaE1();
  expect(result.current.empresas).toEqual([]);
  falso.ler.mockResolvedValue(cadastro);
  await act(async () => { escuta('grupo:membros')!.dados(lista([cadastro])); });
  expect(result.current.empresas).toHaveLength(1);
  expect(localStorage.getItem('smartlist:fora:ana')).toBe('[]');
});

test('pergunta que não chegou ao servidor é repetida, mesmo com a cópia do aparelho vazia', async () => {
  const result = await abrirForaDaE1();
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); }); // segunda pergunta, ainda sem internet
  falso.ler.mockResolvedValue(cadastro);
  await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
  expect(result.current.empresas).toHaveLength(1);
});

test('ao voltar para o app, convite escondido que foi refeito igual aparece, mesmo com a escuta muda', async () => {
  parar();
  localStorage.setItem('smartlist:escondidos:ana', '{"e1":"2026-12-22T10:00:00.1Z","e2":"2026-12-22T10:00:00.2Z"}');
  const criados = (e1: string) => ['e1', 'e2'].map((e) => ({ document: { name: `projects/p/databases/(default)/documents/empresas/${e}/convites/ana@teste.com`, createTime: e === 'e1' ? e1 : '2026-12-22T10:00:00.2Z' } }));
  const buscar = vi.fn<typeof fetch>().mockImplementation(async () => Response.json(criados('2026-12-22T10:00:00.1Z')));
  vi.stubGlobal('fetch', buscar);
  await act(async () => { parar = vigiarEmpresa({ uid: 'ana', email: 'ana@teste.com', getIdToken: async () => 'token' } as unknown as User); });
  const { result } = renderHook(() => useSituacao());
  const convite = (e: string) => ({ id: 'ana@teste.com', ref: { parent: { parent: { id: e } } }, data: () => ({ email: 'ana@teste.com' }) });
  await act(async () => {
    escuta('grupo:membros')!.dados(lista([]));
    escuta('grupo:convites')!.dados(lista([convite('e1'), convite('e2')]));
  });
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  expect(buscar).toHaveBeenCalled();
  expect(result.current).toMatchObject({ convites: [], escondidos: 2 });

  buscar.mockImplementation(async () => Response.json(criados('2026-12-22T11:00:00Z')));
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); await vi.advanceTimersByTimeAsync(0); });
  expect(result.current.convites).toMatchObject([{ empresaId: 'e1' }]);
  expect(result.current.escondidos).toBe(1);
  expect(localStorage.getItem('smartlist:escondidos:ana')).toBe('{"e2":"2026-12-22T10:00:00.2Z"}');
  vi.unstubAllGlobals();
});
