// Só o que é difícil de provocar no emulador. O resto de itens.ts está em tests/regras e tests/e2e.
import { afterEach, expect, test, vi } from 'vitest';

const falso = vi.hoisted(() => ({ daCopia: vi.fn<(caminho: string) => Promise<unknown>>() }));
vi.mock('./firebase', () => ({ db: {}, auth: { currentUser: null } }));
vi.mock('./pendentes', () => ({ enviar: () => {} }));
vi.mock('firebase/firestore', async (original) => ({
  ...(await original<typeof import('firebase/firestore')>()), collection: (_: unknown, caminho: string) => caminho, getDocsFromCache: falso.daCopia,
}));
const { itensDoAparelho } = await import('./itens');
const ref = { empresaId: 'e1', listaId: 'p1' };

afterEach(() => { vi.restoreAllMocks(); });

test('os itens guardados no aparelho vêm por id', async () => {
  falso.daCopia.mockResolvedValueOnce({ docs: [{ id: 'm', data: () => ({ valores: { nome: 'Morango' } }) }] });
  expect(await itensDoAparelho(ref)).toEqual(new Map([['m', { id: 'm', valores: { nome: 'Morango' } }]]));
  expect(falso.daCopia).toHaveBeenLastCalledWith('empresas/e1/listas/p1/itens');
});

test('se a leitura no aparelho falha, faltam só os nomes: devolve vazio em vez de erro', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  falso.daCopia.mockRejectedValueOnce(new Error('sem espaço'));
  expect(await itensDoAparelho(ref)).toEqual(new Map());
});
