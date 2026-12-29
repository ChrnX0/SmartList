// Do que a pessoa escreve para o que o banco guarda, e a volta.
import { hoje } from '../../dados/itens';
import { ativos, campoNome } from '../../dominio/estrutura';
import { estaVazio } from '../../dominio/nome';
import { lerNumero, lerQuantidade } from '../../dominio/quantidade';
import type { Campo, Item, Lista, TipoCampo, Valor } from '../../dominio/tipos';
import { NUMERO_INVALIDO } from '../lista/textos';

export type DadosItem = Pick<Item, 'valores' | 'pedida' | 'unidade' | 'dataPedido'>;

// O que não é campo da lista. O "#" não aparece em nenhum `id` de campo.
/** As que já vêm na primeira coluna de quantidade de uma lista. */
export const UNIDADES = ['unidade', 'caixa', 'kg', 'pacote'];
export const [PEDIDA, UNIDADE, DATA] = ['#pedida', '#unidade', '#data'] as const;
export const DATA_INVALIDA = 'Complete a data: dia, mês e ano.';
/** Já vem com o dia de hoje, ou com quem está incluindo. */
export const [HOJE, EU] = ['@hoje', '@eu'] as const;

/** Vazio vira null. Lança `RangeError`, com o texto que a pessoa lê, se não der para entender. */
export function lerValor(campo: Pick<Campo, 'tipo'>, texto: string): Valor {
  if (estaVazio(texto)) return null;
  const limpo = texto.trim();
  if (campo.tipo === 'marcacao') return limpo === 'sim';
  if (campo.tipo === 'data' && !/^\d{4}-\d{2}-\d{2}$/.test(limpo)) throw new RangeError(DATA_INVALIDA);
  if (campo.tipo !== 'numero') return limpo;
  const numero = lerNumero(limpo);
  if (numero === null) throw new RangeError(NUMERO_INVALIDO);
  return numero;
}

/** O que já vem num item novo sem a pessoa escrever nada. */
export const jaVem = (lista: Pick<Lista, 'campos' | 'unidades'>, eu: string): Record<string, string> => ({
  [PEDIDA]: '1', [UNIDADE]: lista.unidades[0] ?? '', [DATA]: hoje(),
  ...Object.fromEntries(ativos(lista.campos).map((c) => [c.id, c.padrao === HOJE && c.tipo === 'data' ? hoje() : c.padrao === EU && c.tipo === 'pessoa' ? eu : c.padrao ?? ''])),
});

/** Lê os campos preenchidos de um item novo. `erros`: por campo, o que falta ou não serve. */
export function lerCampos(lista: Pick<Lista, 'campos'>, texto: (id: string) => string) {
  const [valores, erros]: [Record<string, Valor>, Record<string, string>] = [{}, {}];
  const nome = campoNome(lista.campos);
  for (const c of ativos(lista.campos)) {
    if (c.tipo === 'quantidade') continue;
    try {
      const valor = lerValor(c, texto(c.id));
      if (valor === null && (c.obrigatorio || c === nome)) throw new RangeError(`Preencha ${c.nome}.`);
      if (valor !== null && valor !== false) valores[c.id] = valor;
    } catch (erro) { erros[c.id] = (erro as Error).message; }
  }
  return { valores, erros };
}

const semAcento = (t: string) => t.trim().normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
/** "PICOLE" e "Picolé" são o mesmo, para achar e para comparar. */
export const chave = semAcento;

/** A pessoa pediu para deixar o número no nome, como em "Kit 6 caixas". */
export const COMO_ESCREVI = '#como-escrevi';
/** "Pistache 3 caixas A" ou "3 caixas de Pistache": separa o nome, quanto e a unidade. Só vale com uma unidade da lista; "Loja 3" continua nome. */
export function separarQuanto(texto: string, unidades: string[]): { nome: string; pedida: string; unidade: string } | null {
  const palavras = texto.trim().replace(/(^|\s)(\d+(?:,\d+)?)(?=\p{L}+(\s|$))/gu, '$1$2 ').split(/\s+/); // "5kg" também
  const igual = (dita: string, u: string) => { const [d, a] = [chave(dita), chave(u)]; return d === a || d === a.replace(/^\S+/, (p) => `${p}s`); };
  // "3 caixas", numa lista que tem caixa A e caixa B: vale a primeira. A tela mostra qual entrou, antes de incluir.
  const unidadeDe = (dita: string) => unidades.find((u) => igual(dita, u)) ?? unidades.find((u) => /\s/.test(u) && igual(dita, u.split(/\s/)[0]!));
  for (let tamanho = palavras.length - 1; tamanho >= 2; tamanho--) {
    for (const [grupo, sobra] of [[palavras.slice(-tamanho), palavras.slice(0, -tamanho)], [palavras.slice(0, tamanho), palavras.slice(tamanho)]] as const) {
      const [numero, ...resto] = grupo;
      if (!/^\d+(,\d+)?$/.test(numero!) || !lerQuantidade(numero!)) continue;
      const unidade = unidadeDe(resto.join(' '));
      const nome = (/^d[eoa]$/i.test(sobra[0]!) ? sobra.slice(1) : sobra).join(' ').replace(/[,;:-]$/, '').trim();
      if (unidade && nome) return { nome, pedida: numero!, unidade };
    }
  }
  return null;
}

export const TIPOS: { tipo: TipoCampo; nome: string; exemplo: string }[] = [
  { tipo: 'texto', nome: 'Texto', exemplo: 'Qualquer coisa escrita' }, { tipo: 'escolha', nome: 'Opções', exemplo: 'Picolé, Massa, Casquinha' },
  { tipo: 'quantidade', nome: 'Quantidade', exemplo: '6 caixas, com baixa aos poucos' }, { tipo: 'data', nome: 'Data', exemplo: '24/12' },
  { tipo: 'pessoa', nome: 'Pessoa', exemplo: 'Alguém da equipe' }, { tipo: 'marcacao', nome: 'Sim ou não', exemplo: 'Já pago' },
  { tipo: 'numero', nome: 'Número', exemplo: '12,5' }, { tipo: 'referencia', nome: 'De outra lista', exemplo: 'Um produto da lista Produtos' },
];
export const nomeDoTipo = (t: TipoCampo): string => TIPOS.find((x) => x.tipo === t)!.nome;

/** Pelo nome já dá para adivinhar o tipo; quem não concorda toca em outro. */
export function palpite(nome: string): TipoCampo {
  const t = semAcento(nome);
  if (/^(quant|qtd|qtde)/.test(t)) return 'quantidade';
  if (/^(data|prazo|entrega|dia|vencimento|validade|quando)/.test(t)) return 'data';
  if (/^(respons|quem|pessoa)/.test(t)) return 'pessoa';
  if (/^(tipo|subtipo|categoria|sabor|marca|fornecedor|local|prioridade|status|situacao|etapa|setor|cliente|tamanho|cor$)/.test(t)) return 'escolha';
  if (/^(preco|valor|peso|numero|custo)/.test(t)) return 'numero';
  if (/^(pago|paga|ja |feito|urgente|conferid|entregue)/.test(t)) return 'marcacao';
  return 'texto';
}

export const ehDinheiro = (nome: string): boolean => /^(preco|valor|custo|total)/.test(semAcento(nome));

export const novoId = () => `c${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;

/** Quanto cada tipo pede na tabela quando ninguém escolheu outra largura. O nome do campo sempre cabe. */
const LARGURAS: Record<TipoCampo, number> = { texto: 190, escolha: 150, quantidade: 286, numero: 110, data: 130, pessoa: 160, marcacao: 120, referencia: 190 };
export const larguraDe = (c: Campo, ehNome: boolean): number => c.largura ?? Math.max(ehNome ? 260 : LARGURAS[c.tipo], Math.min(280, c.nome.length * 8.5 + 70));
export const larguraValida = (w: number, ehNome: boolean): number => Math.round(Math.min(700, Math.max(ehNome ? 180 : 90, w)));

export const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
