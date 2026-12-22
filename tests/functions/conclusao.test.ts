import { describe, expect, test } from 'vitest';
import { Timestamp } from '../../servidor/src/banco';
import { recalcularConclusao } from '../../servidor/src/conclusao';
import { direto as db, gravadoEm, item, lista, novaEmpresa, type Empresa } from './apoio';

const agora = new Date('2026-12-22T15:00:00Z');
const as = (hora: string) => Timestamp.fromDate(new Date(hora));
const cedo = as('2026-12-22T14:00:00Z');
const ultimo = (em: unknown, tipo = 'baixa') => ({ id: 'h1', tipo, uid: 'ana', em });

async function preparar(itens: Record<string, object>): Promise<Empresa & { rodar: (i?: string, quando?: Date) => Promise<void> }> {
  const e = await novaEmpresa(db);
  await e.gravar('listas/l1', lista());
  for (const [id, mais] of Object.entries(itens)) await e.gravar(`listas/l1/itens/${id}`, item(mais));
  return { ...e, rodar: (itemId = 'i1', quando = agora) => recalcularConclusao(db, { empresaId: e.id, listaId: 'l1', itemId }, quando) };
}

describe('conclusão do item', () => {
  test('total ou com excedente conclui na hora do aparelho; parcial, não', async () => {
    const e = await preparar({ i1: { baixada: 6000, ultimo: ultimo(cedo) }, i2: { baixada: 7000, ultimo: ultimo(cedo) }, i3: { baixada: 5999, ultimo: ultimo(cedo) } });
    for (const i of ['i1', 'i2', 'i3']) await e.rodar(i);
    expect((await e.ler('listas/l1/itens/i1')).concluidoEm).toEqual(cedo);
    expect((await e.ler('listas/l1/itens/i2')).concluidoEm).toEqual(cedo);
    expect((await e.ler('listas/l1/itens/i3')).concluidoEm).toBeNull();
    expect((await e.ler('listas/l1')).concluidaEm).toBeNull();
  });

  test('relógio adiantado usa agora; muito atrasado vale como está; hora que não é hora usa agora', async () => {
    const antiga = as('1999-01-01T00:00:00Z');
    const casos = { i1: [as('2099-01-01T00:00:00Z'), Timestamp.fromDate(agora)], i2: [antiga, antiga], i3: ['ontem', Timestamp.fromDate(agora)] } as const;
    const e = await preparar(Object.fromEntries(Object.entries(casos).map(([i, [em]]) => [i, { baixada: 6000, ultimo: ultimo(em) }])));
    for (const [i, [, esperado]] of Object.entries(casos)) {
      await e.rodar(i);
      expect((await e.ler(`listas/l1/itens/${i}`)).concluidoEm).toEqual(esperado);
    }
  });

  test('restaurar ou aumentar o pedido volta a nulo', async () => {
    const e = await preparar({ i1: { baixada: 6000, ultimo: ultimo(cedo) } });
    await e.rodar();
    await e.mudar('listas/l1/itens/i1', { baixada: 0, restauradoEm: as('2026-12-22T14:30:00Z'), ultimo: ultimo(cedo, 'restauracao') });
    await e.rodar();
    expect((await e.ler('listas/l1/itens/i1')).concluidoEm).toBeNull();
    await e.mudar('listas/l1/itens/i1', { baixada: 6000, ultimo: ultimo(as('2026-12-22T14:40:00Z')) });
    await e.rodar();
    await e.mudar('listas/l1/itens/i1', { pedida: 8000 });
    await e.rodar();
    expect(await e.ler('listas/l1/itens/i1')).toMatchObject({ concluidoEm: null });
    expect((await e.ler('listas/l1')).concluidaEm).toBeNull();
  });

  test('restaurado e concluído de novo antes de o servidor ver: a data é a nova', async () => {
    const segunda = as('2026-12-22T14:40:00Z');
    const e = await preparar({ i1: { baixada: 6000, concluidoEm: cedo, restauradoEm: as('2026-12-22T14:30:00Z'), ultimo: ultimo(segunda) } });
    await e.rodar();
    expect((await e.ler('listas/l1/itens/i1')).concluidoEm).toEqual(segunda);
  });

  test('baixa a mais em item concluído não muda a data, e repetir não grava', async () => {
    const e = await preparar({ i1: { baixada: 6000, ultimo: ultimo(cedo) } });
    await e.rodar();
    await e.mudar('listas/l1/itens/i1', { baixada: 9000, ultimo: ultimo(as('2026-12-22T14:50:00Z')) });
    const horas = () => Promise.all(['listas/l1', 'listas/l1/itens/i1'].map((c) => gravadoEm(db, `${e.caminho}/${c}`)));
    const antes = await horas();
    await e.rodar();
    await e.rodar('i1', new Date('2026-12-23T00:00:00Z'));
    expect(await horas()).toEqual(antes);
    expect((await e.ler('listas/l1/itens/i1')).concluidoEm).toEqual(cedo);
  });

  test('números estranhos não concluem nem derrubam', async () => {
    const e = await preparar({ i1: { pedida: 'x', baixada: 6000 }, i2: { pedida: 0, baixada: 0 }, i3: { baixada: Number.NaN, ultimo: null } });
    for (const i of ['i1', 'i2', 'i3', 'sumido']) {
      await e.rodar(i);
      expect((await e.ler(`listas/l1/itens/${i}`)).concluidoEm ?? null).toBeNull();
    }
    await recalcularConclusao(db, { empresaId: e.id, listaId: 'sumida', itemId: 'i1' }, agora);
  });
});

describe('conclusão da lista', () => {
  test('conclui com o último item, na data da última conclusão, e restaurar apaga', async () => {
    const tarde = as('2026-12-22T14:45:00Z');
    const e = await preparar({ i1: { baixada: 6000, ultimo: ultimo(tarde) }, i2: { ultimo: ultimo(cedo) }, fora: { excluidoEm: cedo } });
    await e.rodar('i1');
    expect((await e.ler('listas/l1')).concluidaEm).toBeNull();
    await e.mudar('listas/l1/itens/i2', { baixada: 6000 });
    await e.rodar('i2');
    expect((await e.ler('listas/l1')).concluidaEm).toEqual(tarde);
    await e.mudar('listas/l1/itens/i2', { baixada: 0, restauradoEm: tarde });
    await e.rodar('i2');
    expect((await e.ler('listas/l1')).concluidaEm).toBeNull();
  });

  test('item novo reabre; excluir o único aberto conclui; só com excluídos não conclui', async () => {
    const e = await preparar({ i1: { baixada: 6000, ultimo: ultimo(cedo) } });
    await e.rodar();
    expect((await e.ler('listas/l1')).concluidaEm).toEqual(cedo);
    await e.gravar('listas/l1/itens/i2', item());
    await e.rodar('i2');
    expect((await e.ler('listas/l1')).concluidaEm).toBeNull();
    await e.mudar('listas/l1/itens/i2', { excluidoEm: cedo });
    await e.rodar('i2');
    expect((await e.ler('listas/l1')).concluidaEm).toEqual(cedo);
    await e.mudar('listas/l1/itens/i1', { excluidoEm: cedo });
    await e.rodar('i1');
    expect((await e.ler('listas/l1')).concluidaEm).toBeNull();
  });

  test('dois últimos itens concluídos ao mesmo tempo concluem a lista', async () => {
    const e = await preparar({ i1: { baixada: 6000, ultimo: ultimo(cedo) }, i2: { baixada: 6000, ultimo: ultimo(cedo) } });
    await Promise.all([e.rodar('i1'), e.rodar('i2')]);
    expect((await e.ler('listas/l1')).concluidaEm).toEqual(cedo);
  }, 60_000);
});
