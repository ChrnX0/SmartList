import { describe, expect, test } from 'vitest';
import { avisoRepetido, juntarAvisos, recebeAvisos, type DadosAviso } from './avisos';

const novo = (id: string, mais: Partial<DadosAviso> = {}): DadosAviso =>
  ({ para: 'bia', empresaId: 'e1', listaId: 'l1', histId: id, titulo: 'Pedido · Loja A', corpo: `Ana incluiu ${id}`, ...mais });

test('quem recebe: quem tem papel, a não ser que desligue; quem organiza sem papel, só se pedir', () => {
  const lista = { id: 'l1', papeis: { bia: 'editor' as const }, papeisEspaco: { caio: 'leitor' as const } };
  const recebe = (uid: string, organizador = false, avisos = {}) => recebeAvisos(lista, { uid, organizador, avisos });
  expect([recebe('bia'), recebe('caio'), recebe('dora'), recebe('olga', true)]).toEqual([true, true, false, false]);
  expect([recebe('bia', false, { l1: false }), recebe('dora', false, { l1: true }), recebe('olga', true, { l1: true })]).toEqual([false, false, true]);
});

describe('juntar avisos da mesma lista', () => {
  test('o primeiro mostra o que houve', () => {
    expect(juntarAvisos(null, novo('uva'))).toMatchObject({ titulo: 'Pedido · Loja A', corpo: 'Ana incluiu uva', dados: { listaId: 'l1', ids: ['uva'] } });
  });
  test('os seguintes contam, com o mais novo embaixo', () => {
    const um = juntarAvisos(null, novo('uva'));
    const dois = juntarAvisos(um.dados, novo('coco'));
    expect(dois).toMatchObject({ titulo: '2 novidades em Pedido · Loja A', corpo: 'Ana incluiu coco' });
    expect(juntarAvisos(dois.dados, novo('kiwi')).titulo).toBe('3 novidades em Pedido · Loja A');
  });
  test('não soma com o aviso de outra pessoa', () => {
    const um = juntarAvisos(null, novo('uva', { para: 'ana' }));
    expect(juntarAvisos(um.dados, novo('coco')).titulo).toBe('Pedido · Loja A');
  });
  test('o mesmo registro é repetido; em outra lista, não', () => {
    expect(avisoRepetido(['l1/uva'], novo('uva'))).toBe(true);
    expect(avisoRepetido(['l2/uva'], novo('uva'))).toBe(false);
    expect(avisoRepetido(null, novo('uva'))).toBe(false);
  });
});
