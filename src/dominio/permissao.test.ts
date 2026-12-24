import { describe, expect, it, test } from 'vitest';
import { lista, membro } from './exemplos';
import { mudancaDeAcesso, papelNaLista, podeApagarVisao, podeArquivar, podeDuplicar, podeMudarVisao, puxadasSemPapel } from './permissao';
import type { Espaco, Lista, Papel } from './tipos';

describe('papelNaLista', () => {
  it('organizador vence', () => {
    expect(papelNaLista(lista({ papeis: { ana: 'leitor' } }), membro({ organizador: true }))).toBe('organizador');
  });

  it('usa o maior entre o acesso direto e o do espaço', () => {
    expect(papelNaLista(lista({ papeis: { ana: 'leitor' }, papeisEspaco: { ana: 'baixa' } }), membro())).toBe('baixa');
    expect(papelNaLista(lista({ papeis: { ana: 'editor' }, papeisEspaco: { ana: 'baixa' } }), membro())).toBe('editor');
    expect(papelNaLista(lista({ papeis: { ana: 'baixa' } }), membro())).toBe('baixa');
    expect(papelNaLista(lista({ papeisEspaco: { ana: 'leitor' } }), membro())).toBe('leitor');
  });

  it('sem acesso é nulo', () => {
    expect(papelNaLista(lista({ papeis: { bia: 'editor' } }), membro())).toBeNull();
  });
});

const espaco = (mais: Partial<Espaco> = {}): Espaco => ({ id: 's1', nome: 'Loja A', ordem: 1, papeis: {}, criadores: [], arquivado: false, ...mais });
const bia = membro({ id: 'bia', uid: 'bia' });
const olga = membro({ id: 'olga', uid: 'olga', organizador: true });

test('duplicar: quem organiza, ou quem cria em espaço que não está arquivado', () => {
  expect(podeDuplicar(undefined, olga)).toBe(true);
  expect(podeDuplicar(undefined, bia)).toBe(false);
  expect(podeDuplicar(espaco({ papeis: { bia: 'editor' } }), bia)).toBe(false);
  expect(podeDuplicar(espaco({ criadores: ['bia'] }), bia)).toBe(true);
  expect(podeDuplicar(espaco({ criadores: ['bia'], arquivado: true }), bia)).toBe(false);
});

test('arquivar: quem organiza, ou quem criou e ainda tem acesso', () => {
  expect(podeArquivar(lista({ criadoPor: 'ana' }), olga)).toBe(true);
  expect(podeArquivar(lista({ criadoPor: 'bia', leitores: ['bia'] }), bia)).toBe(true);
  expect(podeArquivar(lista({ criadoPor: 'bia', leitores: [] }), bia)).toBe(false);
  expect(podeArquivar(lista({ criadoPor: 'ana', leitores: ['bia'], papeis: { bia: 'editor' } }), bia)).toBe(false);
});

test('mudar de espaço: quem passa a ver, quem deixa de ver e quem fica com outro papel', () => {
  const pessoas = ['ana', 'bia', 'caio', 'duda', 'eva', 'leo'].map((uid) => membro({ id: uid, uid, nome: uid }));
  const antes = { ana: 'editor', bia: 'editor', duda: 'leitor', eva: 'leitor', olga: 'leitor', saiu: 'leitor' } as const;
  const depois = { bia: 'leitor', caio: 'baixa', eva: 'leitor', leo: 'leitor', olga: 'editor' } as const;
  // Duda tem papel direto: continua. Leo já lia direto, e o novo espaço não muda nada. Olga organiza.
  const l = lista({ papeis: { duda: 'editor', leo: 'baixa' }, papeisEspaco: antes });
  const { ganham, perdem, trocam } = mudancaDeAcesso(l, antes, depois, [...pessoas, olga]);
  expect(ganham.map((x) => [x.membro.uid, x.papel])).toEqual([['caio', 'baixa']]);
  expect(perdem.map((m) => m.uid)).toEqual(['ana']);
  expect(trocam.map((x) => [x.membro.uid, x.antes, x.papel])).toEqual([['bia', 'editor', 'leitor']]);
  expect(mudancaDeAcesso(l, antes, antes, pessoas)).toEqual({ ganham: [], perdem: [], trocam: [] });
});

describe('listas puxadas em que a pessoa não tem papel', () => {
  const puxa = (id: string, listaRef: string, nome = 'Produto', mais: Partial<Lista> = {}) =>
    lista({ id, espacoId: 's1', campos: [{ id: `c-${id}`, nome, tipo: 'referencia', listaRef }], ...mais });
  const produtos = (mais: Partial<Lista> = {}) => lista({ id: 'p', nome: 'Produtos', espacoId: 's2', ...mais });
  const achar = (listas: Lista[], papelNoEspaco: Papel | null = null) => puxadasSemPapel('s1', listas, bia, papelNoEspaco).map((x) => [x.lista.nome, x.campos]);

  test('uma vez só por lista, com o nome de cada campo', () => {
    expect(achar([puxa('a', 'p'), puxa('b', 'p'), puxa('c', 'p', 'Sabor'), produtos()])).toEqual([['Produtos', ['Produto', 'Sabor']]]);
  });
  test('ler só por referência não conta; papel direto ou pelo espaço dela, sim', () => {
    expect(achar([puxa('a', 'p'), produtos({ leitoresRef: ['bia'] })])).toHaveLength(1);
    expect(achar([puxa('a', 'p'), produtos({ papeis: { bia: 'leitor' } })])).toEqual([]);
    expect(achar([puxa('a', 'p'), produtos({ papeisEspaco: { bia: 'baixa' } })])).toEqual([]);
  });
  test('no mesmo espaço, vale o papel que está sendo escolhido agora, não o de antes', () => {
    const daqui = [puxa('a', 'p'), produtos({ espacoId: 's1', papeisEspaco: { bia: 'editor' } })];
    expect(achar(daqui, 'leitor')).toEqual([]);
    expect(achar(daqui, null)).toHaveLength(1);
  });
  test('campo removido, lista arquivada, lista de outro espaço e destino que não existe não pedem nada', () => {
    expect(achar([puxa('a', 'p', 'Produto', { arquivada: true }), puxa('b', 'p', 'Produto', { espacoId: 's3' }), puxa('c', 'sumida'),
      puxa('d', 'p', 'Produto', { campos: [{ id: 'x', nome: 'Produto', tipo: 'referencia', listaRef: 'p', removido: true }] }), produtos()])).toEqual([]);
  });
});

test('visões: cada um cuida da sua, e quem organiza, também das da equipe', () => {
  const v = (dono: string, equipe: boolean) => ({ id: 'v', nome: 'V', dono, equipe, ver: { so: {}, ordem: null, esconde: [], grupos: null } });
  const [ana, olga] = [membro(), membro({ uid: 'olga', organizador: true })];
  // [quem, visão, edita a lista, muda, apaga]
  for (const [eu, visao, edita, muda, apaga] of [
    [ana, v('ana', false), false, true, true], [ana, v('ana', true), true, true, true], [ana, v('ana', true), false, false, true],
    [ana, v('bia', true), true, false, false], [olga, v('bia', true), true, true, true], [olga, v('bia', false), true, false, false],
  ] as const) expect([podeMudarVisao(visao, eu, edita), podeApagarVisao(visao, eu)]).toEqual([muda, apaga]);
});
