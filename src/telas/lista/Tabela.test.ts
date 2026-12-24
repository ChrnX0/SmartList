// @vitest-environment jsdom
import { expect, test } from 'vitest';
import type { Lista } from '../../dominio/tipos';
import { colunasDe, quantasCabem } from './Tabela';

test('cabem mais colunas em tela maior, até um limite, e menos com a letra aumentada', () => {
  expect([1024, 1280, 1920, 3840].map((l) => quantasCabem(l, 16))).toEqual([1, 3, 7, 7]);
  expect(quantasCabem(1280, 32)).toBe(0);
});

test('viram coluna os campos que não são o nome, a quantidade, título de grupo, escondidos nem removidos', () => {
  const campo = (id: string, tipo: string, mais = {}) => ({ id, nome: id, tipo, ordem: 1, ...mais });
  const lista = { agrupamento: [{ campoId: 'tipo' }], campos: [campo('produto', 'texto'), campo('tipo', 'escolha'), campo('q', 'quantidade'), campo('obs', 'texto'),
    campo('velho', 'texto', { removido: true }), campo('prazo', 'data'), campo('preco', 'numero')] } as unknown as Lista;
  const ver = { esconde: ['preco'] } as never;
  expect(colunasDe(lista, ver, 5).map((c) => c.id)).toEqual(['obs', 'prazo']);
  expect(colunasDe(lista, ver, 1).map((c) => c.id)).toEqual(['obs']);
  expect(colunasDe(lista, ver, 0)).toEqual([]);
});
