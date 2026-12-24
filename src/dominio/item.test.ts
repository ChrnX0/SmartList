import { describe, expect, it } from 'vitest';
import { hora, historico, item, lista } from './exemplos';
import { concluidoPeloServidor, horaDaConclusao, horaExibida, podeDesfazer, situacao, tituloItem } from './item';
import type { Campo } from './tipos';

describe('situacao', () => {
  it('calcula restante, excedente e conclusão', () => {
    expect(situacao(item({ pedida: 6000, baixada: 2000 }))).toEqual({ restante: 4000, excedente: 0, concluido: false });
    expect(situacao(item({ pedida: 6000, baixada: 8000 }))).toEqual({ restante: 0, excedente: 2000, concluido: true });
    expect(situacao(item({ pedida: 1000, baixada: 1000 }))).toEqual({ restante: 0, excedente: 0, concluido: true });
  });
});

describe('horaDaConclusao', () => {
  const [antiga, restaurou, baixa] = ['2026-12-20T10:00:00Z', '2026-12-21T10:00:00Z', '2026-12-22T10:00:00Z'].map(hora) as [ReturnType<typeof hora>, ReturnType<typeof hora>, ReturnType<typeof hora>];
  const i = item({ ultimo: { ...item().ultimo, em: baixa } });
  it('vale a data do servidor; sem ela, a da última mudança', () => {
    expect(horaDaConclusao({ ...i, concluidoEm: antiga })).toBe(antiga);
    expect(horaDaConclusao(i)).toBe(baixa);
  });
  it('restaurado e concluído de novo: a data antiga não vale mais, mesmo antes de o servidor trocá-la', () => {
    const deNovo = { ...i, concluidoEm: antiga, restauradoEm: restaurou };
    expect(horaDaConclusao(deNovo)).toBe(baixa);
    expect([deNovo, i, { ...deNovo, concluidoEm: baixa }].map(concluidoPeloServidor)).toEqual([false, false, true]);
  });
});

describe('horaExibida', () => {
  const certa = '2026-12-22T10:00:00Z';
  const adiantada = '2026-12-22T13:00:00Z';

  it('usa a hora do servidor quando o aparelho está adiantado', () => {
    const h = { em: hora(adiantada), registradoEm: hora(certa) };
    expect(horaExibida(h)).toEqual(new Date(certa));
  });

  it('usa a hora do aparelho quando a baixa só foi enviada depois', () => {
    const h = { em: hora(certa), registradoEm: hora(adiantada) };
    expect(horaExibida(h)).toEqual(new Date(certa));
  });

  it('usa a hora do aparelho enquanto está offline', () => {
    expect(horaExibida({ em: hora(certa), registradoEm: null })).toEqual(new Date(certa));
  });
});

describe('podeDesfazer', () => {
  const nenhuma = new Set<string>();

  it('papel baixa desfaz só a própria', () => {
    expect(podeDesfazer(historico(), item(), 'ana', 'baixa', nenhuma)).toBe(true);
    expect(podeDesfazer(historico(), item(), 'bia', 'baixa', nenhuma)).toBe(false);
  });

  it('editor e organizador desfazem qualquer uma; leitor, nenhuma', () => {
    expect(podeDesfazer(historico(), item(), 'bia', 'editor', nenhuma)).toBe(true);
    expect(podeDesfazer(historico(), item(), 'bia', 'organizador', nenhuma)).toBe(true);
    expect(podeDesfazer(historico(), item(), 'ana', 'leitor', nenhuma)).toBe(false);
  });

  it('só desfaz baixa', () => {
    for (const tipo of ['criacao', 'estorno', 'restauracao', 'edicao', 'exclusao', 'recuperacao'] as const) {
      expect(podeDesfazer(historico({ tipo }), item(), 'ana', 'organizador', nenhuma), tipo).toBe(false);
    }
  });

  it('não desfaz duas vezes', () => {
    expect(podeDesfazer(historico(), item(), 'ana', 'organizador', new Set(['h1']))).toBe(false);
  });

  it('não desfaz baixa anterior à restauração', () => {
    const restaurado = item({ restauradoEm: hora('2026-12-22T11:00:00Z') });
    expect(podeDesfazer(historico(), restaurado, 'ana', 'organizador', nenhuma)).toBe(false);
    const depois = historico({ registradoEm: hora('2026-12-22T11:00:01Z') });
    expect(podeDesfazer(depois, restaurado, 'ana', 'organizador', nenhuma)).toBe(true);
  });

  it('baixa ainda não enviada conta como posterior à restauração', () => {
    const restaurado = item({ restauradoEm: hora('2026-12-22T11:00:00Z') });
    expect(podeDesfazer(historico({ registradoEm: null }), restaurado, 'ana', 'baixa', nenhuma)).toBe(true);
  });
});

describe('podeDesfazer com restauração ainda não enviada', () => {
  const restaurando = item({ ultimo: { id: 'r1', tipo: 'restauracao', uid: 'ana', em: hora('2026-12-22T11:00:00Z') } });

  it('não desfaz baixa já sincronizada nem baixa pendente', () => {
    expect(podeDesfazer(historico(), restaurando, 'ana', 'organizador', new Set())).toBe(false);
    expect(podeDesfazer(historico({ registradoEm: null }), restaurando, 'ana', 'baixa', new Set())).toBe(false);
  });
});

describe('tituloItem', () => {
  const campos: Campo[] = [
    { id: 'tipo', nome: 'Tipo', tipo: 'escolha' },
    { id: 'velho', nome: 'Velho', tipo: 'texto', removido: true },
    { id: 'produto', nome: 'Produto', tipo: 'texto' },
  ];
  const valores = { tipo: 'Picolé', velho: 'Antigo', produto: 'Morango' };

  it('usa o primeiro campo de texto não removido', () => {
    expect(tituloItem(item({ valores }), lista({ campos }), new Map(), new Map())).toBe('Morango');
  });

  it('vazio vira "Sem nome"', () => {
    expect(tituloItem(item({ valores: { produto: '  ' } }), lista({ campos }), new Map(), new Map())).toBe('Sem nome');
    expect(tituloItem(item(), lista(), new Map(), new Map())).toBe('Sem nome');
  });

  const pedido = lista({ campos: [{ id: 'sabor', nome: 'Sabor', tipo: 'referencia', listaRef: 'produtos' }] });
  const produtos = lista({ id: 'produtos', campos });
  const comum = item({ valores: { sabor: 'p1' } });

  it('usa o nome do item referenciado', () => {
    const refs = new Map([['produtos', new Map([['p1', item({ id: 'p1', valores })]])]]);
    expect(tituloItem(comum, pedido, refs, new Map([['produtos', produtos]]))).toBe('Morango');
  });

  it('sem a lista referenciada vira "Sem nome", sem adivinhar', () => {
    const um = new Map([['produtos', new Map([['p1', item({ valores: { tipo: 'Picolé' } })]])]]);
    expect(tituloItem(comum, pedido, um, new Map())).toBe('Sem nome');
  });

  it('referência que não existe vira "Sem nome"', () => {
    expect(tituloItem(comum, pedido, new Map(), new Map([['produtos', produtos]]))).toBe('Sem nome');
  });
});
