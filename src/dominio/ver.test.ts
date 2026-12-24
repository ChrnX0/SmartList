import { expect, test } from 'vitest';
import { item, lista } from './exemplos';
import { arrumarVer, comparador, LUGAR, lugarEntre, marcasDe, mesmoVer, niveisDe, passa, pintura, raiaDe, resumo, TUDO, verDaLista, verDe } from './ver';

const HOJE = '2026-12-24';

const L = lista({
  campos: [{ id: 'nome', nome: 'Nome', tipo: 'texto' }, { id: 'pri', nome: 'Prioridade', tipo: 'escolha', opcoes: ['Alta', 'Média', 'Baixa'] }, { id: 'n', nome: 'N', tipo: 'numero' }, { id: 'prazo', nome: 'Prazo', tipo: 'data' }, { id: 'pago', nome: 'Pago', tipo: 'marcacao' }],
  agrupamento: [],
});
const i = (id: string, valores: Record<string, string | number | boolean | null>) => item({ id, valores });
const emOrdem = (campoId: string, desc: boolean, itens: ReturnType<typeof i>[]) => [...itens].sort(comparador({ ...TUDO, ordem: { campoId, desc } }, L)).map((x) => x.id);

test('mostra só as opções escolhidas; sem valor não passa', () => {
  const ver = { ...TUDO, so: { pri: [resumo('Alta'), resumo('Baixa')] } };
  expect([i('a', { pri: 'Alta' }), i('b', { pri: 'Média' }), i('c', {})].map((x) => passa(ver, x, L, HOJE))).toEqual([true, false, false]);
  expect(passa(TUDO, i('c', {}), L, HOJE)).toBe(true);
});

test('ordena pela ordem das opções e por número; vazio fica no fim nas duas direções', () => {
  const p = [i('v', {}), i('b', { pri: 'Baixa', n: 10 }), i('a', { pri: 'Alta', n: 9 })];
  expect(emOrdem('pri', false, p)).toEqual(['a', 'b', 'v']);
  expect(emOrdem('pri', true, p)).toEqual(['b', 'a', 'v']);
  expect(emOrdem('n', false, p)).toEqual(['a', 'b', 'v']);
});

test('campo que saiu da lista leva junto o filtro, a ordem e o grupo', () => {
  const ver = { so: { sumiu: ['x'] }, ordem: { campoId: 'sumiu', desc: false }, esconde: ['sumiu'], grupos: ['sumiu/', 'pri/'] };
  const arrumado = arrumarVer(ver, L);
  expect(arrumado).toEqual({ so: {}, ordem: null, esconde: [], grupos: ['pri/'] });
  expect(niveisDe(arrumado, L)).toEqual([{ campoId: 'pri' }]);
  expect(niveisDe({ ...TUDO, grupos: [] }, { ...L, agrupamento: [{ campoId: 'pri' }] })).toEqual([]);
});

test('data se filtra por atrasado, hoje e próximos dias; hoje também conta nos próximos', () => {
  const marcas = (d: string | null) => marcasDe(i('a', { prazo: d }), L.campos.find((c) => c.id === 'prazo'), 'prazo', HOJE);
  expect([marcas('2026-12-23'), marcas(HOJE), marcas('2026-12-31'), marcas('2027-01-01'), marcas(null)]).toEqual([['@atrasado'], ['@hoje', '@semana'], ['@semana'], ['@depois'], ['']]);
  const ver = { ...TUDO, so: { prazo: [resumo('@semana')], pago: [resumo('')] } };
  expect(passa(ver, i('a', { prazo: HOJE, pago: false }), L, HOJE)).toBe(true); // desmarcado é o mesmo que vazio
  expect(passa(ver, i('a', { prazo: HOJE, pago: true }), L, HOJE)).toBe(false);
});

test('sem ordem escolhida, vale o lugar que a pessoa deu e, sem ele, a hora em que entrou', () => {
  const as = (id: string, h: number, lugar?: number) => item({ id, valores: lugar === undefined ? {} : { [LUGAR]: lugar }, criadoEm: { toMillis: () => h } as never });
  expect([as('c', 300), as('a', 100), as('b', 900, lugarEntre(100, 300))].sort(comparador(TUDO, L)).map((x) => x.id)).toEqual(['a', 'b', 'c']);
  expect([lugarEntre(undefined, 100_000), lugarEntre(100_000, undefined)]).toEqual([40_000, 160_000]);
});

test('como a lista abre vem dela; o que não vale mais é ignorado', () => {
  const l = { ...L, jeito: { modo: 'quadro' as const, raia: 'pri', ordem: { campoId: 'n', desc: true } } };
  expect(verDaLista(l)).toEqual({ ...TUDO, modo: 'quadro', raia: 'pri', ordem: { campoId: 'n', desc: true } });
  expect(arrumarVer({ ...TUDO, raia: 'sumiu', dia: 'pri' }, L)).toEqual(TUDO);
  expect(verDe({ ...TUDO, modo: 'inventado' })).toEqual(TUDO);
  expect(raiaDe(L, TUDO, 'nome')?.id).toBe('pri');
});

test('o mesmo jeito de ver é o mesmo em qualquer ordem, e o que está desligado não conta', () => {
  expect(mesmoVer({ ...TUDO, so: { a: ['1', '2'], b: [] } }, { ...TUDO, so: { a: ['2', '1'] }, modo: 'tabela', raia: 'x' })).toBe(true);
  expect(mesmoVer({ ...TUDO, modo: 'quadro' }, TUDO)).toBe(false);
});

test('pinta a linha pelo valor escolhido, também atrasado e marcado', () => {
  const com = (id: string, pinta: string[]) => ({ campos: L.campos.map((c) => (c.id === id ? { ...c, pinta } : c)) });
  expect(pintura(com('pri', ['Alta']), i('a', { pri: 'Alta' }), HOJE)?.valor).toBe('Alta');
  expect(pintura(com('prazo', ['@atrasado']), i('a', { prazo: '2026-12-20' }), HOJE)?.valor).toBe('@atrasado');
  expect(pintura(com('prazo', ['@atrasado']), i('a', { prazo: HOJE }), HOJE)).toBeNull();
  expect(pintura(com('pago', ['sim']), i('a', { pago: true }), HOJE)?.valor).toBe('sim');
});
