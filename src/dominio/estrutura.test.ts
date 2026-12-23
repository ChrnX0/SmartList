import { expect, test } from 'vitest';
import {
  arrumarCampos, conferirEstrutura, juntarEstrutura, niveisPossiveis, podePuxarProdutos, puxarProdutos, referenciaSuspensa, referenciasDe, servemDeOrigem,
  textoSemAcesso, trazerDeVolta, type Estrutura,
} from './estrutura';
import { lista } from './exemplos';
import { MODELOS } from './modelos';
import type { Campo } from './tipos';

const texto = (id: string, mais: Partial<Campo> = {}): Campo => ({ id, nome: id, tipo: 'texto', ...mais });
const quantidade = (id = 'q'): Campo => ({ id, nome: 'Quantidade', tipo: 'quantidade' });
const ref = (id: string, listaRef: string, mais: Partial<Campo> = {}): Campo => ({ id, nome: id, tipo: 'referencia', listaRef, ...mais });
const est = (campos: Campo[], mais: Partial<Estrutura> = {}): Estrutura => ({ campos, agrupamento: [], unidades: [], temQuantidade: campos.some((c) => c.tipo === 'quantidade' && !c.removido), ...mais });
const ids = (e: { campos: Campo[] }) => e.campos.map((c) => c.id);
const pedido = () => structuredClone(MODELOS.pedidoLoja) as Estrutura;

test('referências vêm só dos campos de referência que não foram removidos, sem repetir', () => {
  expect(referenciasDe([texto('a'), ref('b', 'l1'), ref('c', 'l2', { removido: true }), ref('d', 'l1'), ref('e', 'l3'), texto('f', { listaRef: 'l9' })])).toEqual(['l1', 'l3']);
});

test('recusa segundo campo de quantidade; removido não conta', () => {
  expect(() => conferirEstrutura([quantidade()], [quantidade(), quantidade('q2')])).toThrow(new RangeError('A lista já tem um campo de quantidade'));
  expect(() => conferirEstrutura([], [{ ...quantidade(), removido: true }, quantidade('q2')])).not.toThrow();
});

test('recusa trocar o tipo ou a lista de origem de um campo que já existe, e campo sem nome', () => {
  expect(() => conferirEstrutura([texto('a')], [{ ...texto('a'), tipo: 'numero' }])).toThrow('O tipo de um campo não pode mudar');
  expect(() => conferirEstrutura([ref('a', 'l1')], [ref('a', 'l2')])).toThrow('O tipo de um campo não pode mudar');
  expect(() => conferirEstrutura([], [texto('a', { nome: '  ' })])).toThrow('Todo campo precisa de um nome');
  expect(() => conferirEstrutura([texto('a')], [texto('a', { nome: 'Outro' }), texto('b')])).not.toThrow();
});

test('referência apagada pelo servidor não volta, nem com a lista de origem de novo; só como campo novo', () => {
  const { listaRef: _, ...apagada } = ref('a', 'l1', { removido: true });
  expect(() => conferirEstrutura([apagada], [{ ...apagada, removido: false }])).toThrow('Este campo não pode voltar');
  expect(() => conferirEstrutura([apagada], [ref('a', 'l1')])).toThrow('Este campo não pode voltar');
  expect(() => conferirEstrutura([apagada], [apagada, ref('b', 'l1')])).not.toThrow();
  expect(() => trazerDeVolta(est([apagada]), 'a')).toThrow('Este campo não pode voltar');
});

test('campo removido volta igual; quantidade não volta se já houver outra', () => {
  const removido = texto('a', { removido: true, nome: 'Tipo' });
  expect(trazerDeVolta(est([removido, texto('b')]), 'a').campos).toEqual([texto('a', { nome: 'Tipo' }), texto('b')]);
  expect(() => trazerDeVolta(est([{ ...quantidade(), removido: true }, quantidade('q2')]), 'q')).toThrow('A lista já tem um campo de quantidade');
});

// ---------- Duas pessoas ao mesmo tempo ----------

test('juntar: o campo que outra pessoa criou enquanto eu editava fica', () => {
  const base = est([texto('a'), texto('b')]);
  const minha = est([texto('b'), texto('a', { nome: 'Novo' }), texto('meu')]);
  const atual = est([texto('a'), texto('b', { nome: 'Dela' }), texto('dela')]);
  expect(juntarEstrutura(base, minha, atual).campos).toEqual([texto('b', { nome: 'Dela' }), texto('a', { nome: 'Novo' }), texto('meu'), texto('dela')]);
});

test('juntar: sem eu mexer na ordem, vale a ordem da outra pessoa e o meu campo entra no fim', () => {
  const base = est([texto('a'), texto('b')]);
  expect(ids(juntarEstrutura(base, est([texto('a'), texto('b'), texto('meu')]), est([texto('b'), texto('dela'), texto('a')])))).toEqual(['b', 'dela', 'a', 'meu']);
});

test('juntar: campo que faltar na minha versão vira removido, nunca some', () => {
  const base = est([texto('a'), texto('b')]);
  expect(juntarEstrutura(base, est([texto('a')]), base).campos).toEqual([texto('a'), texto('b', { removido: true })]);
});

test('juntar: a referência que o servidor apagou no meio continua apagada, com o meu nome novo', () => {
  const base = est([texto('t'), ref('a', 'l1')]);
  const atual = est([texto('t'), { id: 'a', nome: 'a', tipo: 'referencia', removido: true }]);
  expect(juntarEstrutura(base, est([texto('t'), ref('a', 'l1', { nome: 'Produto' })]), atual).campos[1]).toEqual({ id: 'a', nome: 'Produto', tipo: 'referencia', removido: true });
});

test('juntar: agrupamento e unidades só mudam se eu mexi, e nível de campo removido sai', () => {
  const base = est([texto('a'), texto('b')], { agrupamento: [{ campoId: 'a' }], unidades: ['kg'] });
  const atual = { ...base, agrupamento: [{ campoId: 'b' }], unidades: ['caixa'] };
  expect(juntarEstrutura(base, base, atual)).toMatchObject({ agrupamento: [{ campoId: 'b' }], unidades: ['caixa'] });
  expect(juntarEstrutura(base, { ...base, unidades: ['litro'] }, atual)).toMatchObject({ agrupamento: [{ campoId: 'b' }], unidades: ['litro'] });
  expect(juntarEstrutura(base, est([texto('a', { removido: true }), texto('b')], { agrupamento: [{ campoId: 'a' }, { campoId: 'b' }] }), base).agrupamento).toEqual([{ campoId: 'b' }]);
});

test('arrumar: duas versões do mesmo campo viram uma, e a segunda quantidade vai para os removidos', () => {
  expect(arrumarCampos([texto('dela'), texto('a'), texto('b'), texto('a', { nome: 'Novo' })])).toEqual([texto('dela'), texto('b'), texto('a', { nome: 'Novo' })]);
  expect(arrumarCampos([quantidade('q1'), quantidade('q2')])).toEqual([quantidade('q1'), { ...quantidade('q2'), removido: true }]);
  const certos = [texto('a')];
  expect(arrumarCampos(certos)).toBe(certos);
});

// ---------- Puxar produtos ----------

const produtos = lista({
  id: 'produtos', nome: 'Produtos',
  campos: [texto('sabor', { nome: 'Sabor' }), { id: 'x1', nome: 'Tipo', tipo: 'escolha', opcoes: [] }, { id: 'x2', nome: 'subtipo ', tipo: 'texto' }],
});

test('puxar produtos troca Produto por uma referência e agrupa por Tipo e Subtipo da lista escolhida', () => {
  const nova = puxarProdutos(pedido(), produtos, 'novo');
  expect(nova.campos.filter((c) => !c.removido)).toEqual([
    { id: 'novo', nome: 'Produto', tipo: 'referencia', listaRef: 'produtos', listaRefNome: 'Produtos' }, { id: 'quantidade', nome: 'Quantidade', tipo: 'quantidade' },
  ]);
  expect(nova.campos.filter((c) => c.removido).map((c) => c.id)).toEqual(['produto', 'tipo', 'subtipo']);
  expect(nova.agrupamento).toEqual([{ campoId: 'novo', campoRefId: 'x1' }, { campoId: 'novo', campoRefId: 'x2' }]);
  expect(() => conferirEstrutura(pedido().campos, nova.campos)).not.toThrow();
});

test('puxar de lista sem Subtipo mantém o Subtipo do pedido', () => {
  const nova = puxarProdutos(pedido(), { ...produtos, campos: produtos.campos.slice(0, 2) }, 'novo');
  expect(nova.agrupamento).toEqual([{ campoId: 'novo', campoRefId: 'x1' }, { campoId: 'subtipo' }]);
  expect(nova.campos.find((c) => c.id === 'subtipo')?.removido).toBeUndefined();
});

test('só oferece puxar onde há o campo Produto em texto, e só de lista que dá nome aos itens', () => {
  expect(podePuxarProdutos(pedido())).toBe(true);
  expect(podePuxarProdutos(puxarProdutos(pedido(), produtos, 'novo'))).toBe(false);
  expect(podePuxarProdutos(structuredClone(MODELOS.manutencao) as Estrutura)).toBe(false);
  const listas = [lista({ id: 'eu', campos: [texto('a')] }), produtos, lista({ id: 'velha', arquivada: true, campos: [texto('a')] }), lista({ id: 'sem', campos: [quantidade()] })];
  expect(servemDeOrigem(listas, 'eu').map((l) => l.id)).toEqual(['produtos']);
});

// ---------- Agrupar e referência suspensa ----------

test('dá para agrupar por qualquer campo, menos quantidade, e pelos campos da lista puxada', () => {
  const e = est([texto('Local'), quantidade(), ref('p', 'produtos', { nome: 'Produto' }), texto('fora', { removido: true })], { agrupamento: [{ campoId: 'p', campoRefId: 'x1' }] });
  expect(niveisPossiveis(e, new Map([['produtos', produtos]]))).toEqual([
    { nivel: { campoId: 'Local' }, nome: 'Local' }, { nivel: { campoId: 'p' }, nome: 'Produto' },
    { nivel: { campoId: 'p', campoRefId: 'sabor' }, nome: 'Sabor, de Produtos' }, { nivel: { campoId: 'p', campoRefId: 'x2' }, nome: 'subtipo, de Produtos' },
  ]);
});

test('suspensa: o campo aponta, mas o servidor tirou a lista das referências', () => {
  const campo = ref('p', 'produtos', { listaRefNome: 'Produtos' });
  expect(referenciaSuspensa(campo, { referencias: ['produtos'] })).toBe(false);
  expect(referenciaSuspensa(campo, { referencias: [] })).toBe(true);
  expect(referenciaSuspensa(texto('a'), { referencias: [] })).toBe(false);
  expect(textoSemAcesso(campo)).toBe('Sem acesso à lista Produtos');
  expect(textoSemAcesso(campo, 'Sabores')).toBe('Sem acesso à lista Sabores');
  expect(textoSemAcesso(ref('p', 'x'))).toBe('Sem acesso à lista de onde vem este campo');
});
