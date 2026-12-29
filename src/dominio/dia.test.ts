import { expect, test } from 'vitest';
import { campoPrazo, diaDaFaixa, etapasDe, extrasDe, faixaDe, FAIXAS, gravarEtapa, IMPORTANTE, importante, NOTA, notaDe, novaEtapa, prazoDe, sugerir } from './dia';
import type { Campo } from './tipos';

const HOJE = '2026-12-29';
const campos: Campo[] = [
  { id: 'n', nome: 'Nome', tipo: 'texto' }, { id: 'velha', nome: 'Velha', tipo: 'data', removido: true },
  { id: 'fim', nome: 'Fim', tipo: 'data', ordem: 3 }, { id: 'ini', nome: 'Início', tipo: 'data', ordem: 2 }, { id: 'quem', nome: 'Quem', tipo: 'pessoa' },
];
const L = { campos };
const i = (valores: Record<string, string | number | boolean | null>, dataPedido = HOJE) => ({ valores, dataPedido });

const AGORA = Date.UTC(2026, 11, 29);
test('as etapas saem na ordem em que foram escritas, sem as apagadas', () => {
  const [a, b, c] = [novaEtapa(AGORA, 0.9), novaEtapa(AGORA + 1_000, 0.1), novaEtapa(AGORA + 2_000, 0)];
  const item = i({ [c]: '0|três', [b]: null, [a]: '1|um | dois', n: '0|não é etapa' });
  expect(etapasDe(item)).toEqual([{ chave: a, texto: 'um | dois', feita: true }, { chave: c, texto: 'três', feita: false }]);
  expect(gravarEtapa({ texto: 'x', feita: true })).toBe('1|x');
});

test('estrela, etapas e nota vão junto quando o item muda de lista; na cópia as etapas reabrem', () => {
  const e = novaEtapa(5);
  const item = i({ n: 'Pão', [IMPORTANTE]: true, [NOTA]: 'ligar antes', [e]: '1|separar', '#lugar': 3 });
  expect(importante(item)).toBe(true);
  expect(notaDe(item)).toBe('ligar antes');
  expect(extrasDe(item)).toEqual({ [IMPORTANTE]: true, [NOTA]: 'ligar antes', [e]: '1|separar' });
  expect(extrasDe(item, true)[e]).toBe('0|separar');
});

test('o prazo é a coluna do calendário ou a primeira data que ainda existe', () => {
  expect(campoPrazo(L)?.id).toBe('ini');
  expect(campoPrazo({ campos, jeito: { dia: 'fim' } })?.id).toBe('fim');
  expect(campoPrazo({ campos, jeito: { dia: 'velha' } })?.id).toBe('ini');
  expect(prazoDe(i({ ini: null }), L)).toBeNull();
});

test('cada dia cai numa faixa, e soltar numa faixa dá um dia que é dela', () => {
  expect(['2026-12-28', HOJE, '2026-12-30', '2027-01-05', '2027-01-06'].map((d) => faixaDe(d, HOJE))).toEqual(['atrasado', 'hoje', 'amanha', 'semana', 'depois']);
  for (const { id } of FAIXAS) { const d = diaDaFaixa(id, HOJE); if (d) expect(faixaDe(d, HOJE)).toBe(id); else expect(id).toBe('atrasado'); }
});

test('sugere pelo motivo mais forte, e só o que tem motivo', () => {
  const s = (v: Parameters<typeof i>[0], ficouDe?: string, pedido?: string) => sugerir(i(v, pedido), L, { hoje: HOJE, eu: 'ana', ficouDe })?.motivo;
  expect(s({ ini: '2026-12-20', [IMPORTANTE]: true }, '2026-12-28')).toBe('Ficou de ontem');
  expect(s({}, '2026-12-26')).toBe('Ficou no seu dia há 3 dias');
  expect(s({ ini: '2026-12-28' })).toBe('Atrasado há 1 dia');
  expect(s({ ini: HOJE })).toBe('Para hoje');
  expect(s({ ini: '2027-02-01', [IMPORTANTE]: true })).toBe('Importante');
  expect(s({ quem: 'ana' })).toBe('Para você');
  expect(s({}, undefined, '2026-12-19')).toBe('Esperando há 10 dias');
  expect(s({ ini: '2027-02-01' }, undefined, '2026-12-01')).toBeUndefined();
  expect(s({})).toBeUndefined();
  expect(sugerir(i({ [IMPORTANTE]: true }), { campos, jeito: { semBaixa: true } }, { hoje: HOJE, eu: 'ana' })).toBeNull();
});
