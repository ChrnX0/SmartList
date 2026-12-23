// @vitest-environment jsdom
// Listas e espaços com um Firestore de mentira: o que o app pede ao banco, o que grava e o que deixa na tela.
// As mesmas gravações contra as regras de verdade estão em tests/regras/estrutura.test.ts.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { lista, membro } from '../dominio/exemplos';
import type { Campo, Lista } from '../dominio/tipos';
import type { EmpresaAtual } from './empresa';

type Escuta = { alvo: string; filtros: string[]; dados: (s: unknown) => void; falhou: (e: unknown) => void };
type Gravacao = { caminho: string; dados: Record<string, unknown> };
const falso = vi.hoisted(() => ({
  escutas: [] as unknown[], gravadas: [] as unknown[], enviadas: [] as Record<string, unknown>[],
  atual: null as unknown, avisar: new Set<() => void>(), suspeitar: vi.fn(async () => {}), ids: 0,
}));
const escutas = falso.escutas as Escuta[];
const gravadas = falso.gravadas as Gravacao[];

vi.mock('./firebase', () => ({ db: {} }));
vi.mock('./empresa', () => ({
  empresaAberta: () => falso.atual,
  observarEmpresa: (f: () => void) => { falso.avisar.add(f); return () => falso.avisar.delete(f); },
  useEmpresa: () => falso.atual,
  conferirCadastro: falso.suspeitar,
}));
vi.mock('./pendentes', () => ({
  enviar: (op: Record<string, unknown>, gravar: () => Promise<void>) => { falso.enviadas.push(op); void gravar(); },
}));
vi.mock('firebase/firestore', async (original) => {
  const gravar = async (alvo: { path: string }, dados: unknown) => { falso.gravadas.push({ caminho: alvo.path, dados }); };
  return {
    ...(await original<typeof import('firebase/firestore')>()),
    collection: (_: unknown, path: string) => ({ path }),
    doc: (onde: { path?: string }, path?: string) => (path ? { path } : { path: `${onde.path}/n${++falso.ids}`, id: `n${falso.ids}` }),
    query: (c: { path: string }, ...filtros: string[]) => ({ path: c.path, filtros }),
    where: (...f: string[]) => f.join(' '),
    limit: (n: number) => `limite ${n}`,
    arrayRemove: (...tira: unknown[]) => ({ tira }),
    arrayUnion: (...poe: unknown[]) => ({ poe }),
    serverTimestamp: () => 'agora',
    setDoc: gravar,
    updateDoc: gravar,
    writeBatch: () => ({ update: gravar, set: gravar, commit: async () => {} }),
    onSnapshot: (alvo: { path: string; filtros?: string[] }, _: unknown, dados: Escuta['dados'], falhou: Escuta['falhou']) => {
      const parar = () => { if (falso.escutas.includes(escuta)) falso.escutas.splice(falso.escutas.indexOf(escuta), 1); };
      const escuta = { alvo: alvo.path, filtros: alvo.filtros ?? [], dados, falhou: (e: unknown) => { parar(); falhou(e); } };
      falso.escutas.push(escuta);
      return parar;
    },
  };
});
const { arquivarEspaco, arquivarLista, criarEspaco, criarLista, salvarEstrutura, useEspacos, useListas, useSituacaoListas, vigiarListas } = await import('./listas');
const { renderHook, act } = await import('@testing-library/react');

const empresa = (organizador: boolean, id = 'e1', uid = 'ana'): EmpresaAtual => {
  const eu = membro({ id: uid, uid, organizador });
  return { empresa: { id, nome: 'Sorvetes Teste', criadoPor: uid, criadoEm: null }, eu, membros: new Map([[uid, eu]]) };
};
function abrir(e: EmpresaAtual | null) {
  falso.atual = e;
  falso.avisar.forEach((f) => f());
}
const documento = ({ id, ...dados }: { id: string }) => ({ id, data: () => dados });
const resposta = (docs: { id: string }[], fromCache = false) => ({ docs: docs.map(documento), metadata: { fromCache } });
const escuta = (parte: string) => escutas.findLast((x) => x.alvo.endsWith(`/${parte}`))!;
const recusa = Object.assign(new Error('recusado'), { code: 'permission-denied' });
const texto = (id: string, mais: Partial<Campo> = {}): Campo => ({ id, nome: id, tipo: 'texto', ...mais });

let parar: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  falso.gravadas.length = falso.enviadas.length = falso.ids = 0;
  falso.suspeitar.mockClear();
  falso.atual = empresa(true);
  parar = vigiarListas();
});
afterEach(() => { parar(); vi.useRealTimers(); vi.restoreAllMocks(); });

const naTela = () => renderHook(() => ({ listas: useListas(), espacos: useEspacos(), ...useSituacaoListas() })).result;

// ---------- Ler ----------

test('organizador busca todas as listas; os demais, só as que têm o próprio uid em `leitores`', () => {
  expect(escuta('listas')).toMatchObject({ alvo: 'empresas/e1/listas', filtros: [] });
  act(() => abrir(empresa(false)));
  expect(escuta('listas')).toMatchObject({ alvo: 'empresas/e1/listas', filtros: ['leitores array-contains ana'] });
  expect(escutas).toHaveLength(2); // a busca antiga foi desligada
});

test('trocar de empresa, de conta ou deixar de organizar tira da tela, na hora, o que havia', () => {
  const tela = naTela();
  const encher = () => act(() => { escuta('listas').dados(resposta([lista()])); escuta('espacos').dados(resposta([{ id: 's1' }])); });
  for (const outra of [empresa(true, 'e2'), empresa(true, 'e2', 'bia'), empresa(false, 'e2', 'bia'), null]) {
    encher();
    expect(tela.current).toMatchObject({ listas: [{ id: 'l1' }], espacos: [{ id: 's1' }], confirmado: true });
    act(() => abrir(outra));
    expect(tela.current).toMatchObject({ listas: [], espacos: [], confirmado: false });
  }
  expect(escutas).toHaveLength(0);
});

test('recusa tira as listas da tela, confere se a pessoa saiu e tenta de novo cada vez mais tarde', () => {
  const tela = naTela();
  act(() => { escuta('listas').dados(resposta([lista()])); });
  act(() => { escuta('listas').falhou(recusa); });
  expect(tela.current).toMatchObject({ listas: [], falhou: true, confirmado: false });
  expect(falso.suspeitar).toHaveBeenCalledWith('e1');
  act(() => { vi.advanceTimersByTime(9_000); });
  expect(escuta('listas')).toBeUndefined();
  act(() => { vi.advanceTimersByTime(1_000); });
  act(() => { escuta('listas').falhou(recusa); vi.advanceTimersByTime(19_000); });
  expect(escuta('listas')).toBeUndefined();
  act(() => { vi.advanceTimersByTime(1_000); escuta('listas').dados(resposta([lista()])); });
  expect(tela.current).toMatchObject({ listas: [{ id: 'l1' }], falhou: false });
});

test('escuta muda: sem resposta do servidor, pergunta de novo por outro caminho', () => {
  const tela = naTela();
  act(() => { escuta('listas').dados(resposta([], true)); escuta('espacos').dados(resposta([])); });
  expect(tela.current.confirmado).toBe(false);
  act(() => { vi.advanceTimersByTime(10_000); });
  expect(escuta('listas').filtros).toEqual([expect.stringMatching(/^limite \d+$/)]);
  expect(escuta('espacos').filtros).toEqual([]); // este respondeu
  act(() => { escuta('listas').dados(resposta([lista()])); });
  expect(tela.current).toMatchObject({ confirmado: true, listas: [{ id: 'l1' }] });
});

// ---------- Gravar ----------

test('criarLista copia o modelo, dá acesso a quem cria e nunca altera o modelo', () => {
  const id = criarLista('s1', '  Pedido Loja A ', 'pedidoLoja');
  expect(gravadas).toEqual([{ caminho: `empresas/e1/listas/${id}`, dados: expect.objectContaining({
    nome: 'Pedido Loja A', espacoId: 's1', temQuantidade: true, papeis: { ana: 'editor' }, leitores: ['ana'], papeisEspaco: {}, leitoresRef: [],
    referencias: [], estruturaPor: 'ana', criadoPor: 'ana', criadoEm: 'agora', arquivada: false, concluidaEm: null, duplicadaDe: null,
  }) }]);
  (gravadas[0]!.dados.campos as Campo[])[0]!.nome = 'Outro';
  criarLista('s1', 'Outra', 'pedidoLoja');
  expect((gravadas[1]!.dados.campos as Campo[])[0]!.nome).toBe('Produto');
  expect(falso.enviadas[0]).toMatchObject({ caminho: `empresas/e1/listas/${id}`, descricao: 'Criação da lista Pedido Loja A', esperado: { criadoPor: 'ana' } });
});

test('nome vazio não grava lista nem espaço', () => {
  expect(() => criarLista('s1', '  ', 'vazia')).toThrow(RangeError);
  expect(() => criarEspaco(' ')).toThrow(RangeError);
  expect(gravadas).toEqual([]);
});

test('espaço novo vai para o fim da fila', () => {
  act(() => { escuta('espacos').dados(resposta([{ id: 's1', ordem: 4 }, { id: 's2', ordem: 2 }] as never)); });
  const id = criarEspaco(' Compras ');
  expect(gravadas).toEqual([{ caminho: `empresas/e1/espacos/${id}`, dados: { nome: 'Compras', ordem: 5, papeis: {}, criadores: [], arquivado: false } }]);
});

test('salvarEstrutura tira `referencias` dos campos de referência não removidos e assina', () => {
  const l = lista({ campos: [texto('a')] });
  const puxa: Campo = { id: 'b', nome: 'Produto', tipo: 'referencia', listaRef: 'l7' };
  salvarEstrutura(l, { ...l, campos: [texto('a'), puxa, { ...puxa, id: 'c', listaRef: 'l8', removido: true }] });
  expect(gravadas.at(-1)!.dados).toMatchObject({ referencias: ['l7'], estruturaPor: 'ana' });
  expect(falso.enviadas).toHaveLength(1);
  expect(falso.enviadas[0]).toMatchObject({ descricao: 'Campos da lista Pedido', esperado: { campos: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] } });
});

test('salvarEstrutura recusa segundo campo de quantidade e troca de tipo, sem gravar', () => {
  const q: Campo = { id: 'q', nome: 'Quantidade', tipo: 'quantidade' };
  const l = lista({ campos: [texto('a'), q] });
  expect(() => salvarEstrutura(l, { ...l, campos: [...l.campos, { ...q, id: 'q2' }] })).toThrow('A lista já tem um campo de quantidade');
  expect(() => salvarEstrutura(l, { ...l, campos: [{ ...texto('a'), tipo: 'data' }, q] })).toThrow('O tipo de um campo não pode mudar');
  expect(gravadas).toEqual([]);
});

test('só acrescentar um campo não regrava os outros; sem mudança, não grava', () => {
  const l = lista({ campos: [texto('a')] });
  salvarEstrutura(l, l);
  expect(falso.enviadas).toEqual([]);
  salvarEstrutura(l, { ...l, campos: [texto('a'), texto('b')] });
  expect(gravadas.map((g) => g.dados.campos)).toEqual([{ poe: [texto('b')] }]);
});

test('grava em cima do que há agora: o campo que chegou enquanto eu editava fica', () => {
  const base: Lista = lista({ campos: [texto('a')] });
  act(() => { escuta('listas').dados(resposta([{ ...base, campos: [texto('a'), texto('dela')] } as Lista])); });
  salvarEstrutura(base, { ...base, campos: [texto('a', { nome: 'Novo' })] });
  expect(gravadas.map((g) => g.dados.campos)).toEqual([{ tira: [texto('a'), texto('dela')] }, { poe: [texto('a', { nome: 'Novo' }), texto('dela')] }]);
});

test('arquivar e desarquivar', () => {
  arquivarLista(lista(), true);
  arquivarEspaco({ id: 's1', nome: 'Fábrica', ordem: 1, papeis: {}, criadores: [], arquivado: true }, false);
  expect(gravadas).toEqual([{ caminho: 'empresas/e1/listas/l1', dados: { arquivada: true } }, { caminho: 'empresas/e1/espacos/s1', dados: { arquivado: false } }]);
  expect(falso.enviadas).toMatchObject([
    { descricao: 'Arquivar a lista Pedido', esperado: { arquivada: true } }, { descricao: 'Desarquivar o espaço Fábrica', esperado: { arquivado: false } },
  ]);
});
