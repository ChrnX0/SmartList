import { expect, test } from 'vitest';
import { item, lista } from './exemplos';
import { arrumarVer, comparador, niveisDe, passa, resumo, TUDO } from './ver';

const L = lista({
  campos: [{ id: 'nome', nome: 'Nome', tipo: 'texto' }, { id: 'pri', nome: 'Prioridade', tipo: 'escolha', opcoes: ['Alta', 'Média', 'Baixa'] }, { id: 'n', nome: 'N', tipo: 'numero' }],
  agrupamento: [],
});
const i = (id: string, valores: Record<string, string | number | null>) => item({ id, valores });
const emOrdem = (campoId: string, desc: boolean, itens: ReturnType<typeof i>[]) => [...itens].sort(comparador({ ...TUDO, ordem: { campoId, desc } }, L)).map((x) => x.id);

test('mostra só as opções escolhidas; sem valor não passa', () => {
  const ver = { ...TUDO, so: { pri: [resumo('Alta'), resumo('Baixa')] } };
  expect([i('a', { pri: 'Alta' }), i('b', { pri: 'Média' }), i('c', {})].map((x) => passa(ver, x))).toEqual([true, false, false]);
  expect(passa(TUDO, i('c', {}))).toBe(true);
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
