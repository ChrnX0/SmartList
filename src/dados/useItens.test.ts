// @vitest-environment jsdom
// O que a tela da lista pede ao banco e o que ela recebe, com um Firestore de mentira. Contra o de verdade: tests/e2e/lista.spec.ts.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { historico, hora, item, lista, membro } from '../dominio/exemplos';
import type { Campo, Item, Lista } from '../dominio/tipos';

type Escuta = { alvo: string; filtros: string[]; opcoes: Record<string, unknown>; dados: (s: unknown) => void; falhou: (e: unknown) => void };
const falso = vi.hoisted(() => ({
  escutas: [] as unknown[], atual: null as unknown, listas: [] as unknown[], ref: { listas: new Map(), negadas: new Set() } as unknown,
  operacoes: [] as unknown[], avisar: new Set<() => void>(), avisarEmpresa: new Set<() => void>(), diario: [] as string[],
}));
const escutas = falso.escutas as Escuta[];
vi.mock('./firebase', () => ({ db: {} }));
vi.mock('./empresa', () => ({
  useEmpresa: () => falso.atual,
  empresaAberta: () => falso.atual,
  observarEmpresa: (f: () => void) => { falso.avisarEmpresa.add(f); return () => falso.avisarEmpresa.delete(f); },
}));
vi.mock('./listas', () => ({ useListas: () => falso.listas, useListasRef: () => falso.ref }));
vi.mock('./itens', () => ({ ler: (d: { id: string; data: () => object }) => ({ ...d.data(), id: d.id }) }));
vi.mock('./pendentes', () => ({
  observarPendentes: (f: () => void) => { falso.avisar.add(f); return () => falso.avisar.delete(f); },
  operacoesDaPessoa: () => falso.operacoes,
}));
vi.mock('firebase/firestore', async (original) => ({
  ...(await original<typeof import('firebase/firestore')>()),
  collection: (_: unknown, path: string) => ({ path }),
  query: (c: { path: string }, ...filtros: string[]) => ({ path: c.path, filtros }),
  where: (campo: string, op: string, valor: unknown) => `${campo} ${op} ${valor && typeof valor === 'object' ? 'data zero' : valor}`,
  orderBy: (...o: string[]) => o.join(' '),
  limit: (n: number) => `até ${n}`,
  onSnapshot: (alvo: { path: string; filtros: string[] }, opcoes: Record<string, unknown>, dados: Escuta['dados'], falhou: Escuta['falhou']) => {
    const parar = () => {
      if (!escutas.includes(escuta)) return;
      escutas.splice(escutas.indexOf(escuta), 1);
      falso.diario.push(`desliga ${escuta.alvo}`);
    };
    const escuta: Escuta = { alvo: alvo.path, filtros: alvo.filtros, opcoes, dados, falhou: (e) => { parar(); falhou(e); } };
    escutas.push(escuta);
    falso.diario.push(`liga ${escuta.alvo}`);
    return parar;
  },
}));
const { useHistorico, useItens } = await import('./useItens');
const { desligarEspera } = await import('./espera');
const { renderHook, act, cleanup } = await import('@testing-library/react');

const L = 'empresas/e1/listas';
const recusa = Object.assign(new Error('recusado'), { code: 'permission-denied' });
const entrar = (uid: string, organizador = false) => { falso.atual = { empresa: { id: 'e1' }, eu: membro({ id: uid, uid, organizador }) }; };
const ref = (listaId = 'l1', empresaId = 'e1') => ({ empresaId, listaId });
/** A busca ligada nesta lista que tem este filtro. */
const busca = (filtro: string, onde = 'l1') => escutas.find((e) => e.alvo.startsWith(`${L}/${onde}/`) && (filtro ? e.filtros.some((f) => f.startsWith(filtro)) : e.filtros.length === 0))!;
const ABERTOS = 'concluidoEm == null';
const CONCLUIDOS = 'concluidoEm >';
const EXCLUIDOS = 'excluidoEm >';
/** Objetos novos a cada resposta, como faz o banco. */
const copiar = (d: object) => Object.fromEntries(Object.entries(d).map(([c, v]) => [c, v?.constructor === Object ? { ...v } : v]));
const resposta = (docs: { id: string }[], fromCache = false) => ({ docs: docs.map(({ id, ...d }) => ({ id, data: () => copiar(d) })), metadata: { fromCache } });
const passar = (ms = 1) => act(() => { vi.advanceTimersByTime(ms); });
const responder = (e: Escuta, docs: { id: string }[], fromCache = false) => { act(() => { e.dados(resposta(docs, fromCache)); vi.advanceTimersByTime(1); }); };
const ids = (itens: Item[]) => itens.map((i) => i.id);
const feito = (id: string, mais: Partial<Item> = {}) => item({ id, pedida: 1000, baixada: 1000, concluidoEm: hora('2026-12-22T12:00:00Z'), ...mais });
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  entrar('ana');
  falso.listas = [lista()];
  falso.ref = { listas: new Map(), negadas: new Set() };
  falso.operacoes = [];
  falso.diario = [];
});
// A última lista ainda fica ligada por um minuto; depois disso não sobra escuta, relógio nem observador.
afterEach(() => {
  cleanup();
  passar(60_000);
  expect(escutas).toEqual([]);
  expect(vi.getTimerCount()).toBe(0);
  expect(falso.avisarEmpresa.size).toBe(0);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('busca os abertos e os 50 últimos concluídos; os excluídos, só quando a seção abre', () => {
  const { result, rerender } = renderHook((p: { verExcluidos: boolean }) => useItens(ref(), p), { initialProps: { verExcluidos: false } });
  expect(escutas.map((e) => [e.alvo, e.filtros])).toEqual([
    [`${L}/l1/itens`, ['excluidoEm == null', 'concluidoEm == null']],
    [`${L}/l1/itens`, ['excluidoEm == null', 'concluidoEm > data zero', 'concluidoEm desc', 'até 51']],
  ]);
  expect(result.current).toMatchObject({ situacao: 'carregando', situacaoExcluidos: 'carregando', abertos: [], excluidos: [] });
  rerender({ verExcluidos: true });
  expect(busca(EXCLUIDOS)).toMatchObject({ alvo: `${L}/l1/itens`, filtros: ['excluidoEm > data zero', 'excluidoEm desc'] });
  expect(escutas).toHaveLength(3); // as outras duas continuam as mesmas
  responder(busca(EXCLUIDOS), [item({ id: 'x' })]);
  expect(result.current).toMatchObject({ situacaoExcluidos: 'pronta', excluidos: [{ id: 'x' }] });
  rerender({ verExcluidos: false });
  expect(busca(EXCLUIDOS)).toBeUndefined();
});

test('quem separa abertos de concluídos é a conta, não a data que o servidor grava depois', () => {
  const { result } = renderHook(() => useItens(ref()));
  responder(busca(ABERTOS), [item({ id: 'a' }), item({ id: 'b', baixada: 1000, ultimo: { ...item().ultimo, em: hora('2026-12-22T13:00:00Z') } })]);
  // O 'c' foi restaurado, mas o servidor ainda não tirou a data.
  responder(busca(CONCLUIDOS), [feito('d'), feito('c', { baixada: 0 }), feito('e', { concluidoEm: hora('2026-12-22T14:00:00Z') })]);
  expect(ids(result.current.abertos).sort()).toEqual(['a', 'c']);
  expect(ids(result.current.concluidos)).toEqual(['e', 'b', 'd']);
  expect(result.current.situacao).toBe('pronta');
});

test('item que passa de uma busca para a outra nunca some no meio do caminho', () => {
  const vistos: number[] = [];
  const { result } = renderHook(() => { const r = useItens(ref()); vistos.push(r.abertos.length + r.concluidos.length); return r; });
  act(() => { busca(ABERTOS).dados(resposta([item({ id: 'a', baixada: 1000 })])); busca(CONCLUIDOS).dados(resposta([])); vi.advanceTimersByTime(1); });
  vistos.length = 0;
  act(() => { busca(ABERTOS).dados(resposta([])); });
  act(() => { busca(CONCLUIDOS).dados(resposta([feito('a')])); vi.advanceTimersByTime(1); });
  expect(new Set(vistos)).toEqual(new Set([1]));
  expect(ids(result.current.concluidos)).toEqual(['a']);
});

test('mais de 50 concluídos: avisa que há mais, e buscar mais não apaga os que já estão na tela', () => {
  const { result } = renderHook(() => useItens(ref()));
  const muitos = Array.from({ length: 51 }, (_, i) => feito(`f${i}`));
  responder(busca(ABERTOS), []);
  responder(busca(CONCLUIDOS), muitos.slice(0, 50));
  expect(result.current).toMatchObject({ haMais: false, concluidos: { length: 50 } });
  responder(busca(CONCLUIDOS), muitos);
  expect(result.current).toMatchObject({ haMais: true, concluidos: { length: 50 } });
  act(() => result.current.buscarMais());
  expect(busca(CONCLUIDOS).filtros).toContain('até 101');
  expect(result.current.concluidos.length).toBeGreaterThanOrEqual(50);
  responder(busca(CONCLUIDOS), muitos);
  expect(result.current).toMatchObject({ haMais: false, concluidos: { length: 51 } });
});

test('trocar de lista, de conta, de papel ou de empresa tira os itens da tela na hora', () => {
  const { result, rerender } = renderHook((r: ReturnType<typeof ref>) => useItens(r), { initialProps: ref() });
  const encher = () => responder(busca(ABERTOS), [item({ id: 'a' })]);
  encher();
  expect(ids(result.current.abertos)).toEqual(['a']);
  rerender(ref('l2'));
  expect(result.current).toMatchObject({ abertos: [], situacao: 'carregando' });
  rerender(ref());
  expect(result.current.abertos).toEqual([]);
  for (const trocar of [() => entrar('bia'), () => entrar('bia', true)]) {
    encher();
    trocar();
    rerender(ref());
    expect(result.current.abertos).toEqual([]);
  }
  encher();
  rerender(ref('l1', 'e2')); // a empresa do endereço não é a aberta: nem pergunta
  expect(result.current.abertos).toEqual([]);
  expect(escutas).toEqual([]);
});

test('acesso perdido: tira tudo da tela, e abrir de novo não mostra a cópia do aparelho', () => {
  const primeira = renderHook(() => useItens(ref('l5')));
  const l5 = (f: string) => busca(f, 'l5');
  responder(l5(ABERTOS), [item({ id: 'a' })]);
  act(() => { l5(ABERTOS).falhou(recusa); vi.advanceTimersByTime(1); });
  expect(primeira.result.current).toMatchObject({ abertos: [], situacao: 'negada' });
  primeira.unmount();
  const segunda = renderHook(() => useItens(ref('l5')));
  responder(l5(ABERTOS), [item({ id: 'a' })], true);
  expect(segunda.result.current.abertos).toEqual([]);
  responder(l5(ABERTOS), [item({ id: 'a' })]);
  expect(ids(segunda.result.current.abertos)).toEqual(['a']);
});

test('falha que não é recusa: os itens ficam, a tela sabe, e a busca é refeita', () => {
  const { result } = renderHook(() => useItens(ref()));
  responder(busca(CONCLUIDOS), []);
  responder(busca(ABERTOS), [item({ id: 'a' })]);
  act(() => { busca(ABERTOS).falhou(new Error('caiu')); vi.advanceTimersByTime(1); });
  expect(result.current).toMatchObject({ situacao: 'falhou', abertos: [{ id: 'a' }] });
  passar(10_000);
  responder(busca(ABERTOS), []);
  expect(result.current).toMatchObject({ situacao: 'pronta', abertos: [] });
});

test('cópia do aparelho aparece logo, mas não conta como resposta do servidor', () => {
  const { result } = renderHook(() => useItens(ref()));
  responder(busca(CONCLUIDOS), [], true);
  responder(busca(ABERTOS), [item({ id: 'a' })], true);
  expect(result.current).toMatchObject({ situacao: 'copia', abertos: [{ id: 'a' }] });
});

test('lista criada agora: usa só o aparelho até a criação chegar, porque o servidor recusaria', () => {
  falso.operacoes = [{ caminho: `${L}/l1`, descricao: 'Criação da lista Pedido' }];
  const { result } = renderHook(() => useItens(ref()));
  expect(escutas.map((e) => e.opcoes.source)).toEqual(['cache', 'cache']);
  responder(busca(ABERTOS), [item({ id: 'a' })], true);
  responder(busca(CONCLUIDOS), [], true);
  expect(result.current).toMatchObject({ situacao: 'pronta', abertos: [{ id: 'a' }] });
  falso.operacoes = [];
  act(() => { falso.avisar.forEach((f) => f()); });
  expect(escutas.map((e) => e.opcoes.source)).toEqual([undefined, undefined]);
  expect(ids(result.current.abertos)).toEqual(['a']); // não pisca na troca
});

test('o que não mudou continua sendo o mesmo objeto', () => {
  const { result } = renderHook(() => useItens(ref()));
  responder(busca(ABERTOS), [item({ id: 'a' }), item({ id: 'b' })]);
  const [a, b] = result.current.abertos;
  responder(busca(ABERTOS), [item({ id: 'a' }), item({ id: 'b', pedida: 2000 })]);
  expect(result.current.abertos[0]).toBe(a);
  expect(result.current.abertos[1]).not.toBe(b);
});

// ---------- Listas puxadas ----------

const PUXA: Campo = { id: 'r', nome: 'Produto', tipo: 'referencia', listaRef: 'l2', ordem: 0 };
const puxando = (mais: Partial<Lista> = {}) => {
  falso.listas = [lista({ campos: [PUXA], referencias: ['l2'], ...mais })];
  falso.ref = { listas: new Map([['l2', lista({ id: 'l2', nome: 'Produtos' })]]), negadas: new Set() };
};
const l2 = () => busca('', 'l2');

test('lista puxada: busca todos os itens dela, também os excluídos, que ainda dão nome a pedidos antigos', () => {
  puxando();
  const { result } = renderHook(() => useItens(ref()));
  responder(busca(ABERTOS), [item({ id: 'a' })]);
  responder(busca(CONCLUIDOS), []);
  expect(result.current).toMatchObject({ esperandoNomes: true, situacao: 'pronta', faltando: new Set(['l2']) });
  responder(l2(), [item({ id: 'p1' }), item({ id: 'p2', excluidoEm: hora('2026-12-22T12:00:00Z') })]);
  expect([...result.current.refs.get('l2')!.keys()]).toEqual(['p1', 'p2']);
  expect(result.current).toMatchObject({ esperandoNomes: false, situacao: 'pronta', faltando: new Set(), semAcesso: new Set() });
});

test('se os nomes demoram, os itens aparecem sem eles', () => {
  puxando();
  const { result } = renderHook(() => useItens(ref()));
  responder(busca(ABERTOS), [item({ id: 'a' })]);
  responder(busca(CONCLUIDOS), []);
  passar(2000);
  expect(result.current).toMatchObject({ esperandoNomes: false, faltando: new Set(['l2']), abertos: [{ id: 'a' }] });
});

test('a espera pelos nomes conta a partir da chegada dos itens, não da abertura da tela', () => {
  puxando();
  const { result } = renderHook(() => useItens(ref()));
  passar(3000);
  responder(busca(ABERTOS), [item({ id: 'a' })]);
  expect(result.current.esperandoNomes).toBe(true);
  passar(2000);
  expect(result.current.esperandoNomes).toBe(false);
});

test('sem internet, a espera pelos nomes é curta', () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  puxando();
  const { result } = renderHook(() => useItens(ref()));
  responder(busca(ABERTOS), [item({ id: 'a' })], true);
  expect(result.current.esperandoNomes).toBe(true);
  passar(500);
  expect(result.current.esperandoNomes).toBe(false);
});

test('lista puxada suspensa ou negada não prende a tela', () => {
  puxando({ referencias: [] });
  const { result, rerender } = renderHook(() => useItens(ref()));
  responder(busca(ABERTOS), [item({ id: 'a' })]);
  expect(result.current).toMatchObject({ esperandoNomes: false, semAcesso: new Set(['l2']) });
  entrar('bia');
  puxando();
  rerender();
  responder(busca(ABERTOS), [item({ id: 'a' })]);
  expect(result.current.esperandoNomes).toBe(true);
  act(() => { l2().falhou(recusa); vi.advanceTimersByTime(1); });
  expect(result.current).toMatchObject({ esperandoNomes: false, semAcesso: new Set(['l2']) });
});

test('depois que os itens apareceram, outra lista por chegar não os esconde', () => {
  falso.listas = [lista()];
  const { result, rerender } = renderHook(() => useItens(ref()));
  responder(busca(ABERTOS), [item({ id: 'a' })]);
  expect(result.current.esperandoNomes).toBe(false);
  puxando();
  rerender();
  expect(result.current).toMatchObject({ esperandoNomes: false, faltando: new Set(['l2']) });
});

test('sem acesso ou suspensa: não pede os itens da outra lista, e diz qual é', () => {
  puxando({ referencias: [] });
  const { result, rerender } = renderHook(() => useItens(ref()));
  expect(l2()).toBeUndefined();
  expect(result.current).toMatchObject({ semAcesso: new Set(['l2']), refs: new Map() });
  puxando();
  rerender();
  responder(l2(), [item({ id: 'p1' })]);
  expect(result.current.refs.get('l2')!.size).toBe(1);
  falso.ref = { listas: new Map(), negadas: new Set(['l2']) };
  rerender();
  expect(l2()).toBeUndefined();
  expect(result.current).toMatchObject({ semAcesso: new Set(['l2']), refs: new Map() });
});

test('recusa só dos itens da outra lista: os nomes somem, e os itens desta ficam', () => {
  puxando();
  const { result } = renderHook(() => useItens(ref()));
  responder(busca(ABERTOS), [item({ id: 'a' })]);
  responder(busca(CONCLUIDOS), []);
  responder(l2(), [item({ id: 'p1' })]);
  act(() => { l2().falhou(recusa); vi.advanceTimersByTime(1); });
  expect(result.current).toMatchObject({ situacao: 'pronta', semAcesso: new Set(['l2']), abertos: [{ id: 'a' }] });
  expect(result.current.refs.get('l2')!.size).toBe(0);
});

// ---------- A última lista continua ligada por um minuto ----------

const onde = () => escutas.map((e) => e.alvo.split('/')[3]);
/** Abre a lista, recebe um item e sai. */
const abrirESair = (listaId = 'l1') => {
  const tela = renderHook(() => useItens(ref(listaId)));
  responder(busca(ABERTOS, listaId), [item({ id: 'a' })]);
  responder(busca(CONCLUIDOS, listaId), []);
  tela.unmount();
};
const mudarEmpresa = (atual: () => void) => act(() => { atual(); falso.avisarEmpresa.forEach((f) => f()); });

test('ao sair, as buscas ficam ligadas por 60 segundos, e nem um a mais', () => {
  abrirESair();
  passar(59_000);
  expect(onde()).toEqual(['l1', 'l1']);
  passar(1000);
  expect(escutas).toEqual([]);
});

test('reabrir a mesma lista liga as novas antes de desligar as que esperavam, e não sobra repetida', () => {
  abrirESair();
  falso.diario = [];
  const { result } = renderHook(() => useItens(ref()));
  expect(falso.diario.map((d) => d.split(' ')[0])).toEqual(['liga', 'liga', 'desliga', 'desliga']);
  expect(escutas).toHaveLength(2);
  passar(60_000); // o relógio da espera anterior não derruba as novas
  expect(escutas).toHaveLength(2);
  responder(busca(ABERTOS), [item({ id: 'b' })]);
  expect(ids(result.current.abertos)).toEqual(['b']);
});

test('só a última lista espera: a que sai toma o lugar da anterior', () => {
  abrirESair('l1');
  const segunda = renderHook(() => useItens(ref('l2')));
  expect(onde()).toEqual(['l1', 'l1', 'l2', 'l2']);
  segunda.unmount();
  expect(onde()).toEqual(['l2', 'l2']);
});

test('trocar depressa entre listas não repete nem perde escuta', () => {
  const { result, rerender } = renderHook((id: string) => useItens(ref(id)), { initialProps: 'l1' });
  for (const id of ['l2', 'l1', 'l2', 'l3', 'l1']) rerender(id);
  expect(onde().sort()).toEqual(['l1', 'l1', 'l3', 'l3']);
  responder(busca(ABERTOS), [item({ id: 'a' })]);
  expect(ids(result.current.abertos)).toEqual(['a']);
});

test('reabrir com outra versão: menos concluídos, e a lista que era só do aparelho', () => {
  falso.operacoes = [{ caminho: `${L}/l1`, descricao: 'Criação da lista Pedido' }];
  const primeira = renderHook(() => useItens(ref()));
  act(() => primeira.result.current.buscarMais());
  primeira.unmount();
  expect(escutas.map((e) => e.opcoes.source)).toEqual(['cache', 'cache']);
  falso.operacoes = [];
  const segunda = renderHook(() => useItens(ref()));
  expect(escutas.map((e) => e.opcoes.source)).toEqual([undefined, undefined]);
  expect(busca(CONCLUIDOS).filtros).toContain('até 51');
  act(() => segunda.result.current.buscarMais());
  expect(escutas).toHaveLength(2);
  expect(busca(CONCLUIDOS).filtros).toContain('até 101');
});

test.each([
  ['a conta saiu', () => { falso.atual = null; }],
  ['entrou outra conta', () => entrar('bia')],
  ['mudou o papel de organizador', () => entrar('ana', true)],
  ['mudou a empresa', () => { falso.atual = { empresa: { id: 'e2' }, eu: membro({ id: 'ana', uid: 'ana' }) }; }],
])('%s: as buscas em espera desligam na hora, sem tela montada', (_, mudar) => {
  abrirESair();
  mudarEmpresa(() => {}); // novidade que não muda o dono
  expect(escutas).toHaveLength(2);
  mudarEmpresa(mudar);
  expect(escutas).toEqual([]);
});

test.each([
  ['a conta', () => entrar('bia')],
  ['o papel', () => entrar('ana', true)],
])('mudou %s com a lista aberta: as buscas de antes não vão para a espera', (_, mudar) => {
  const { rerender } = renderHook(() => useItens(ref()));
  const antigas = [...escutas];
  mudar();
  rerender();
  expect(escutas).toHaveLength(2);
  expect(escutas.some((e) => antigas.includes(e))).toBe(false);
});

test('a conta muda no mesmo instante em que a tela sai: nada fica em espera', () => {
  const { unmount } = renderHook(() => useItens(ref()));
  falso.atual = null;
  unmount();
  expect(escutas).toEqual([]);
});

test('recusa durante a espera: desliga todas, não insiste, e reabrir não mostra a cópia do aparelho', () => {
  abrirESair('l6');
  act(() => { busca(CONCLUIDOS, 'l6').falhou(recusa); });
  expect(escutas).toEqual([]);
  expect(vi.getTimerCount()).toBe(0);
  passar(6 * 60_000);
  act(() => { window.dispatchEvent(new Event('online')); });
  expect(escutas).toEqual([]);
  const { result } = renderHook(() => useItens(ref('l6')));
  responder(busca(CONCLUIDOS, 'l6'), [feito('c')], true);
  // Só os concluídos chegaram a ser recusados; os abertos são da mesma lista e também não podem aparecer.
  responder(busca(ABERTOS, 'l6'), [item({ id: 'a' })], true);
  expect(result.current).toMatchObject({ abertos: [], concluidos: [], situacao: 'carregando' });
});

test('recusa durante a espera não esconde a lista puxada, que tem acesso próprio', () => {
  puxando();
  const tela = renderHook(() => useItens(ref()));
  responder(busca(ABERTOS), [item({ id: 'a' })]);
  responder(l2(), [item({ id: 'p1' })]);
  tela.unmount();
  act(() => { busca(ABERTOS).falhou(recusa); });
  const { result } = renderHook(() => useItens(ref()));
  responder(l2(), [item({ id: 'p1' })], true);
  expect(result.current.refs.get('l2')!.size).toBe(1);
  // O servidor volta a aceitar: a marca sai, para não valer nos outros testes.
  responder(busca(ABERTOS), []);
  responder(busca(CONCLUIDOS), []);
  expect(result.current.situacao).toBe('pronta');
});

test('recusa da lista puxada durante a espera não esconde a lista que a pessoa ainda pode ver', () => {
  puxando();
  const tela = renderHook(() => useItens(ref()));
  responder(busca(ABERTOS), [item({ id: 'a' })]);
  responder(l2(), [item({ id: 'p1' })]);
  tela.unmount();
  act(() => { l2().falhou(recusa); });
  const { result } = renderHook(() => useItens(ref()));
  responder(busca(ABERTOS), [item({ id: 'a' })], true);
  expect(ids(result.current.abertos)).toEqual(['a']);
  responder(l2(), []); // o servidor volta a aceitar: a marca sai, para não valer nos outros testes
});

test('lista recusada antes de sair não fica em espera', () => {
  const { unmount } = renderHook(() => useItens(ref('l7')));
  act(() => { busca(ABERTOS, 'l7').falhou(recusa); });
  unmount();
  expect(escutas).toEqual([]);
});

test('em espera, o que chega não marca desenho nenhum, e ao reabrir não aparece antes da resposta', () => {
  abrirESair();
  const relogios = vi.getTimerCount();
  act(() => { busca(ABERTOS).dados(resposta([item({ id: 'x' })])); });
  expect(vi.getTimerCount()).toBe(relogios);
  const { result } = renderHook(() => useItens(ref()));
  passar();
  expect(result.current).toMatchObject({ abertos: [], situacao: 'carregando' });
});

test('trocar de lista: a resposta atrasada da anterior não entra na nova', () => {
  const { result, rerender } = renderHook((id: string) => useItens(ref(id)), { initialProps: 'l1' });
  rerender('l2');
  responder(busca(ABERTOS, 'l1'), [item({ id: 'da-l1' })]);
  expect(result.current).toMatchObject({ abertos: [], situacao: 'carregando' });
});

test('desligar a espera serve a qualquer momento, também sem nada esperando', () => {
  desligarEspera();
  abrirESair();
  desligarEspera();
  expect(escutas).toEqual([]);
  expect(vi.getTimerCount()).toBe(0);
});

test('o histórico não espera nem toma o lugar da lista', () => {
  abrirESair();
  const { unmount } = renderHook(() => useHistorico(ref(), 'i1'));
  expect(escutas).toHaveLength(3);
  unmount();
  expect(escutas.map((e) => e.alvo)).toEqual([`${L}/l1/itens`, `${L}/l1/itens`]);
});

// ---------- Histórico ----------

test('histórico: só quando pedido, do item pedido, do mais novo ao mais antigo, 50 por vez', () => {
  const { result, rerender } = renderHook((id: string | null) => useHistorico(ref(), id), { initialProps: null as string | null });
  expect(escutas).toEqual([]);
  rerender('i1');
  expect(escutas).toMatchObject([{ alvo: `${L}/l1/historico`, filtros: ['itemId == i1', 'registradoEm desc', 'até 51'] }]);
  responder(escutas[0]!, Array.from({ length: 51 }, (_, i) => historico({ id: `h${i}` })));
  expect(result.current).toMatchObject({ haMais: true, situacao: 'pronta', registros: { length: 50 } });
  act(() => result.current.buscarMais());
  expect(escutas[0]!.filtros).toContain('até 101');
  rerender('i2');
  expect(result.current).toMatchObject({ registros: [], situacao: 'carregando' });
  rerender(null);
  expect(escutas).toEqual([]);
});
