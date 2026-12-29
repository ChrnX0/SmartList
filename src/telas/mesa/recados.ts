import type { Uso } from './useUso';

/** O que dizer no lugar dos itens, ou acima deles. Nulo: nada a dizer. */
export function recadoDosItens(uso: Pick<Uso, 'dados' | 'abertos' | 'concluidos'>, conectado: boolean): string | null {
  const { situacao: s, esperandoNomes } = uso.dados;
  const vazia = uso.abertos.length + uso.concluidos.length === 0;
  if (s === 'negada') return 'Você não tem acesso aos itens desta lista.';
  if (s === 'falhou') return `Não foi possível ${vazia ? 'carregar' : 'atualizar'} os itens. O app continua tentando.`;
  if (esperandoNomes) return 'Carregando os itens…';
  if (vazia && (s === 'carregando' || s === 'copia')) return conectado ? 'Carregando os itens…' : 'Os itens desta lista ainda não estão neste aparelho. Eles aparecem quando a internet voltar.';
  return null;
}
/** Por que alguns nomes não aparecem: uma frase por campo que puxa de uma lista que não dá para ler agora. */
export function porQueFaltam({ dados, lista }: Pick<Uso, 'dados' | 'lista'>): string[] {
  if (dados.situacao === 'carregando' || dados.situacao === 'negada' || dados.esperandoNomes) return [];
  return lista.campos.flatMap((c) => {
    if (c.removido || c.tipo !== 'referencia') return [];
    const id = c.listaRef ?? '';
    const nome = dados.listasRef.get(id)?.nome ?? c.listaRefNome ?? 'de origem';
    if (dados.semAcesso.has(id)) return [`${c.nome} vem da lista ${nome}, que você não pode ver. Quem organiza a empresa pode liberar.`];
    return dados.faltando.has(id) ? [`Os itens da lista ${nome} ainda não chegaram a este aparelho. Enquanto isso, ${c.nome} não aparece.`] : [];
  });
}
