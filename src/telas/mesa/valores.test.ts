import { expect, test } from 'vitest';
import { separarQuanto } from './valores';

const unidades = ['caixa A', 'caixa B', 'kg', 'unidade'];

test.each([
  ['Pistache 3 caixas A', { nome: 'Pistache', pedida: '3', unidade: 'caixa A' }],
  ['Pistache 3 caixa b', { nome: 'Pistache', pedida: '3', unidade: 'caixa B' }],
  ['3 caixas de Pistache', { nome: 'Pistache', pedida: '3', unidade: 'caixa A' }],
  ['Açúcar 5kg', { nome: 'Açúcar', pedida: '5', unidade: 'kg' }],
  ['Leite em pó, 2 unidades', { nome: 'Leite em pó', pedida: '2', unidade: 'unidade' }],
])('separa "%s"', (texto, esperado) => expect(separarQuanto(texto, unidades)).toEqual(esperado));

test.each(['Loja 3', 'Pistache', '3 caixas', 'Pote 2 L', 'Pistache 0 caixas', ''])('"%s" continua sendo só o nome', (texto) => expect(separarQuanto(texto, unidades)).toBeNull());
