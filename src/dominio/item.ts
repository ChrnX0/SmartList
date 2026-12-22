import type { Historico, Item, Lista, Papel } from './tipos';

export function situacao(item: Item): { restante: number; excedente: number; concluido: boolean } {
  const falta = item.pedida - item.baixada;
  return { restante: Math.max(falta, 0), excedente: Math.max(-falta, 0), concluido: falta <= 0 };
}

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
  // Restaurar já zerou o baixado: desfazer uma baixa antiga descontaria duas vezes.
  // Sem data do servidor, a baixa ainda não foi enviada e conta como posterior.
  return !item.restauradoEm || !h.registradoEm || h.registradoEm.toMillis() > item.restauradoEm.toMillis();
}

/**
 * Nome do item: o primeiro campo de texto ou de referência.
 * `listasRef` (por listaId) traz os campos das listas referenciadas; sem ela, só dá para
 * nomear um item referenciado que tenha um único texto.
 */
export function tituloItem(
  item: Item, lista: Lista, refs: Map<string, Map<string, Item>>, listasRef?: Map<string, Lista>,
): string {
  const campo = lista.campos.find((c) => !c.removido && (c.tipo === 'texto' || c.tipo === 'referencia'));
  const valor = campo && item.valores[campo.id];
  if (!campo || typeof valor !== 'string') return 'Sem nome';
  if (campo.tipo === 'texto') return valor.trim() || 'Sem nome';

  const alvo = refs.get(campo.listaRef ?? '')?.get(valor);
  if (!alvo) return 'Sem nome';
  const listaAlvo = listasRef?.get(campo.listaRef ?? '');
  if (listaAlvo) {
    // Tira a lista atual do mapa para duas listas que se referenciam não girarem sem fim.
    const restantes = new Map(listasRef);
    restantes.delete(campo.listaRef ?? '');
    return tituloItem(alvo, listaAlvo, refs, restantes);
  }
  const textos = Object.values(alvo.valores).filter((v) => typeof v === 'string' && v.trim() !== '');
  return textos.length === 1 ? String(textos[0]).trim() : 'Sem nome';
}
