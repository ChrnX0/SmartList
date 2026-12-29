import { describe, expect, it } from 'vitest';
import { MODELOS } from './modelos';

const descrever = (m: (typeof MODELOS)[keyof typeof MODELOS]) => ({
  campos: m.campos.map((c) => `${c.nome}:${c.tipo}`),
  agrupamento: m.agrupamento.map((n) => m.campos.find((c) => c.id === n.campoId)?.nome),
  unidades: m.unidades,
});

describe('MODELOS', () => {
  it('tem o conteúdo combinado', () => {
    expect(descrever(MODELOS.pedidoLoja)).toEqual({
      campos: ['Produto:texto', 'Tipo:escolha', 'Subtipo:escolha', 'Quantidade:quantidade'],
      agrupamento: ['Tipo', 'Subtipo'],
      unidades: ['unidade', 'caixa A', 'caixa B'],
    });
    expect(descrever(MODELOS.compras)).toEqual({
      campos: ['Insumo:texto', 'Categoria:escolha', 'Fornecedor:texto', 'Quantidade:quantidade'],
      agrupamento: ['Categoria'],
      unidades: ['unidade', 'kg', 'caixa', 'pacote'],
    });
    expect(descrever(MODELOS.manutencao)).toEqual({
      campos: ['Serviço:texto', 'Local:escolha', 'Prioridade:escolha', 'Responsável:pessoa'],
      agrupamento: ['Local'],
      unidades: [],
    });
    expect(descrever(MODELOS.pedidoCliente)).toEqual({
      campos: ['Produto:texto', 'Cliente:texto', 'Entrega:data', 'Quantidade:quantidade'],
      agrupamento: ['Cliente'],
      unidades: ['unidade', 'caixa A', 'caixa B'],
    });
  });

  it('só Prioridade e Situação vêm com opções', () => {
    for (const m of Object.values(MODELOS)) {
      for (const c of m.campos.filter((c) => c.tipo === 'escolha')) {
        expect(c.opcoes).toEqual(c.nome === 'Prioridade' ? ['Alta', 'Média', 'Baixa'] : c.nome === 'Situação' ? ['A fazer', 'Fazendo', 'Esperando'] : []);
      }
    }
  });

  it('tem no máximo um campo de quantidade, coerente com temQuantidade', () => {
    for (const m of Object.values(MODELOS)) {
      expect(m.campos.filter((c) => c.tipo === 'quantidade')).toHaveLength(m.temQuantidade ? 1 : 0);
    }
    expect(MODELOS.manutencao.temQuantidade).toBe(false);
  });

  it('tem ids únicos e legíveis, e agrupa só por campo existente', () => {
    for (const m of Object.values(MODELOS)) {
      const ids = m.campos.map((c) => c.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ids) expect(id).toMatch(/^[a-z]+$/);
      for (const n of m.agrupamento) expect(ids).toContain(n.campoId);
    }
  });

  it('não compartilha objetos de campo entre modelos', () => {
    const todos = Object.values(MODELOS).flatMap((m) => m.campos);
    expect(new Set(todos).size).toBe(todos.length);
  });

  it('é somente leitura no tipo (conferido por "npm run tipos")', () => {
    const naoExecutar = () => {
      // @ts-expect-error: não troca um modelo
      MODELOS.compras = MODELOS.manutencao;
      // @ts-expect-error: não acrescenta campo
      MODELOS.compras.campos.push(MODELOS.compras.campos[0]!);
      // @ts-expect-error: não renomeia campo
      MODELOS.compras.campos[0]!.nome = 'x';
      // @ts-expect-error: não acrescenta opção
      MODELOS.manutencao.campos[2]!.opcoes!.push('x');
    };
    expect(naoExecutar).toBeTypeOf('function');
  });
});
