import { estaVazio } from './nome';
import type { Historico, Item, Lista, Papel } from './tipos';

export function situacao(item: Item): { restante: number; excedente: number; concluido: boolean } {
  const falta = item.pedida - item.baixada;
  return { restante: Math.max(falta, 0), excedente: Math.max(-falta, 0), concluido: falta <= 0 };
}

/**
 * O servidor já datou esta conclusão? Ele grava um instante depois da baixa, e só com internet. Uma data de antes da última
 * restauração é da conclusão anterior.
 */
export const concluidoPeloServidor = ({ concluidoEm, restauradoEm }: Item): boolean =>
  !!concluidoEm && concluidoEm.toMillis() > (restauradoEm?.toMillis() ?? -Infinity);

/** Quando o item foi concluído. Sem a data do servidor, a da última mudança. */
export const horaDaConclusao = (i: Item): Item['ultimo']['em'] => (concluidoPeloServidor(i) ? i.concluidoEm! : i.ultimo.em);

export function horaExibida(h: Pick<Historico, 'em' | 'registradoEm'>): Date {
  const aparelho = h.em.toDate();
  const servidor = h.registradoEm?.toDate();
  // A menor das duas: relógio adiantado não mostra futuro, e envio atrasado não muda a hora da baixa.
  return servidor && servidor < aparelho ? servidor : aparelho;
}

export function podeDesfazer(
  h: Historico, item: Item, eu: string, papel: Papel | 'organizador', jaEstornadas: Set<string>,
): boolean {
  if (h.tipo !== 'baixa' || jaEstornadas.has(h.id) || papel === 'leitor') return false;
  if (papel === 'baixa' && h.uid !== eu) return false;
  // Restauração ainda não enviada não tem data, mas é a última operação: toda baixa conhecida veio antes.
  if (item.ultimo.tipo === 'restauracao') return false;
  // Restaurar já zerou o baixado: desfazer uma baixa antiga descontaria duas vezes.
  // Sem data do servidor, a baixa ainda não foi enviada e conta como posterior.
  return !item.restauradoEm || !h.registradoEm || h.registradoEm.toMillis() > item.restauradoEm.toMillis();
}

/**
 * Nome do item: o primeiro campo de texto ou de referência.
 * `listasRef` (por listaId) traz os campos das listas referenciadas.
 */
export function tituloItem(
  item: Pick<Item, 'valores'>, lista: Pick<Lista, 'campos'>, refs: Map<string, Map<string, Item>>, listasRef: Map<string, Lista>,
): string {
  const campo = lista.campos.find((c) => !c.removido && (c.tipo === 'texto' || c.tipo === 'referencia'));
  const valor = campo && item.valores[campo.id];
  if (!campo || typeof valor !== 'string') return 'Sem nome';
  if (campo.tipo === 'texto') return estaVazio(valor) ? 'Sem nome' : valor.trim();

  const alvo = refs.get(campo.listaRef ?? '')?.get(valor);
  const listaAlvo = listasRef.get(campo.listaRef ?? '');
  if (!alvo || !listaAlvo) return 'Sem nome';
  // Tira a lista atual do mapa para duas listas que se referenciam não girarem sem fim.
  const restantes = new Map(listasRef);
  restantes.delete(campo.listaRef ?? '');
  return tituloItem(alvo, listaAlvo, refs, restantes);
}
