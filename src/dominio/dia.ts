// O que todo item tem além das colunas da lista: estrela, etapas e anotação. E o que faz as visões que juntam as listas: o
// prazo, as faixas do Planejado e as sugestões do Meu Dia.
import type { Campo, Item, Lista, Valor } from './tipos';
import { maisDias } from './ver';

// O "#" não aparece em nenhum `id` de campo: nada disto se confunde com uma coluna.
export const IMPORTANTE = '#importante';
export const NOTA = '#nota';
const ETAPA = '#etapa';
export const ehEtapa = (chave: string) => chave.startsWith(ETAPA);

type Com = Pick<Item, 'valores'>;
export const importante = (i: Com): boolean => i.valores[IMPORTANTE] === true;
export const notaDe = (i: Com): string => { const n = i.valores[NOTA]; return typeof n === 'string' ? n : ''; };

export interface Etapa { chave: string; texto: string; feita: boolean }
/** Cada etapa é um valor próprio do item: duas pessoas mexendo em etapas diferentes não apagam o que a outra fez. */
export const lerEtapa = (v: Valor | undefined): Omit<Etapa, 'chave'> | null =>
  typeof v === 'string' && /^[01]\|/.test(v) ? { feita: v[0] === '1', texto: v.slice(2) } : null;
export const gravarEtapa = (e: Omit<Etapa, 'chave'>): string => `${e.feita ? 1 : 0}|${e.texto}`;
/** Na ordem em que foram escritas: a chave começa pela hora. */
export const etapasDe = (i: Com): Etapa[] =>
  Object.keys(i.valores).filter(ehEtapa).sort().flatMap((chave) => { const e = lerEtapa(i.valores[chave]); return e ? [{ chave, ...e }] : []; });
export const novaEtapa = (agora = Date.now(), acaso = Math.random()): string => ETAPA + agora.toString(36) + Math.floor(acaso * 36 ** 3).toString(36).padStart(3, '0');

/** Estrela, etapas e anotação, para quando o item muda de lista. `reabrir`: numa cópia, nenhuma etapa está feita. */
export const extrasDe = (i: Com, reabrir = false): Record<string, Valor> => Object.fromEntries(
  Object.entries(i.valores).filter(([k, v]) => (k === IMPORTANTE || k === NOTA || ehEtapa(k)) && v !== null && v !== undefined)
    .map(([k, v]) => { const e = reabrir && ehEtapa(k) ? lerEtapa(v) : null; return [k, e ? gravarEtapa({ ...e, feita: false }) : v]; }),
);

// ---------- Prazo ----------

/** A coluna que vale como prazo: a do calendário da lista ou a primeira data. */
export function campoPrazo(lista: Pick<Lista, 'campos' | 'jeito'>): Campo | undefined {
  const datas = lista.campos.filter((c) => c.tipo === 'data' && !c.removido);
  return datas.find((c) => c.id === lista.jeito?.dia) ?? datas.sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))[0];
}
export function prazoDe(i: Com, lista: Pick<Lista, 'campos' | 'jeito'>): string | null {
  const c = campoPrazo(lista);
  const v = c && i.valores[c.id];
  return typeof v === 'string' && v ? v : null;
}

export type Faixa = 'atrasado' | 'hoje' | 'amanha' | 'semana' | 'depois';
export const FAIXAS: { id: Faixa; nome: string }[] = [
  { id: 'atrasado', nome: 'Atrasado' }, { id: 'hoje', nome: 'Hoje' }, { id: 'amanha', nome: 'Amanhã' }, { id: 'semana', nome: 'Próximos dias' }, { id: 'depois', nome: 'Mais para a frente' },
];
export const faixaDe = (dia: string, hoje: string): Faixa =>
  dia < hoje ? 'atrasado' : dia === hoje ? 'hoje' : dia === maisDias(hoje, 1) ? 'amanha' : dia <= maisDias(hoje, 7) ? 'semana' : 'depois';
/** O prazo de quem é solto na faixa. No atrasado não se põe nada. */
export const diaDaFaixa = (f: Faixa, hoje: string): string | null =>
  f === 'hoje' ? hoje : f === 'amanha' ? maisDias(hoje, 1) : f === 'semana' ? maisDias(hoje, 3) : f === 'depois' ? maisDias(hoje, 14) : null;

const emDias = (de: string, ate: string) => Math.round((Date.parse(`${ate}T12:00:00`) - Date.parse(`${de}T12:00:00`)) / 86_400_000);
const haDias = (n: number) => (n === 1 ? 'há 1 dia' : `há ${n} dias`);

// ---------- Sugestões do Meu Dia ----------

export interface Sugestao { peso: number; motivo: string }
/** Por que este item merece estar no dia de hoje, ou nulo. Quanto menor o `peso`, mais em cima. */
export function sugerir(i: Pick<Item, 'valores' | 'dataPedido'>, lista: Pick<Lista, 'campos' | 'jeito'>, { hoje, eu, ficouDe }: { hoje: string; eu: string; ficouDe?: string | undefined }): Sugestao | null {
  if (lista.jeito?.semBaixa) return null;
  const prazo = prazoDe(i, lista);
  const atraso = prazo ? emDias(prazo, hoje) : -1;
  if (ficouDe && ficouDe < hoje) return { peso: 0, motivo: ficouDe === maisDias(hoje, -1) ? 'Ficou de ontem' : `Ficou no seu dia ${haDias(emDias(ficouDe, hoje))}` };
  if (atraso > 0) return { peso: 1, motivo: `Atrasado ${haDias(atraso)}` };
  if (atraso === 0) return { peso: 2, motivo: 'Para hoje' };
  if (importante(i)) return { peso: 3, motivo: 'Importante' };
  if (lista.campos.some((c) => c.tipo === 'pessoa' && !c.removido && i.valores[c.id] === eu)) return { peso: 4, motivo: 'Para você' };
  // Sem prazo nenhum, o que envelhece é fácil de esquecer.
  const espera = prazo || !i.dataPedido ? 0 : emDias(i.dataPedido, hoje);
  return espera >= 7 ? { peso: 5, motivo: `Esperando ${haDias(espera)}` } : null;
}
