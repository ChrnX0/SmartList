import { describe, expect, test } from 'vitest';
import { historico, item, lista } from '../../dominio/exemplos';
import type { Campo, Valor } from '../../dominio/tipos';
import { contarHistorico, mostrarData, mostrarHora, mostrarQuando, mostrarValor, type Nomes } from './textos';

const HOJE = new Date(2026, 11, 23, 15, 0);
const ANO = new Date().getFullYear();
const campos: Campo[] = [
  { id: 'produto', nome: 'Produto', tipo: 'referencia', listaRef: 'l2' }, { id: 'entrega', nome: 'Entrega', tipo: 'data' },
  { id: 'resp', nome: 'Responsável', tipo: 'pessoa' }, { id: 'urgente', nome: 'Urgente', tipo: 'marcacao' }, { id: 'tipo', nome: 'Tipo', tipo: 'escolha' },
  { id: 'codigo', nome: 'Código', tipo: 'numero' }, { id: 'velho', nome: 'Cliente', tipo: 'texto', removido: true }, { id: 'q', nome: 'Quantas caixas', tipo: 'quantidade' },
];
const produtos = lista({ id: 'l2', nome: 'Produtos', campos: [{ id: 's', nome: 'Sabor', tipo: 'texto' }] });
const nomes = (mais: Partial<Nomes> = {}): Nomes => ({
  lista: lista({ campos, agrupamento: [{ campoId: 'tipo' }] }), pessoas: new Map([['u1', 'Ana'], ['u2', 'Bia']]),
  refs: new Map([['l2', new Map([['p1', item({ id: 'p1', valores: { s: 'Morango' } })], ['p2', item({ id: 'p2', valores: { s: 'Uva' } })]])]]),
  listasRef: new Map([['l2', produtos]]), ...mais,
});
const mudanca = (id: string, de: Valor, para: Valor, n = nomes()) => contarHistorico(historico({ tipo: 'edicao', uid: 'u1', mudancas: { [id]: { de, para } } }), n);

describe('o que o histórico conta', () => {
  test('baixa e estorno, com a quantidade', () => {
    expect(contarHistorico(historico({ uid: 'u1', quantidade: 2000 }), nomes())).toEqual(['Ana deu baixa de 2']);
    expect(contarHistorico(historico({ tipo: 'estorno', uid: 'u2', quantidade: -2000 }), nomes())).toEqual(['Bia desfez a baixa de 2']);
  });
  test('lista sem quantidade não fala em número', () => {
    const n = nomes();
    n.lista = { ...n.lista, temQuantidade: false };
    expect(contarHistorico(historico({ uid: 'u1' }), n)).toEqual(['Ana deu baixa']);
  });
  test.each([['criacao', 'incluiu'], ['restauracao', 'restaurou'], ['exclusao', 'excluiu'], ['recuperacao', 'recuperou']] as const)('%s', (tipo, verbo) => {
    expect(contarHistorico(historico({ tipo, uid: 'u1' }), nomes())).toEqual([`Ana ${verbo} o item`]);
  });
  test('edição usa o nome do campo e valores legíveis', () => {
    expect(mudanca('entrega', `${ANO}-01-10`, `${ANO}-01-12`)).toEqual(['Ana mudou Entrega de 10/01 para 12/01']);
    expect(mudanca('resp', 'u1', 'u2')).toEqual(['Ana mudou Responsável de Ana para Bia']);
    expect(mudanca('urgente', false, true)).toEqual(['Ana mudou Urgente de Não para Sim']);
    expect(mudanca('produto', 'p1', 'p2')).toEqual(['Ana mudou Produto de Morango para Uva']);
    expect(mudanca('pedida', 6000, 2500)).toEqual(['Ana mudou Quantas caixas de 6 para 2,5']);
    expect(mudanca('dataPedido', `${ANO}-01-10`, `${ANO}-01-12`)).toEqual(['Ana mudou Data do pedido de 10/01 para 12/01']);
    expect(mudanca('codigo', null, 0)).toEqual(['Ana preencheu Código com 0']);
    expect(mudanca('unidade', 'kg', '')).toEqual(['Ana apagou Unidade, que era kg']);
    expect(mudanca('velho', 'A', 'B')).toEqual(['Ana mudou Cliente de A para B']); // campo removido depois
  });
  test('várias mudanças de uma vez, uma frase para cada', () => {
    const h = historico({ tipo: 'edicao', uid: 'u1', mudancas: { pedida: { de: 1000, para: 2000 }, tipo: { de: null, para: 'Massa' } } });
    expect(contarHistorico(h, nomes())).toEqual(['Ana mudou Quantas caixas de 1 para 2', 'Ana preencheu Tipo com Massa']);
  });
  test('nunca mostra um código: pessoa que saiu, item sem acesso, campo que não existe', () => {
    expect(contarHistorico(historico({ uid: 'u9', quantidade: 1000 }), nomes())).toEqual(['Pessoa removida deu baixa de 1']);
    expect(mudanca('produto', 'p1', 'p2', nomes({ refs: new Map() }))).toEqual(['Ana mudou Produto']);
    expect(mudanca('sumiu', 'x', 'y')).toEqual(['Ana mudou um campo que não existe mais']);
  });
});

test('datas e horas curtas, com o ano só quando é outro', () => {
  expect(mostrarData('2026-01-10', HOJE)).toBe('10/01');
  expect(mostrarData('2025-01-10', HOJE)).toBe('10/01/2025');
  expect(mostrarHora(new Date(2026, 11, 23, 9, 5), HOJE)).toBe('09:05');
  expect(mostrarHora(new Date(2026, 0, 10, 14, 32), HOJE)).toBe('10/01, 14:32');
});

test('dentro de uma frase, o dia vem sempre dito', () => {
  expect(mostrarQuando(new Date(2026, 11, 23, 9, 5), HOJE)).toBe('hoje, 09:05');
  expect(mostrarQuando(new Date(2026, 0, 10, 14, 32), HOJE)).toBe('em 10/01, 14:32');
  expect(mostrarQuando(new Date(2025, 0, 10, 14, 32), HOJE)).toBe('em 10/01/2025, 14:32');
});

test('dinheiro aparece como dinheiro, e o lugar do item tem frase própria', () => {
  const preco: Campo = { id: 'v', nome: 'Valor', tipo: 'numero', formato: 'dinheiro' };
  expect(mostrarValor(preco, 1490, nomes())).toBe('R$ 1.490,00');
  expect(mostrarValor({ ...preco, formato: undefined }, 1490, nomes())).toBe('1490');
  expect(mudanca('#lugar', null, 3)).toEqual(['Ana mudou o item de lugar']);
  expect(mudanca('#importante', null, true)).toEqual(['Ana marcou como importante']);
  expect(mudanca('#nota', 'a', null)).toEqual(['Ana apagou a anotação']);
  expect([['0|a', '1|a'], [null, '0|a'], ['0|a', null], ['0|a', '0|b']].map(([de, para]) => mudanca('#etapax', de!, para!)[0]))
    .toEqual(['Ana concluiu a etapa “a”', 'Ana criou a etapa “a”', 'Ana apagou a etapa “a”', 'Ana mudou a etapa “a” para “b”']);
});
