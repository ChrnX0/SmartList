// @vitest-environment jsdom
// Dar e mudar o nome da empresa com um Firestore de mentira: o que é gravado e o que é recusado antes de sair do aparelho.
// Com o banco de verdade, está em tests/e2e/empresa.spec.ts.
import type { User } from 'firebase/auth';
import { beforeEach, expect, test, vi } from 'vitest';

type Escuta = { alvo: string; dados: (s: unknown) => void };
const falso = vi.hoisted(() => ({ escutas: [] as unknown[], enviadas: [] as unknown[], gravadas: [] as unknown[], transacao: vi.fn(async () => {}) }));

vi.mock('./firebase', () => ({ db: {}, auth: { currentUser: { uid: 'ana', email: 'ana@teste.com' } }, app: { options: { projectId: 'p' } }, enderecoFirestore: 'http://banco' }));
vi.mock('./pendentes', async (original) => ({
  ...(await original<typeof import('./pendentes')>()),
  enviar: (op: unknown, gravar: () => Promise<void>) => { falso.enviadas.push(op); void gravar(); },
}));
vi.mock('firebase/firestore', async (original) => ({
  ...(await original<typeof import('firebase/firestore')>()),
  collection: (_: unknown, caminho: string) => caminho,
  collectionGroup: (_: unknown, nome: string) => `grupo:${nome}`,
  doc: (_: unknown, caminho?: string) => caminho ?? { id: 'nova' },
  query: (alvo: string) => alvo,
  where: () => null,
  getCountFromServer: async () => ({ data: () => ({ count: 1 }) }),
  runTransaction: falso.transacao,
  updateDoc: async (caminho: string, dados: unknown) => { falso.gravadas.push({ caminho, dados }); },
  onSnapshot: (alvo: string, _: unknown, dados: Escuta['dados']) => { falso.escutas.push({ alvo, dados }); return () => {}; },
}));
const { abrirEmpresa, criarEmpresa, empresaAberta, mudarMeuNome, renomearEmpresa, vigiarEmpresa } = await import('./empresa');

const chegam = (alvo: string, dados: unknown) => (falso.escutas as Escuta[]).findLast((e) => e.alvo === alvo)!.dados(dados);
const cadastro = { id: 'ana', ref: { parent: { parent: { id: 'e1' } } }, data: () => ({ uid: 'ana', nome: 'Ana', email: 'ana@teste.com', organizador: true }) };
const lista = { docs: [cadastro], size: 1, empty: false, metadata: { fromCache: false }, docChanges: () => [] };

beforeEach(() => {
  falso.enviadas.length = falso.gravadas.length = 0;
  vigiarEmpresa({ uid: 'ana', email: null } as User);
  chegam('grupo:membros', lista);
  chegam('empresas/e1', { id: 'e1', exists: () => true, data: () => ({ nome: 'Teste' }), metadata: { fromCache: false } });
  chegam('empresas/e1/membros', lista);
});

test('mudar o nome grava só o nome, sem espaços em volta, e deixa um registro que sabe dizer o que foi recusado', () => {
  renomearEmpresa('  Sorvetes da Ana ');
  expect(falso.gravadas).toEqual([{ caminho: 'empresas/e1', dados: { nome: 'Sorvetes da Ana' } }]);
  expect(falso.enviadas).toEqual([{ caminho: 'empresas/e1', descricao: 'Mudança do nome da empresa para Sorvetes da Ana', esperado: { nome: 'Sorvetes da Ana' } }]);
});

test('mudar o meu nome grava só o nome, no meu cadastro desta empresa', () => {
  mudarMeuNome('  Ana da Loja ');
  const caminho = 'empresas/e1/membros/ana';
  expect(falso.gravadas).toEqual([{ caminho, dados: { nome: 'Ana da Loja' } }]);
  expect(falso.enviadas).toEqual([{ caminho, descricao: 'Mudança do seu nome para Ana da Loja', esperado: { nome: 'Ana da Loja' } }]);
});

test.each([['grupo:membros', 'empresas/e1/membros'], ['empresas/e1/membros', 'grupo:membros']])('o meu nome novo chega a quem mostra as pessoas, qualquer que seja a escuta que o traga antes (%s)', (primeira, segunda) => {
  const antes = empresaAberta()!.membros;
  const novo = { ...lista, docs: [{ ...cadastro, data: () => ({ ...cadastro.data(), nome: 'Ana da Loja' }) }] };
  chegam(primeira, novo);
  const meio = empresaAberta()!.membros;
  const nomeNoMeio = meio.get('ana')!.nome;
  chegam(segunda, novo);
  const { eu, membros } = empresaAberta()!;
  expect([eu.nome, membros.get('ana')!.nome]).toEqual(['Ana da Loja', 'Ana da Loja']);
  // As telas só refazem os textos quando o mapa é outro: mudar por dentro o que já saiu daqui deixaria o nome velho.
  expect(antes.get('ana')!.nome).toBe('Ana');
  if (nomeNoMeio === 'Ana') expect(membros).not.toBe(meio);
});

test('com duas empresas, muda a que está aberta, e não a primeira', () => {
  const outro = { ...cadastro, ref: { parent: { parent: { id: 'e2' } } } };
  chegam('grupo:membros', { ...lista, docs: [cadastro, outro], size: 2 });
  abrirEmpresa('e2');
  chegam('empresas/e2', { id: 'e2', exists: () => true, data: () => ({ nome: 'Loja' }), metadata: { fromCache: false } });
  chegam('empresas/e2/membros', { ...lista, docs: [outro], size: 1 });
  renomearEmpresa('Loja nova');
  expect(falso.gravadas).toEqual([{ caminho: 'empresas/e2', dados: { nome: 'Loja nova' } }]);
  expect(falso.enviadas).toMatchObject([{ caminho: 'empresas/e2' }]);
});

test.each(['', '   ', '\u200B', 'a'.repeat(81)])('nome que não serve não sai do aparelho, ao mudar nem ao criar ("%s")', async (nome) => {
  expect(() => renomearEmpresa(nome)).toThrow(RangeError);
  expect(() => mudarMeuNome(nome)).toThrow(RangeError);
  await expect(criarEmpresa(nome)).rejects.toThrow(RangeError);
  expect([falso.enviadas, falso.gravadas]).toEqual([[], []]);
  expect(falso.transacao).not.toHaveBeenCalled();
});
