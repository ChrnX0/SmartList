import { expect, test } from 'vitest';
import {
  arrumarCampos, arrumarLista, cabeOutroCampo, conferirEstrutura, configurarCampo, incluirCampo, juntarEstrutura, levarCampo, naTela as naOrdemDaTela, niveisTodos, puxarProdutos, referenciaSuspensa, referenciasDe, servemDeOrigem,
  textoSemAcesso, trazerDeVolta, type Estrutura,
} from './estrutura';
import { lista } from './exemplos';
import { MODELOS } from './modelos';
import type { Campo } from './tipos';

const texto = (id: string, mais: Partial<Campo> = {}): Campo => ({ id, nome: id, tipo: 'texto', ...mais });
const quantidade = (id = 'q'): Campo => ({ id, nome: 'Quantidade', tipo: 'quantidade' });
const ref = (id: string, listaRef: string, mais: Partial<Campo> = {}): Campo => ({ id, nome: id, tipo: 'referencia', listaRef, ...mais });
const est = (campos: Campo[], mais: Partial<Estrutura> = {}): Estrutura => ({ campos: arrumarCampos(campos), agrupamento: [], unidades: [], temQuantidade: campos.some((c) => c.tipo === 'quantidade' && !c.removido), ...mais });
const ids = (e: { campos: Campo[] }) => e.campos.map((c) => c.id);
const doModelo = (m: keyof typeof MODELOS) => { const e = structuredClone(MODELOS[m]) as Estrutura; return { ...e, campos: arrumarCampos(e.campos) }; };
const pedido = () => doModelo('pedidoLoja');
const naTela = (e: { campos: Campo[] }) => e.campos.filter((c) => !c.removido).map((c) => c.id);

test('referências vêm só dos campos de referência que não foram removidos, sem repetir', () => {
  expect(referenciasDe([texto('a'), ref('b', 'l1'), ref('c', 'l2', { removido: true }), ref('d', 'l1'), ref('e', 'l3'), texto('f', { listaRef: 'l9' })])).toEqual(['l1', 'l3']);
});

test('recusa segundo campo de quantidade; removido não conta', () => {
  expect(() => conferirEstrutura([quantidade()], [quantidade(), quantidade('q2')])).toThrow(new RangeError('A lista já tem um campo de quantidade'));
  expect(() => conferirEstrutura([], [{ ...quantidade(), removido: true }, quantidade('q2')])).not.toThrow();
});

test('recusa trocar o tipo ou a lista de origem de um campo que já existe, e campo sem nome', () => {
  expect(() => conferirEstrutura([texto('a')], [{ ...texto('a'), tipo: 'numero' }])).toThrow('O tipo de um campo não pode mudar');
  expect(() => conferirEstrutura([texto('a')], [{ ...texto('a'), tipo: 'escolha' }])).not.toThrow(); // os dois guardam o mesmo texto
  expect(() => conferirEstrutura([ref('a', 'l1')], [ref('a', 'l2')])).toThrow('O tipo de um campo não pode mudar');
  for (const nome of ['  ', '\u200B', '\u3164 ']) expect(() => conferirEstrutura([], [texto('a', { nome })])).toThrow('Todo campo precisa de um nome');
  expect(() => conferirEstrutura([texto('a')], [texto('a', { nome: 'Outro' }), texto('b')])).not.toThrow();
});

test('no máximo 100 campos, contando os removidos; quem já passou pode mudar e diminuir, mas não crescer', () => {
  const muitos = (n: number) => Array.from({ length: n }, (_, i) => texto(`c${i}`, i % 2 ? { removido: true } : {}));
  const CHEIA = 'Esta lista já chegou a 100 campos, contando os removidos. Traga de volta um campo removido ou crie outra lista.';
  expect(() => conferirEstrutura(muitos(99), muitos(100))).not.toThrow();
  expect(() => conferirEstrutura(muitos(100), muitos(101))).toThrow(new RangeError(CHEIA));
  expect(() => conferirEstrutura(muitos(130), muitos(130).map((c) => ({ ...c, nome: 'Outro' })))).not.toThrow();
  expect(() => conferirEstrutura(muitos(130), muitos(131))).toThrow(CHEIA);
  expect([99, 100, 130].map((n) => cabeOutroCampo({ campos: muitos(n) }))).toEqual([true, false, false]);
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
  expect(trazerDeVolta(est([removido, texto('b')]), 'a').campos).toEqual([texto('a', { nome: 'Tipo', ordem: 0 }), texto('b', { ordem: 1 })]);
  expect(() => trazerDeVolta(est([{ ...quantidade(), removido: true }, quantidade('q2')]), 'q')).toThrow('A lista já tem um campo de quantidade');
});

// ---------- Duas pessoas ao mesmo tempo ----------

test('juntar: em campos diferentes, fica o que cada uma mudou, criou e moveu', () => {
  const base = est([texto('n'), texto('a'), texto('b')]);
  const minha = incluirCampo(levarCampo({ ...base, campos: base.campos.map((c) => (c.id === 'a' ? { ...c, nome: 'Novo' } : c)) }, 'a', null), texto('meu'));
  const atual = incluirCampo({ ...base, campos: base.campos.map((c) => (c.id === 'b' ? { ...c, nome: 'Dela' } : c)) }, texto('dela'));
  const junta = juntarEstrutura(base, minha, atual);
  expect(junta.campos.map((c) => c.nome)).toEqual(['n', 'Dela', 'Novo', 'dela', 'meu']);
});

test('juntar: sem eu mexer na ordem, vale a ordem da outra pessoa e o meu campo entra no fim', () => {
  const base = est([texto('n'), texto('a'), texto('b')]);
  expect(ids(juntarEstrutura(base, incluirCampo(base, texto('meu')), levarCampo(incluirCampo(base, texto('dela')), 'b', 'a')))).toEqual(['n', 'b', 'a', 'dela', 'meu']);
});

test('juntar: campo que faltar na minha versão vira removido, nunca some', () => {
  const base = est([texto('a'), texto('b')]);
  expect(juntarEstrutura(base, est([texto('a')]), base).campos).toEqual([texto('a', { ordem: 0 }), texto('b', { ordem: 1, removido: true })]);
});

test('juntar: a referência que o servidor apagou no meio continua apagada, com o meu nome novo', () => {
  const base = est([texto('t'), ref('a', 'l1')]);
  const atual = est([texto('t'), { id: 'a', nome: 'a', tipo: 'referencia', removido: true }]);
  expect(juntarEstrutura(base, est([texto('t'), ref('a', 'l1', { nome: 'Produto' })]), atual).campos[1]).toEqual({ id: 'a', nome: 'Produto', tipo: 'referencia', ordem: 1, removido: true });
});

test('juntar: cor, valor que já vem e obrigatório valem de quem mexeu, também quando a mudança foi tirar', () => {
  const base = est([texto('a', { padrao: 'x', obrigatorio: true })]);
  const minha = est([texto('a', { obrigatorio: true })]);
  const dela = est([texto('a', { padrao: 'x', cores: { M: 2 } })]);
  expect(juntarEstrutura(base, minha, dela).campos).toEqual([texto('a', { ordem: 0, cores: { M: 2 } })]);
});

test('juntar: agrupamento e unidades só mudam se eu mexi, e nível de campo removido sai', () => {
  const base = est([texto('a'), texto('b')], { agrupamento: [{ campoId: 'a' }], unidades: ['kg'] });
  const atual = { ...base, agrupamento: [{ campoId: 'b' }], unidades: ['caixa'] };
  expect(juntarEstrutura(base, base, atual)).toMatchObject({ agrupamento: [{ campoId: 'b' }], unidades: ['caixa'] });
  expect(juntarEstrutura(base, { ...base, unidades: ['litro'] }, atual)).toMatchObject({ agrupamento: [{ campoId: 'b' }], unidades: ['litro'] });
  expect(juntarEstrutura(base, est([texto('a', { removido: true }), texto('b')], { agrupamento: [{ campoId: 'a' }, { campoId: 'b' }] }), base).agrupamento).toEqual([{ campoId: 'b' }]);
});

// ---------- Ordem ----------

test('arrumar: duas versões do mesmo campo viram uma, e a segunda quantidade vai para os removidos', () => {
  expect(arrumarCampos([texto('dela', { ordem: 2 }), texto('a', { ordem: 0 }), texto('b', { ordem: 1 }), texto('a', { nome: 'Novo', ordem: 0 })]))
    .toEqual([texto('a', { nome: 'Novo', ordem: 0 }), texto('b', { ordem: 1 }), texto('dela', { ordem: 2 })]);
  expect(arrumarCampos([quantidade('q1'), quantidade('q2')])).toEqual([{ ...quantidade('q1'), ordem: 0 }, { ...quantidade('q2'), ordem: 1, removido: true }]);
});

test('arrumar: a tela segue `ordem`, com empate por id; sem ordem, segue a posição', () => {
  expect(ids({ campos: arrumarCampos([texto('c', { ordem: 1 }), texto('z', { ordem: 0.5 }), texto('b', { ordem: 1 }), texto('a', { ordem: 0 })]) })).toEqual(['a', 'z', 'b', 'c']);
  expect(arrumarCampos([texto('z'), texto('a')])).toEqual([texto('z', { ordem: 0 }), texto('a', { ordem: 1 })]);
});

test('arrumar a lista: `temQuantidade` vem dos campos, e grupo de campo removido não vale', () => {
  const l = lista({ campos: [texto('a'), texto('b', { removido: true })], temQuantidade: true, agrupamento: [{ campoId: 'b' }, { campoId: 'a' }] });
  expect(arrumarLista(l)).toMatchObject({ temQuantidade: false, agrupamento: [{ campoId: 'a' }] });
  expect(arrumarLista({ ...l, campos: [quantidade()], temQuantidade: false }).temQuantidade).toBe(true);
});

test('mover muda a ordem só do campo movido; os removidos no meio não contam', () => {
  const e = est([texto('n'), texto('a'), texto('x', { removido: true }), texto('b'), texto('c')]);
  const nova = levarCampo(e, 'a', 'c');
  expect(naTela(nova)).toEqual(['n', 'b', 'a', 'c']);
  expect(nova.campos.filter((c) => c.ordem !== e.campos.find((x) => x.id === c.id)!.ordem).map((c) => c.id)).toEqual(['a']);
  expect(naTela(levarCampo(e, 'c', 'a'))).toEqual(['n', 'c', 'a', 'b']);
  expect(naTela(levarCampo(e, 'a', null))).toEqual(['n', 'b', 'c', 'a']);
  expect(levarCampo(e, 'a', 'b')).toBe(e);
});

test('o campo do nome fica sempre na frente: não sai do lugar e ninguém passa dele', () => {
  const e = est([{ id: 'tipo', nome: 'Tipo', tipo: 'escolha', opcoes: [] }, texto('n'), texto('a')]);
  expect(naOrdemDaTela(e.campos).map((c) => c.id)).toEqual(['n', 'tipo', 'a']);
  expect(levarCampo(e, 'n', null)).toBe(e);
  expect(levarCampo(e, 'a', 'n')).toBe(e);
  const nova = levarCampo(e, 'a', 'tipo');
  expect(naOrdemDaTela(nova.campos).map((c) => c.id)).toEqual(['n', 'a', 'tipo']);
});

test('mover quando não cabe mais valor entre os vizinhos ainda dá a ordem certa', () => {
  let e = est([texto('n'), texto('a'), texto('b'), texto('c')]);
  let certa = ['a', 'b', 'c'];
  for (let i = 0; i < 100; i++) {
    e = levarCampo(e, certa[1]!, certa[0]!);
    certa = [certa[1]!, certa[0]!, certa[2]!];
    expect(naTela(e)).toEqual(['n', ...certa]);
  }
  expect(new Set(e.campos.map((c) => c.ordem)).size).toBe(4);
});

test('configurar põe e tira: vazio, falso e nulo apagam a chave, porque o banco não aceita indefinido', () => {
  const cheio = configurarCampo(texto('a'), { largura: 200, pinta: ['Alta'], ajuda: 'Só fechadas', escondido: true, obrigatorio: true, padrao: 'x', formato: 'dinheiro' });
  expect(cheio).toEqual(texto('a', { largura: 200, pinta: ['Alta'], ajuda: 'Só fechadas', escondido: true, obrigatorio: true, padrao: 'x', formato: 'dinheiro' }));
  expect(configurarCampo(cheio, { largura: null, pinta: [], ajuda: null, escondido: false, obrigatorio: false, padrao: null, formato: null })).toEqual(texto('a'));
  expect(configurarCampo(cheio, {})).toEqual(cheio);
});

// ---------- Puxar produtos ----------

const produtos = lista({
  id: 'produtos', nome: 'Produtos',
  campos: [texto('sabor', { nome: 'Sabor' }), { id: 'x1', nome: 'Tipo', tipo: 'escolha', opcoes: [] }, { id: 'x2', nome: 'subtipo ', tipo: 'texto' }],
});

test('puxar produtos troca Produto por uma referência e agrupa por Tipo e Subtipo da lista escolhida', () => {
  const nova = puxarProdutos(pedido(), produtos, 'novo');
  expect(nova.campos.filter((c) => !c.removido)).toEqual([
    { id: 'novo', nome: 'Produto', tipo: 'referencia', listaRef: 'produtos', listaRefNome: 'Produtos', ordem: 0 }, { id: 'quantidade', nome: 'Quantidade', tipo: 'quantidade', ordem: 3 },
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

test('só puxa onde o nome é texto, e só de lista que dá nome aos itens', () => {
  const ja = puxarProdutos(pedido(), produtos, 'novo');
  expect(puxarProdutos(ja, produtos, 'outro')).toBe(ja);
  const listas = [lista({ id: 'eu', campos: [texto('a')] }), produtos, lista({ id: 'velha', arquivada: true, campos: [texto('a')] }), lista({ id: 'sem', campos: [quantidade()] })];
  expect(servemDeOrigem(listas, 'eu').map((l) => l.id)).toEqual(['produtos']);
});

test('puxar mantém os grupos dos campos que continuam, e troca os que saem no mesmo lugar', () => {
  const doCliente = doModelo('pedidoCliente');
  expect(puxarProdutos(doCliente, produtos, 'novo').agrupamento).toEqual([{ campoId: 'cliente' }, { campoId: 'novo', campoRefId: 'x1' }, { campoId: 'novo', campoRefId: 'x2' }]);
  expect(puxarProdutos(doCliente, { ...produtos, campos: [texto('sabor')] }, 'novo').agrupamento).toEqual([{ campoId: 'cliente' }]);
  const misto = incluirCampo(pedido(), texto('setor'));
  misto.agrupamento.push({ campoId: 'setor' });
  expect(puxarProdutos(misto, produtos, 'novo').agrupamento.map((n) => n.campoRefId ?? n.campoId)).toEqual(['x1', 'x2', 'setor']);
});

// ---------- Agrupar e referência suspensa ----------

test('dá para agrupar por qualquer campo, menos quantidade, e pelos campos da lista puxada', () => {
  const e = est([texto('Local'), quantidade(), ref('p', 'produtos', { nome: 'Produto' }), texto('fora', { removido: true })], { agrupamento: [{ campoId: 'p', campoRefId: 'x1' }] });
  expect(niveisTodos(e, new Map([['produtos', produtos]]))).toEqual([
    { nivel: { campoId: 'Local' }, nome: 'Local' }, { nivel: { campoId: 'p' }, nome: 'Produto' },
    { nivel: { campoId: 'p', campoRefId: 'sabor' }, nome: 'Sabor, de Produtos' }, { nivel: { campoId: 'p', campoRefId: 'x1' }, nome: 'Tipo, de Produtos' }, { nivel: { campoId: 'p', campoRefId: 'x2' }, nome: 'subtipo, de Produtos' },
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
