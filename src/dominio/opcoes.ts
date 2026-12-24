// As opções que uma pessoa pode tocar num campo de escolha. O item guarda o próprio texto da opção: por isso dá para criar
// uma na hora de incluir o item, sem passar pelo editor de campos.
import { ativos } from './estrutura';
import { estaVazio } from './nome';
import type { Campo, Item, Lista } from './tipos';

/** "PICOLE" e "Picolé" são a mesma opção. */
const semAcento = (t: string) => t.trim().replace(/\s+/g, ' ').normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');

/** A opção que já existe com este nome, ou o texto limpo. */
export const opcaoCom = (texto: string, opcoes: string[]): string =>
  opcoes.find((o) => semAcento(o) === semAcento(texto)) ?? texto.trim().replace(/\s+/g, ' ');

/**
 * As da lista e as que os itens já usam. `valores`: o que está preenchido agora; primeiro vêm as que já aparecem junto com
 * os grupos de cima, como os subtipos de Picolé.
 */
export function opcoesDe(campo: Campo, lista: Pick<Lista, 'agrupamento'>, itens: Pick<Item, 'valores'>[], valores: Record<string, string>): string[] {
  const texto = (i: Pick<Item, 'valores'>, id: string) => { const v = i.valores[id]; return typeof v === 'string' && !estaVazio(v) ? v.trim() : ''; };
  const todas = [...(campo.opcoes ?? [])];
  const usadas = new Set(itens.map((i) => texto(i, campo.id)).filter(Boolean));
  todas.push(...[...usadas].filter((o) => !todas.includes(o)).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })));
  const nivel = lista.agrupamento.findIndex((n) => n.campoId === campo.id && !n.campoRefId);
  const deCima = lista.agrupamento.slice(0, Math.max(nivel, 0)).filter((n) => !n.campoRefId && valores[n.campoId]).map((n) => n.campoId);
  if (deCima.length === 0) return todas;
  const juntas = new Set(itens.filter((i) => deCima.every((id) => texto(i, id) === valores[id])).map((i) => texto(i, campo.id)));
  return [...todas.filter((o) => juntas.has(o)), ...todas.filter((o) => !juntas.has(o))];
}

/** Uma das oito cores de `tokens.css`. A mesma opção tem sempre a mesma cor, em qualquer tela e aparelho. */
export function corDaOpcao(campo: Pick<Campo, 'opcoes' | 'cores'> | undefined, opcao: string): number {
  const escolhida = campo?.cores?.[opcao];
  if (Number.isInteger(escolhida) && escolhida! >= 0 && escolhida! < 8) return escolhida!;
  const onde = (campo?.opcoes ?? []).indexOf(opcao);
  return (onde >= 0 ? onde : [...opcao].reduce((soma, letra) => soma * 31 + letra.codePointAt(0)! >>> 0, 7)) % 8;
}

/** As cores a guardar para que mudar a lista de opções não troque a cor de nenhuma que já existia. */
export function coresFirmes(campo: Pick<Campo, 'opcoes' | 'cores'>, opcoes: string[], jaExistiam: string[]): Record<string, number> {
  const cores = Object.fromEntries(Object.entries(campo.cores ?? {}).filter(([o]) => opcoes.includes(o)));
  for (const o of opcoes) if (jaExistiam.includes(o) && corDaOpcao({ opcoes, cores }, o) !== corDaOpcao(campo, o)) cores[o] = corDaOpcao(campo, o);
  return cores;
}

/** Os campos na ordem em que se preenche: os que dividem a lista, de fora para dentro, e depois os outros. */
export function ordemDePreencher(lista: Pick<Lista, 'campos' | 'agrupamento'>): Campo[] {
  const campos = ativos(lista.campos);
  const grupos = lista.agrupamento.flatMap((n) => (n.campoRefId ? [] : campos.filter((c) => c.id === n.campoId)));
  return [...new Set([...grupos, ...campos])];
}
