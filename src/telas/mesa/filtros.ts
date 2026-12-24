// O que dá para tocar no Filtrar: por campo, cada marca com o nome que a pessoa lê.
import type { Campo } from '../../dominio/tipos';
import { corDaOpcao } from '../../dominio/opcoes';
import { DATAS, marcasDe, resumo } from '../../dominio/ver';
import type { Uso } from './useUso';

export interface Marca { marca: string; nome: string; cor?: number; quantos: number }

/** As marcas de um campo, com quantos itens em aberto têm cada uma. As que ninguém usa só aparecem nas opções da lista e nas datas. */
export function marcasDoCampo(uso: Uso, c: Campo): Marca[] {
  const quantos = new Map<string, number>();
  for (const i of uso.abertos) for (const m of marcasDe(i, c, c.id, uso.hoje)) quantos.set(m, (quantos.get(m) ?? 0) + 1);
  const por = (id: string, nome: string, cor?: number): Marca => ({ marca: resumo(id), nome, cor, quantos: quantos.get(id) ?? 0 });
  const vazio = quantos.has('') ? [por('', c.tipo === 'marcacao' ? `Não: ${c.nome}` : `Sem ${c.nome}`)] : [];
  if (c.tipo === 'marcacao') return [por('true', c.nome), ...vazio];
  if (c.tipo === 'data') return [...DATAS.map((d) => por(d.id, d.nome, d.id === '@atrasado' ? 0 : d.id === '@hoje' ? 2 : undefined)), ...vazio];
  if (c.tipo === 'texto') return [...[...quantos.keys()].filter(Boolean).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })).slice(0, 30).map((t) => por(t, t)), ...vazio];
  return [...uso.opcoes(c).filter((o) => c.tipo === 'escolha' || quantos.has(o.id)).map((o) => por(o.id, o.nome, c.tipo === 'escolha' ? corDaOpcao(c, o.nome) : undefined)), ...vazio];
}
export const nomeDaMarca = (uso: Uso, c: Campo, marca: string): string => marcasDoCampo(uso, c).find((m) => m.marca === marca)?.nome ?? 'outro valor';
