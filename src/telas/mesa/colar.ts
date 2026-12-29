// O que vem de fora, colado ou de um arquivo: separar em linhas e colunas, e ler cada pedaço conforme o campo.
import { lerQuantidade } from '../../dominio/quantidade';
import type { Campo, TipoCampo } from '../../dominio/tipos';
import type { Opcao } from './useUso';
import { chave, palpite, PEDIDA, UNIDADE } from './valores';

/** Uma lista de linhas, cada uma com as suas colunas. Aceita o que a planilha copia (Tab) e CSV com vírgula ou ponto e vírgula, com aspas. */
export function separarLinhas(texto: string, separador = '\t'): string[][] {
  const linhas: string[][] = [];
  let [linha, pedaco, aspas]: [string[], string, boolean] = [[], '', false];
  const fecharLinha = () => { linha.push(pedaco); if (linha.some((p) => p.trim())) linhas.push(linha); linha = []; pedaco = ''; };
  const limpo = texto.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  for (let n = 0; n < limpo.length; n++) {
    const letra = limpo[n]!;
    if (aspas) {
      if (letra !== '"') pedaco += letra;
      else if (limpo[n + 1] === '"') { pedaco += '"'; n++; } else aspas = false;
    } else if (letra === '"' && pedaco === '') aspas = true;
    else if (letra === separador) { linha.push(pedaco); pedaco = ''; } else if (letra === '\n') fecharLinha();
    else pedaco += letra;
  }
  fecharLinha();
  return linhas;
}
/** O separador que mais aparece na primeira linha. O Excel em português usa ponto e vírgula. */
export function separadorDe(texto: string): string {
  const primeira = texto.split('\n', 1)[0]!;
  return ['\t', ';', ','].map((s) => [s, primeira.split(s).length] as const).sort((a, b) => b[1] - a[1])[0]![0];
}

const doisDigitos = (t: string) => t.padStart(2, '0');
/** "24/12", "24/12/26" e "2026-12-24" viram "2026-12-24". Vazio se não der para entender. */
export function lerData(t: string, ano = new Date().getFullYear()): string {
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (iso) return iso[0];
  const br = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/.exec(t);
  if (!br || Number(br[1]) > 31 || Number(br[2]) > 12) return '';
  return `${br[3] ? (br[3].length === 2 ? `20${br[3]}` : br[3]) : ano}-${doisDigitos(br[2]!)}-${doisDigitos(br[1]!)}`;
}

/** Um pedaço colado, como a pessoa teria preenchido o campo. "6 caixa A" na quantidade traz também a unidade. */
export function lerColado(c: Campo, texto: string, { opcoes, unidades }: { opcoes: Opcao[]; unidades: string[] }): Record<string, string> {
  const t = texto.trim();
  if (c.tipo === 'quantidade') {
    const [, numero = '', resto = ''] = /^([\d.,]+)\s*(.*)$/.exec(t) ?? [];
    if (lerQuantidade(numero) === null) return {};
    const un = unidades.find((u) => chave(u) === chave(resto) || `${chave(u)}s` === chave(resto)) ?? resto;
    return { [PEDIDA]: numero, ...(un && { [UNIDADE]: un }) };
  }
  if (c.tipo === 'data') return { [c.id]: lerData(t) };
  if (c.tipo === 'marcacao') return { [c.id]: /^(sim|s|x|v|1|true|verdadeiro|ok)$/i.test(t) ? 'sim' : '' };
  const igual = opcoes.find((o) => chave(o.nome) === chave(t));
  if (c.tipo === 'pessoa' || c.tipo === 'referencia') return { [c.id]: igual?.id ?? '' };
  return { [c.id]: igual && c.tipo === 'escolha' ? igual.nome : t };
}

/** O tipo de uma coluna nova, pelo nome dela e pelo que há embaixo. */
export function tipoPelosValores(nome: string, valores: string[], jaTemQuantidade: boolean): TipoCampo {
  const cheios = valores.map((v) => v.trim()).filter(Boolean);
  const todos = (f: (v: string) => boolean) => cheios.length > 0 && cheios.every(f);
  const p = palpite(nome);
  if (p === 'quantidade' && !jaTemQuantidade && todos((v) => /^[\d.,]+(\s|$)/.test(v))) return 'quantidade';
  if (todos((v) => lerData(v) !== '')) return 'data';
  if (todos((v) => /^(R\$\s*)?-?[\d.]+(,\d+)?$/.test(v))) return 'numero';
  if (todos((v) => /^(sim|não|nao|x)$/i.test(v))) return 'marcacao';
  const diferentes = new Set(cheios.map(chave)).size;
  return p === 'escolha' || (cheios.length >= 4 && diferentes <= Math.min(12, cheios.length / 2)) ? 'escolha' : 'texto';
}
