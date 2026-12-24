// @vitest-environment jsdom
// Duplicar com dados de mentira: só o que é difícil de provocar no navegador. O resto está em tests/e2e/compartilhar.spec.ts.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { EmpresaAtual } from '../../dados/empresa';
import { item, lista, membro } from '../../dominio/exemplos';
import type { Item, Lista } from '../../dominio/tipos';

const banco = vi.hoisted(() => ({
  listas: [] as unknown[], confirmado: true, chegar: (_: unknown[]) => {}, falhar: false, duplicou: [] as unknown[][], foiPara: [] as string[], aparelho: {} as Record<string, unknown>,
}));
vi.mock('../../dados/listas', () => ({
  NOME_MAXIMO: 80, useListas: () => banco.listas, useSituacaoListas: () => ({ confirmado: banco.confirmado, falhou: false }),
  useEspacos: () => [{ id: 's1', nome: 'Loja A', ordem: 1, papeis: {}, criadores: ['ana'], arquivado: false }],
  duplicarLista: (...a: unknown[]) => {
    if (banco.falhar) throw new Error('não deu');
    banco.duplicou.push(a);
    return 'nova';
  },
}));
vi.mock('../../dados/itens', () => ({
  buscarItens: () => new Promise((chegou) => { banco.chegar = chegou; }), itensDoAparelho: async (r: { listaId: string }) => (await banco.aparelho[r.listaId]) ?? new Map(),
}));
vi.mock('../../dados/useItens', () => ({ useItens: () => { throw new Error('duplicar não liga buscas'); } }));
vi.mock('../../dados/pendentes', () => ({ useRecusas: () => [] }));
vi.mock('../../ui/rota', async (original) => ({ ...(await original<object>()), irPara: (c: string) => { banco.foiPara.push(c); } }));
const { Duplicar } = await import('./Duplicar');

const PEDIDO = lista({ nome: 'Pedido', espacoId: 's1', papeis: { ana: 'editor' }, campos: [{ id: 'p', nome: 'Produto', tipo: 'referencia', listaRef: 'p1', listaRefNome: 'Produtos' }] });
const PRODUTOS = lista({ id: 'p1', nome: 'Produtos', papeis: { ana: 'leitor' }, campos: [{ id: 'n', nome: 'Nome', tipo: 'texto' }] });
const eu = membro();
const atual = { empresa: { id: 'e1', nome: 'Sorvetes', criadoPor: 'olga', criadoEm: null }, eu, membros: new Map([[eu.uid, eu]]) } as EmpresaAtual;
const tela = () => <Duplicar id="l1" atual={atual} />;
const abrir = (...listas: Lista[]) => { banco.listas = listas; return render(tela()); };
const duplicar = () => fireEvent.click(screen.getByRole('button', { name: 'Duplicar' }));
const chegam = (itens: Item[]) => act(async () => { banco.chegar(itens); });

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  Object.assign(banco, { confirmado: true, falhar: false, duplicou: [], foiPara: [], aparelho: {} });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

test('sem internet, não promete o acesso para já', () => {
  const rede = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  abrir(PEDIDO, PRODUTOS);
  expect(screen.getByText(/recebe acesso à nova quando a internet voltar\.$/)).toBeTruthy();
  rede.mockReturnValue(true);
  act(() => { window.dispatchEvent(new Event('online')); });
  expect(screen.getByText(/recebe acesso à nova em instantes\.$/)).toBeTruthy();
});

test('enquanto não se sabe quais listas a pessoa vê, avisa que o campo pode faltar, sem impedir', async () => {
  banco.confirmado = false;
  const { rerender } = abrir(PEDIDO);
  expect(screen.getByText(/^O campo Produto pode não ir na cópia/)).toBeTruthy();
  duplicar();
  await chegam([item()]);
  expect(banco.duplicou).toHaveLength(1);
  // Confirmado, o aviso passa a dizer o certo, ou some.
  banco.confirmado = true;
  rerender(tela());
  expect(screen.getByText(/^O campo Produto não vai na cópia/)).toBeTruthy();
  banco.listas = [PEDIDO, PRODUTOS];
  rerender(tela());
  expect(screen.queryByText(/^O campo Produto/)).toBeNull();
});

test('com a outra lista já à vista, não há o que avisar, mesmo antes de confirmar', () => {
  banco.confirmado = false;
  abrir(PEDIDO, PRODUTOS);
  expect(screen.queryByText(/^O campo Produto/)).toBeNull();
});

test('erro ao criar a cópia: a tela diz, e dá para tentar de novo', async () => {
  abrir(PEDIDO, PRODUTOS);
  banco.falhar = true;
  duplicar();
  await chegam([item()]);
  expect(screen.getByText('Não foi possível duplicar, e nada foi criado. Tente de novo.')).toBeTruthy();
  expect(banco.foiPara).toEqual([]);
  banco.falhar = false;
  duplicar();
  expect(screen.getByText('Buscando os itens…')).toBeTruthy();
  await chegam([item()]);
  expect(banco.duplicou).toHaveLength(1);
  expect(banco.foiPara).toEqual(['/lista/nova']);
});

test('nome que não dá para ver é recusado na tela, sem buscar nem copiar', () => {
  abrir(PEDIDO, PRODUTOS);
  fireEvent.change(screen.getByRole('textbox', { name: 'Nome da lista nova' }), { target: { value: ' \u200B' } });
  duplicar();
  expect(screen.getByText('Digite o nome da lista.')).toBeTruthy();
  expect(screen.queryByText('Buscando os itens…')).toBeNull();
});

test('sair da tela durante a busca dos itens cancela a cópia', async () => {
  const { unmount } = abrir(PEDIDO, PRODUTOS);
  duplicar();
  unmount();
  await chegam([item()]);
  expect(banco.duplicou).toEqual([]);
  expect(banco.foiPara).toEqual([]);
});

test('o aviso de recusa usa o nome que o item tem na lista de onde ele vem, se ela já está no aparelho, sem ligar buscas', async () => {
  banco.aparelho = { p1: new Map([['m', item({ id: 'm', valores: { n: 'Morango' } })]]) };
  abrir(PEDIDO, PRODUTOS);
  duplicar();
  const pedido = item({ valores: { p: 'm' } });
  await chegam([pedido]);
  expect((banco.duplicou[0]![3] as (i: Item) => string)(pedido)).toBe('Morango');
});

test('a leitura dos nomes no aparelho não segura a cópia por mais de 1 segundo, e os que já vieram valem', async () => {
  const CAIXAS = lista({ id: 'p2', nome: 'Caixas', papeis: { ana: 'leitor' } });
  const DUAS = { ...PEDIDO, campos: [...PEDIDO.campos, { id: 'c', nome: 'Caixa', tipo: 'referencia', listaRef: 'p2' } as const] };
  banco.aparelho = { p1: new Map([['m', item({ id: 'm', valores: { n: 'Morango' } })]]), p2: new Promise(() => {}) };
  vi.useFakeTimers();
  try {
    abrir(DUAS, PRODUTOS, CAIXAS);
    duplicar();
    const pedido = item({ valores: { p: 'm' } });
    await chegam([pedido]);
    await act(() => vi.advanceTimersByTimeAsync(999));
    expect(banco.duplicou).toEqual([]);
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(banco.foiPara).toEqual(['/lista/nova']);
    expect((banco.duplicou[0]![3] as (i: Item) => string)(pedido)).toBe('Morango');
  } finally { vi.useRealTimers(); }
});

test('com os nomes já lidos, a cópia não espera, e não sobra relógio', async () => {
  vi.useFakeTimers();
  try {
    abrir(PEDIDO, PRODUTOS);
    duplicar();
    await chegam([item()]);
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(banco.duplicou).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  } finally { vi.useRealTimers(); }
});
