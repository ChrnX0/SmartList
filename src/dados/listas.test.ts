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
    arrayRemove: (...tira: unknown[]) => ({ tira }),
    arrayUnion: (...poe: unknown[]) => ({ poe }),
    serverTimestamp: () => 'agora',
    setDoc: gravar,
    updateDoc: gravar,
    writeBatch: () => ({ update: gravar, set: gravar, commit: async () => {} }),
    onSnapshot: (alvo: { path: string; filtros?: string[] }, ...resto: unknown[]) => {
      const [dados, falhou] = resto.filter((r) => typeof r === 'function') as [Escuta['dados'], Escuta['falhou']];
      const parar = () => { if (falso.escutas.includes(escuta)) falso.escutas.splice(falso.escutas.indexOf(escuta), 1); };
      const escuta = { alvo: alvo.path, filtros: alvo.filtros ?? [], dados, falhou: (e: unknown) => { parar(); falhou(e); } };
      falso.escutas.push(escuta);
      return parar;
    },
  };
});
const { arquivarEspaco, arquivarLista, criarEspaco, criarLista, mudarDeEspaco, renomearEspaco, renomearLista, repetidosNoBanco, salvarEstrutura, useEspacos, useListas, useListasRef, useSituacaoListas, vigiarListas } = await import('./listas');
const { renderHook, act, cleanup } = await import('@testing-library/react');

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
afterEach(() => { cleanup(); parar(); vi.useRealTimers(); vi.restoreAllMocks(); });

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

test('escuta muda: sem resposta do servidor, desliga e pergunta de novo', () => {
  const tela = naTela();
  act(() => { escuta('listas').dados(resposta([], true)); escuta('espacos').dados(resposta([])); });
  expect(tela.current.confirmado).toBe(false);
  const [muda, respondeu] = [escuta('listas'), escuta('espacos')];
  act(() => { vi.advanceTimersByTime(10_000); });
  expect(escuta('listas')).not.toBe(muda);
  expect(escuta('espacos')).toBe(respondeu);
  expect(escutas).toHaveLength(2);
  act(() => { escuta('listas').dados(resposta([lista()])); });
  expect(tela.current).toMatchObject({ confirmado: true, listas: [{ id: 'l1' }] });
});

test('depois de uma recusa, a cópia do aparelho não volta para a tela; a resposta do servidor, sim', () => {
  const tela = naTela();
  act(() => { escuta('listas').dados(resposta([lista()])); escuta('listas').falhou(recusa); vi.advanceTimersByTime(10_000); });
  act(() => { escuta('listas').dados(resposta([lista()], true)); });
  expect(tela.current).toMatchObject({ listas: [], falhou: true });
  act(() => { escuta('listas').dados(resposta([lista()])); });
  expect(tela.current).toMatchObject({ listas: [{ id: 'l1' }], falhou: false });
});

/** Como o navegador diz: aba escondida ou sem internet. `voltar` avisa o app, como o navegador faria. */
const parados = [
  ['com a aba escondida', () => vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden'), () => document.dispatchEvent(new Event('visibilitychange'))],
  ['sem internet', () => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false), () => window.dispatchEvent(new Event('online'))],
] as const;

test.each(parados)('%s, não pergunta de novo; ao voltar, pergunta na hora', (_nome, sumir, avisar) => {
  naTela();
  act(() => { escuta('listas').falhou(recusa); });
  const volta = sumir();
  act(() => { vi.advanceTimersByTime(60 * 60_000); });
  expect(escuta('listas')).toBeUndefined();
  volta.mockRestore();
  act(() => { avisar(); });
  expect(escuta('listas')).toBeDefined();
});

test('quem já respondeu não é perguntado de novo ao voltar', () => {
  act(() => { escuta('listas').dados(resposta([])); escuta('espacos').dados(resposta([])); });
  const antes = [...escutas];
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(escutas).toEqual(antes);
});

// ---------- Listas de onde esta puxa dados ----------

const PUXA: Campo = { id: 'r', nome: 'Produto', tipo: 'referencia', listaRef: 'l2', ordem: 0 };
const daLista = (existe = true, fromCache = false) => ({ exists: () => existe, id: 'l2', data: () => ({ ...lista(), nome: 'Produtos' }), metadata: { fromCache } });
const comRef = (referencias = ['l2']) => renderHook((l: Lista) => useListasRef(l), { initialProps: lista({ campos: [PUXA], referencias }) });
const mostra = ({ listas, negadas }: { listas: Map<string, Lista>; negadas: Set<string> }) => ({ listas: [...listas.keys()], negadas: [...negadas] });

test('lista puxada recusada: a cópia do aparelho não aparece mais, e a pergunta fica cada vez mais rara, até 5 minutos', () => {
  const { result } = comRef();
  act(() => { escuta('l2').dados(daLista(true, true)); });
  expect(mostra(result.current)).toEqual({ listas: ['l2'], negadas: [] });
  for (const espera of [10, 20, 40, 80, 160, 300, 300]) {
    // O banco entrega primeiro a cópia, e só depois a recusa do servidor.
    if (espera > 10) act(() => { escuta('l2').dados(daLista(true, true)); });
    if (espera > 10) expect(mostra(result.current)).toEqual({ listas: [], negadas: ['l2'] });
    act(() => { escuta('l2').falhou(recusa); });
    act(() => { vi.advanceTimersByTime(espera * 1000 - 1); });
    expect(escuta('l2')).toBeUndefined();
    act(() => { vi.advanceTimersByTime(1); });
    expect(escuta('l2')).toBeDefined();
  }
  act(() => { escuta('l2').dados(daLista()); });
  expect(mostra(result.current)).toEqual({ listas: ['l2'], negadas: [] });
  act(() => { escuta('l2').falhou(recusa); vi.advanceTimersByTime(10_000); });
  expect(escuta('l2')).toBeDefined(); // o servidor respondeu no meio: a espera recomeça curta
});

test.each(parados)('lista puxada recusada, %s: não pergunta; ao voltar, pergunta na hora', (_nome, sumir, avisar) => {
  comRef();
  act(() => { escuta('l2').falhou(recusa); });
  const volta = sumir();
  act(() => { vi.advanceTimersByTime(60 * 60_000); });
  expect(escuta('l2')).toBeUndefined();
  volta.mockRestore();
  act(() => { avisar(); });
  expect(escuta('l2')).toBeDefined();
});

test('lista puxada: abrir a tela de novo também não mostra a cópia recusada, nem a de uma ligação suspensa', () => {
  const primeira = comRef();
  act(() => { escuta('l2').falhou(recusa); });
  primeira.unmount();
  const segunda = comRef();
  act(() => { escuta('l2').dados(daLista(true, true)); });
  expect(mostra(segunda.result.current).listas).toEqual([]);
  act(() => { escuta('l2').dados(daLista()); });
  segunda.unmount();
  const suspensa = comRef([]);
  act(() => { escuta('l2').dados(daLista(true, true)); });
  expect(mostra(suspensa.result.current).listas).toEqual([]);
  expect(escutas.filter((x) => x.alvo.endsWith('/l2'))).toHaveLength(1);
});

test('lista puxada: quando o servidor devolve a ligação, pergunta na hora', () => {
  const { rerender } = comRef([]);
  act(() => { escuta('l2').falhou(recusa); });
  expect(escuta('l2')).toBeUndefined();
  rerender(lista({ campos: [PUXA], referencias: ['l2'] }));
  expect(escuta('l2')).toBeDefined();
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

const em = (ordem: number, c: Campo): Campo => ({ ...c, ordem });
const doBanco = (l: Lista) => act(() => { escuta('listas').dados(resposta([l])); });

test('criarLista dá ordem a todos os campos, também na lista vazia', () => {
  criarLista('s1', 'Pedido', 'pedidoLoja');
  criarLista('s1', 'Outra', 'vazia');
  expect(gravadas.map((g) => (g.dados.campos as Campo[]).map((c) => c.ordem))).toEqual([[0, 1, 2, 3], [0]]);
});

test('salvarEstrutura mexe em `referencias` só pelos campos de referência que mudaram, e assina', () => {
  const puxa: Campo = { id: 'b', nome: 'Produto', tipo: 'referencia', listaRef: 'l7', ordem: 1 };
  const l = lista({ campos: [em(0, texto('a')), { ...puxa, id: 'd', listaRef: 'l9', ordem: 5 }], referencias: ['l9'] });
  salvarEstrutura(l, { ...l, campos: [...l.campos, puxa, { ...puxa, id: 'c', listaRef: 'l8', removido: true }] });
  expect(gravadas.at(-1)!.dados).toMatchObject({ referencias: { poe: ['l7'] }, estruturaPor: 'ana' });
  expect(falso.enviadas).toMatchObject([{ descricao: 'Campos da lista Pedido', porId: { campos: [{ id: 'b' }, { id: 'c' }] } }]);
  gravadas.length = 0;
  salvarEstrutura(l, { ...l, campos: [l.campos[0]!, { ...l.campos[1]!, removido: true }] });
  expect(gravadas[0]!.dados).toMatchObject({ referencias: { tira: ['l9'] }, estruturaPor: 'ana' });
  gravadas.length = 0;
  salvarEstrutura(l, { ...l, campos: [em(0, texto('a', { nome: 'Novo' })), l.campos[1]!] });
  for (const g of gravadas) expect(g.dados).not.toHaveProperty('referencias');
});

test('salvarEstrutura recusa segundo campo de quantidade e troca de tipo, sem gravar', () => {
  const q: Campo = { id: 'q', nome: 'Quantidade', tipo: 'quantidade' };
  const l = lista({ campos: [texto('a'), q] });
  expect(() => salvarEstrutura(l, { ...l, campos: [...l.campos, { ...q, id: 'q2' }] })).toThrow('A lista já tem um campo de quantidade');
  expect(() => salvarEstrutura(l, { ...l, campos: [{ ...texto('a'), tipo: 'data' }, q] })).toThrow('O tipo de um campo não pode mudar');
  expect(gravadas).toEqual([]);
});

test('só acrescentar um campo não regrava os outros; sem mudança, não grava', () => {
  const l = lista({ campos: [em(0, texto('a'))], temQuantidade: false });
  salvarEstrutura(l, l);
  expect(falso.enviadas).toEqual([]);
  salvarEstrutura(l, { ...l, campos: [...l.campos, em(1, texto('b'))] });
  expect(gravadas.map((g) => g.dados.campos)).toEqual([{ poe: [em(1, texto('b'))] }]);
});

test('grava em cima do que há agora, e só o campo que eu mudei', () => {
  const base = lista({ campos: [em(0, texto('a')), em(1, texto('b'))] });
  doBanco({ ...base, campos: [...base.campos, em(2, texto('dela'))] });
  const novo = em(0, texto('a', { nome: 'Novo' }));
  salvarEstrutura(base, { ...base, campos: [novo, base.campos[1]!] });
  // A versão nova também sai antes de entrar: se já estava lá, volta por último, e a última é a que vale.
  expect(gravadas.map((g) => g.dados.campos)).toEqual([{ tira: [base.campos[0], novo] }, { poe: [novo] }]);
});

test('campo sem ordem no banco: a gravação leva só o que eu mudei', () => {
  const l = lista({ campos: [texto('a'), texto('b')] });
  salvarEstrutura(l, { ...l, campos: [texto('a'), texto('b', { nome: 'Novo' })] });
  expect(gravadas.at(-1)!.dados.campos).toEqual({ poe: [em(1, texto('b', { nome: 'Novo' }))] });
  expect(falso.enviadas).toMatchObject([{ porId: { campos: [{ id: 'b' }] } }]);
});

test('tirar a quantidade grava `temQuantidade`; o que vale na tela vem dos campos, mesmo se o banco disser outra coisa', () => {
  const q: Campo = { id: 'q', nome: 'Quantidade', tipo: 'quantidade', ordem: 1 };
  const l = lista({ campos: [em(0, texto('a')), q], temQuantidade: true });
  salvarEstrutura(l, { ...l, campos: [l.campos[0]!, { ...q, removido: true }] });
  expect(gravadas.at(-1)!.dados).toMatchObject({ temQuantidade: false });
  const tela = naTela();
  doBanco({ ...l, temQuantidade: false });
  expect(tela.current.listas[0]!.temQuantidade).toBe(true);
});

test('a outra pessoa criou a quantidade enquanto eu criava a minha: recusa, sem gravar', () => {
  const q: Campo = { id: 'q', nome: 'Quantidade', tipo: 'quantidade', ordem: 1 };
  const l = lista({ campos: [em(0, texto('a'))] });
  doBanco({ ...l, campos: [...l.campos, q] });
  expect(() => salvarEstrutura(l, { ...l, campos: [...l.campos, { ...q, id: 'q2' }] })).toThrow('A lista já tem um campo de quantidade');
  expect(gravadas).toEqual([]);
});

test('campo gravado em duas versões conta duas vezes, como na regra do banco: o centésimo é recusado aqui, sem gravar', () => {
  const l = lista({ campos: Array.from({ length: 99 }, (_, i) => em(i, texto(`c${i}`))) });
  const comDupla = { ...l, campos: [...l.campos, em(1, texto('c1', { nome: 'Outra versão' }))] };
  doBanco(comDupla);
  expect(repetidosNoBanco('l1')).toBe(1);
  const minha = structuredClone(naTela().current.listas[0]!);
  const novo = em(99, texto('novo'));
  expect(() => salvarEstrutura(minha, { ...minha, campos: [...minha.campos, novo] })).toThrow('já chegou a 100 campos');
  expect(gravadas).toEqual([]);
  // Mudar o campo repetido junta as versões e abre a vaga.
  salvarEstrutura(minha, { ...minha, campos: [...minha.campos.map((c) => (c.id === 'c1' ? { ...c, nome: 'Uma só' } : c)), novo] });
  expect(gravadas).toHaveLength(2);
  doBanco(l);
  expect([repetidosNoBanco('l1'), repetidosNoBanco('outra')]).toEqual([0, 0]);
});

test('mudar o nome da lista e do espaço grava só o nome, e o que não serve não sai do aparelho', () => {
  const espaco = { id: 's1', nome: 'Fábrica', ordem: 1, papeis: {}, criadores: [], arquivado: false };
  renomearLista(lista(), '  Pedido · Loja A ');
  renomearEspaco(espaco, ' Loja A ');
  expect(gravadas).toEqual([{ caminho: 'empresas/e1/listas/l1', dados: { nome: 'Pedido · Loja A' } }, { caminho: 'empresas/e1/espacos/s1', dados: { nome: 'Loja A' } }]);
  expect(falso.enviadas).toEqual([
    { caminho: 'empresas/e1/listas/l1', descricao: 'Mudança do nome da lista Pedido para Pedido · Loja A', esperado: { nome: 'Pedido · Loja A' } },
    { caminho: 'empresas/e1/espacos/s1', descricao: 'Mudança do nome do espaço Fábrica para Loja A', esperado: { nome: 'Loja A' } },
  ]);
  for (const nome of ['', ' ', '\u200b', 'a'.repeat(81)]) {
    expect(() => renomearLista(lista(), nome)).toThrow(RangeError);
    expect(() => renomearEspaco(espaco, nome)).toThrow(RangeError);
  }
  expect(gravadas).toHaveLength(2);
});

test('mudar a lista de espaço grava só o espaço; para o mesmo, não grava', () => {
  const loja = { id: 's2', nome: 'Loja A', ordem: 1, papeis: { bia: 'leitor' as const }, criadores: [], arquivado: false };
  mudarDeEspaco(lista(), loja);
  mudarDeEspaco(lista({ espacoId: 's2' }), loja);
  expect(gravadas).toEqual([{ caminho: 'empresas/e1/listas/l1', dados: { espacoId: 's2' } }]);
  expect(falso.enviadas).toEqual([{ caminho: 'empresas/e1/listas/l1', descricao: 'Mudança da lista Pedido para o espaço Loja A', esperado: { espacoId: 's2' } }]);
});

test('arquivar e desarquivar', () => {
  arquivarLista(lista(), true);
  arquivarEspaco({ id: 's1', nome: 'Fábrica', ordem: 1, papeis: {}, criadores: [], arquivado: true }, false);
  expect(gravadas).toEqual([{ caminho: 'empresas/e1/listas/l1', dados: { arquivada: true } }, { caminho: 'empresas/e1/espacos/s1', dados: { arquivado: false } }]);
  expect(falso.enviadas).toMatchObject([
    { descricao: 'Arquivar a lista Pedido', esperado: { arquivada: true } }, { descricao: 'Desarquivar o espaço Fábrica', esperado: { arquivado: false } },
  ]);
});
