import { expect, test } from 'vitest';
import type { Campo } from '../../dominio/tipos';
import { lerColado, lerData, separadorDe, separarLinhas, tipoPelosValores } from './colar';

test('separa o que a planilha copia e o CSV, com aspas e linha dentro da célula', () => {
  expect(separarLinhas('Chocolate\t6\r\nLimão\t8\r\n')).toEqual([['Chocolate', '6'], ['Limão', '8']]);
  expect(separarLinhas('\uFEFFa;"b;c ""d"""\n"x\ny";z\n;\n', ';')).toEqual([['a', 'b;c "d"'], ['x\ny', 'z']]);
  expect([separadorDe('a;b;c\n1,5;2;3'), separadorDe('a,b'), separadorDe('a\tb')]).toEqual([';', ',', '\t']);
});

test('datas do jeito que se escreve aqui', () => {
  expect(['24/12', '5/1/27', '05/01/2027', '2026-12-24', '40/12', 'amanhã'].map((t) => lerData(t, 2026))).toEqual(['2026-12-24', '2027-01-05', '2027-01-05', '2026-12-24', '', '']);
});

test('lê cada pedaço conforme o campo', () => {
  const c = (tipo: Campo['tipo']): Campo => ({ id: 'x', nome: 'X', tipo });
  const com = { opcoes: [{ id: 'u1', nome: 'Ana Lima' }], unidades: ['caixa A', 'unidade'] };
  expect(lerColado(c('quantidade'), '6 caixa a', com)).toEqual({ '#pedida': '6', '#unidade': 'caixa A' });
  expect(lerColado(c('quantidade'), '2,5', com)).toEqual({ '#pedida': '2,5' });
  expect(lerColado(c('quantidade'), 'muitas', com)).toEqual({});
  expect(lerColado(c('pessoa'), 'ana lima', com)).toEqual({ x: 'u1' });
  expect(lerColado(c('marcacao'), 'Sim', com)).toEqual({ x: 'sim' });
  expect(lerColado(c('escolha'), 'Nova', com)).toEqual({ x: 'Nova' });
});

test('adivinha o tipo da coluna nova pelo nome e pelos valores', () => {
  expect(tipoPelosValores('Custo', ['R$ 120,00', '35,5'], false)).toBe('numero');
  expect(tipoPelosValores('Quando', ['28/12', '30/12'], false)).toBe('data');
  expect(tipoPelosValores('Qtd', ['6 caixa', '2'], false)).toBe('quantidade');
  expect(tipoPelosValores('Qtd', ['6', '2'], true)).toBe('numero');
  expect(tipoPelosValores('Fornecedor', ['A', 'B'], false)).toBe('escolha');
  expect(tipoPelosValores('Observação', ['longa', 'outra', 'mais uma', 'e outra'], false)).toBe('texto');
});
