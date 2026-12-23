import { referenciaSuspensa, textoSemAcesso } from '../../dominio/estrutura';
import type { Campo, Lista, TipoCampo } from '../../dominio/tipos';
import type { ListasRef } from '../../dados/listas';

export const NOMES_TIPOS: Record<TipoCampo, string> = {
  texto: 'Texto', numero: 'Número', escolha: 'Escolha entre opções', data: 'Data', pessoa: 'Pessoa', marcacao: 'Sim ou não',
  quantidade: 'Quantidade', referencia: 'Itens de outra lista',
};

/** O tipo do campo em palavras. No que puxa de outra lista, de qual, ou por que não dá para ler. */
export function descreverCampo(campo: Campo, lista: Pick<Lista, 'referencias'>, refs: ListasRef): string {
  if (campo.tipo !== 'referencia' || !campo.listaRef) return NOMES_TIPOS[campo.tipo];
  const nome = refs.listas.get(campo.listaRef)?.nome ?? campo.listaRefNome;
  if (referenciaSuspensa(campo, lista) || refs.negadas.has(campo.listaRef)) return textoSemAcesso(campo, nome);
  return nome ? `Itens da lista ${nome}` : NOMES_TIPOS.referencia;
}

export const emPalavras = (nomes: string[]): string => new Intl.ListFormat('pt-BR').format(nomes);
