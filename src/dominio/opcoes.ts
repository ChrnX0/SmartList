// As opções que uma pessoa pode tocar num campo de escolha. O item guarda o próprio texto da opção: por isso dá para criar
// uma na hora de incluir o item, sem passar pelo editor de campos.
import { estaVazio } from './nome';
import type { Campo, Item, Lista } from './tipos';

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
  if (onde >= 0) return onde % 8;
  // Opção que ainda não está no campo: uma cor que nenhuma outra usa, enquanto houver. É a que fica quando ela entrar: ver `comOpcao`.
  const usadas = new Set((campo?.opcoes ?? []).map((o) => corDaOpcao(campo, o)));
  const livres = usadas.size < 8 ? [0, 1, 2, 3, 4, 5, 6, 7].filter((c) => !usadas.has(c)) : [0, 1, 2, 3, 4, 5, 6, 7];
  return livres[[...opcao].reduce((soma, letra) => soma * 31 + letra.codePointAt(0)! >>> 0, 7) % livres.length]!;
}

/** O campo com mais uma opção no fim, com a cor em que ela já aparecia na tela. */
export const comOpcao = (campo: Campo, opcao: string): Campo =>
  ((campo.opcoes ?? []).includes(opcao) ? campo : { ...campo, opcoes: [...(campo.opcoes ?? []), opcao], cores: { ...campo.cores, [opcao]: corDaOpcao(campo, opcao) } });

/** As cores a guardar para que mudar a lista de opções não troque a cor de nenhuma que já existia. */
export function coresFirmes(campo: Pick<Campo, 'opcoes' | 'cores'>, opcoes: string[], jaExistiam: string[]): Record<string, number> {
  const cores = Object.fromEntries(Object.entries(campo.cores ?? {}).filter(([o]) => opcoes.includes(o)));
  for (const o of opcoes) if (jaExistiam.includes(o) && corDaOpcao({ opcoes, cores }, o) !== corDaOpcao(campo, o)) cores[o] = corDaOpcao(campo, o);
  return cores;
}
