import { describe, expect, it } from 'vitest';
import { agrupar, type Grupo } from './agrupamento';
import { hora, item, lista } from './exemplos';
import type { Campo, Item, Valor } from './tipos';

const campos: Campo[] = [
  { id: 'tipo', nome: 'Tipo', tipo: 'texto' },
  { id: 'sub', nome: 'Subtipo', tipo: 'texto' },
];
const um = (id: string, valores: Record<string, Valor>) => item({ id, valores });
const resumo = (grupos: Grupo[]): unknown[] =>
  grupos.map((g) => [g.titulo, g.total, g.grupos.length ? resumo(g.grupos) : g.itens.map((i) => i.id)]);
const por = (campo: Campo, itens: Item[], nomes?: Map<string, string>) =>
  agrupar(itens, lista({ campos: [campo], agrupamento: [{ campoId: campo.id }] }), new Map(), new Map(), nomes);

describe('agrupar', () => {
  it('faz dois níveis, soma as contagens e mantém a ordem dos itens', () => {
    const l = lista({ campos, agrupamento: [{ campoId: 'tipo' }, { campoId: 'sub' }] });
    const itens = [
      um('1', { tipo: 'Picolé', sub: 'Skimo' }),
      um('2', { tipo: 'Picolé', sub: 'Fruta' }),
      um('3', { tipo: 'Massa', sub: 'Fruta' }),
      um('4', { tipo: 'Picolé', sub: 'Skimo' }),
    ];
    expect(resumo(agrupar(itens, l, new Map(), new Map()))).toEqual([
      ['Massa', 1, [['Fruta', 1, ['3']]]],
      ['Picolé', 3, [['Fruta', 1, ['2']], ['Skimo', 2, ['1', '4']]]],
    ]);
  });

  it('ordena em pt-BR e deixa "Sem <campo>" por último', () => {
    const itens = [um('1', {}), um('2', { tipo: 'Uva' }), um('3', { tipo: 'Água' }), um('4', { tipo: '  ' }), um('5', { tipo: null })];
    expect(resumo(por(campos[0]!, itens))).toEqual([['Água', 1, ['3']], ['Uva', 1, ['2']], ['Sem Tipo', 3, ['1', '4', '5']]]);
  });

  it('escolha segue a ordem das opções; fora delas, alfabética', () => {
    const campo: Campo = { id: 'p', nome: 'Prioridade', tipo: 'escolha', opcoes: ['Alta', 'Média', 'Baixa'] };
    const itens = ['Zero', 'Baixa', 'Alta', '', 'Antiga', 'Média'].map((p, n) => um(String(n), { p }));
    expect(por(campo, itens).map((g) => g.titulo)).toEqual(['Alta', 'Média', 'Baixa', 'Antiga', 'Zero', 'Sem Prioridade']);
  });

  it('campo removido ou inexistente cai em "Sem <campo>"', () => {
    const removido: Campo = { ...campos[0]!, removido: true };
    expect(resumo(por(removido, [um('1', { tipo: 'Picolé' })]))).toEqual([['Sem Tipo', 1, ['1']]]);
    const l = lista({ agrupamento: [{ campoId: 'sumiu' }] });
    expect(resumo(agrupar([um('1', {})], l, new Map(), new Map()))).toEqual([['Sem campo', 1, ['1']]]);
  });

  it('sem agrupamento devolve um grupo sem título', () => {
    const itens = [um('1', {}), um('2', {})];
    const grupos = agrupar(itens, lista(), new Map(), new Map());
    expect(resumo(grupos)).toEqual([['', 2, ['1', '2']]]);
    expect(grupos[0]!.itens).not.toBe(itens); // quem ordenar o grupo não mexe na lista original
  });

  it('chave não confunde um valor "Sem Tipo" com o grupo sem tipo', () => {
    const grupos = por(campos[0]!, [um('1', { tipo: 'Sem Tipo' }), um('2', {})]);
    expect(grupos.map((g) => g.titulo)).toEqual(['Sem Tipo', 'Sem Tipo']);
    expect(grupos[0]!.chave).not.toBe(grupos[1]!.chave);
  });

  it('chave é única e não muda quando chegam outros itens', () => {
    const l = lista({ campos, agrupamento: [{ campoId: 'tipo' }, { campoId: 'sub' }] });
    const a = um('1', { tipo: 'B', sub: 'x' });
    const antes = agrupar([a], l, new Map(), new Map());
    const depois = agrupar([um('2', { tipo: 'A', sub: 'x' }), a], l, new Map(), new Map());
    expect(depois[1]!.chave).toBe(antes[0]!.chave);
    expect(depois[0]!.grupos[0]!.chave).not.toBe(depois[1]!.grupos[0]!.chave);
  });

  it('marcação junta os marcados e os outros', () => {
    const campo: Campo = { id: 'm', nome: 'Urgente', tipo: 'marcacao' };
    const itens = [um('1', { m: true }), um('2', { m: false }), um('3', {})];
    expect(por(campo, itens).map((g) => g.titulo)).toEqual(['Urgente', 'Sem Urgente']);
  });

  it('pessoa agrupa por uid e mostra o nome quando informado', () => {
    const campo: Campo = { id: 'r', nome: 'Responsável', tipo: 'pessoa' };
    const itens = [um('1', { r: 'u1' }), um('2', { r: 'u2' }), um('3', { r: 'u1' })];
    const semNomes = por(campo, itens);
    expect(resumo(semNomes)).toEqual([['Pessoa removida', 2, ['1', '3']], ['Pessoa removida', 1, ['2']]]);
    expect(semNomes[0]!.chave).not.toBe(semNomes[1]!.chave);
    const nomes = new Map([['u1', 'Bia'], ['u2', 'Ana']]);
    expect(resumo(por(campo, itens, nomes))).toEqual([['Ana', 1, ['2']], ['Bia', 2, ['1', '3']]]);
  });

  it('data aparece em dia/mês/ano e ordena pelo calendário', () => {
    const campo: Campo = { id: 'd', nome: 'Entrega', tipo: 'data' };
    const itens = [um('1', { d: '2027-01-02' }), um('2', { d: '2026-12-30' })];
    expect(por(campo, itens).map((g) => g.titulo)).toEqual(['30/12/2026', '02/01/2027']);
  });
});

describe('agrupar com lista referenciada', () => {
  const produtos = lista({
    id: 'produtos',
    campos: [
      { id: 'nome', nome: 'Produto', tipo: 'texto' },
      { id: 'tipo', nome: 'Tipo', tipo: 'escolha', opcoes: ['Picolé', 'Massa'] },
    ],
  });
  const refs = new Map([['produtos', new Map([
    ['p1', um('p1', { nome: 'Morango', tipo: 'Picolé' })],
    ['p2', um('p2', { nome: 'Creme', tipo: 'Massa' })],
    ['p3', um('p3', { nome: 'Uva' })],
    ['p4', item({ id: 'p4', valores: { nome: 'Antigo', tipo: 'Picolé' }, excluidoEm: hora('2026-12-22T10:00:00Z') })],
  ])]]);
  const pedido = (campoRefId?: string) => lista({
    campos: [{ id: 'sabor', nome: 'Sabor', tipo: 'referencia', listaRef: 'produtos' }],
    agrupamento: [{ campoId: 'sabor', campoRefId }],
  });
  const itens = ['p2', 'p1', 'p3', 'p4', 'nao-existe', ''].map((sabor, n) => um(String(n), { sabor }));
  const listasRef = new Map([['produtos', produtos]]);

  it('agrupa por campo do produto, na ordem das opções dele', () => {
    expect(resumo(agrupar(itens, pedido('tipo'), refs, listasRef))).toEqual([
      ['Picolé', 1, ['1']],
      ['Massa', 1, ['0']],
      ['Sem Tipo', 4, ['2', '3', '4', '5']],
    ]);
  });

  it('agrupa pelo próprio produto; excluído ou inexistente fica em "Sem Sabor"', () => {
    expect(resumo(agrupar(itens, pedido(), refs, listasRef))).toEqual([
      ['Creme', 1, ['0']],
      ['Morango', 1, ['1']],
      ['Uva', 1, ['2']],
      ['Sem Sabor', 3, ['3', '4', '5']],
    ]);
  });

  it('sem a lista de produtos ou sem o campo nela, cai em "Sem <campo local>"', () => {
    const tudo = [['Sem Sabor', 6, ['0', '1', '2', '3', '4', '5']]];
    expect(resumo(agrupar(itens, pedido('tipo'), refs, new Map()))).toEqual(tudo);
    expect(resumo(agrupar(itens, pedido('sumiu'), refs, listasRef))).toEqual(tudo);
  });

  it('campo removido na lista de produtos cai em "Sem <campo>"', () => {
    const removida = lista({ id: 'produtos', campos: [{ id: 'tipo', nome: 'Tipo', tipo: 'texto', removido: true }] });
    const grupos = agrupar(itens, pedido('tipo'), refs, new Map([['produtos', removida]]));
    expect(resumo(grupos)).toEqual([['Sem Tipo', 6, ['0', '1', '2', '3', '4', '5']]]);
  });
});

describe('agrupar por referência dentro da lista referenciada', () => {
  it('usa o nome do item apontado pelo produto', () => {
    const listasRef = new Map([
      ['produtos', lista({ id: 'produtos', campos: [
        { id: 'nome', nome: 'Produto', tipo: 'texto' },
        { id: 'forn', nome: 'Fornecedor', tipo: 'referencia', listaRef: 'fornecedores' },
      ] })],
      ['fornecedores', lista({ id: 'fornecedores', campos: [{ id: 'nome', nome: 'Nome', tipo: 'texto' }] })],
    ]);
    const refs = new Map([
      ['produtos', new Map([['p1', um('p1', { nome: 'Morango', forn: 'f1' })], ['p2', um('p2', { nome: 'Uva', forn: 'sumiu' })]])],
      ['fornecedores', new Map([['f1', um('f1', { nome: 'Frutas Sul' })]])],
    ]);
    const l = lista({
      campos: [{ id: 'sabor', nome: 'Sabor', tipo: 'referencia', listaRef: 'produtos' }],
      agrupamento: [{ campoId: 'sabor', campoRefId: 'forn' }],
    });
    const itens = [um('1', { sabor: 'p1' }), um('2', { sabor: 'p2' })];
    expect(resumo(agrupar(itens, l, refs, listasRef))).toEqual([
      ['Frutas Sul', 1, ['1']],
      ['Sem Fornecedor', 1, ['2']],
    ]);
  });
});
