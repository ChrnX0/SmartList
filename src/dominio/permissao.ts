import { ativos } from './estrutura';
import type { Espaco, Lista, Membro, Papel, Visao } from './tipos';

const FORCA: Record<Papel, number> = { leitor: 1, baixa: 2, editor: 3 };

export function papelNaLista(lista: Lista, membro: Membro): Papel | 'organizador' | null {
  if (membro.organizador) return 'organizador';
  const direto = lista.papeis[membro.uid];
  const doEspaco = lista.papeisEspaco[membro.uid];
  if (direto && doEspaco) return FORCA[direto] >= FORCA[doEspaco] ? direto : doEspaco;
  return direto ?? doEspaco ?? null;
}

export const PAPEIS: { id: Papel; nome: string; explica: string }[] = [
  { id: 'editor', nome: 'Editor', explica: 'Adiciona e edita itens, dá baixa e restaura.' },
  { id: 'baixa', nome: 'Só dá baixa', explica: 'Dá baixa e vê; não altera o que foi pedido.' },
  { id: 'leitor', nome: 'Leitor', explica: 'Só vê.' },
];
export const nomeDoPapel = (papel: Papel): string => PAPEIS.find((p) => p.id === papel)!.nome;

/** Quem não organiza duplica onde pode criar listas, e a cópia fica no mesmo espaço. */
export const podeDuplicar = (espaco: Espaco | undefined, eu: Membro): boolean =>
  eu.organizador || (!!espaco && !espaco.arquivado && espaco.criadores.includes(eu.uid));

/** Também vale para mudar o nome. Quem criou só pode enquanto ainda tem acesso: é o que as regras aceitam. */
export const podeArquivar = (lista: Lista, eu: Membro): boolean =>
  eu.organizador || (lista.criadoPor === eu.uid && lista.leitores.includes(eu.uid));

/** Mudar o nome, o conteúdo e para quem aparece. Editor não mexe na dos outros: um toque sem querer mudaria a tela de todos. */
export const podeMudarVisao = (v: Visao, eu: Membro, edita: boolean): boolean => (v.dono === eu.uid ? edita || !v.equipe : eu.organizador && v.equipe);
export const podeApagarVisao = (v: Visao, eu: Membro): boolean => v.dono === eu.uid || (eu.organizador && v.equipe);

/**
 * O que muda para a equipe se a lista passar do espaço que dá os papéis `de` para o que dá os papéis `para`. Quem organiza
 * vê tudo, e o papel direto na lista continua: os dois só aparecem aqui se o papel que vale for outro.
 */
export function mudancaDeAcesso(lista: Lista, de: Espaco['papeis'], para: Espaco['papeis'], membros: Iterable<Membro>) {
  const mudanca = { ganham: [] as { membro: Membro; papel: Papel }[], perdem: [] as Membro[], trocam: [] as { membro: Membro; antes: Papel; papel: Papel }[] };
  for (const membro of membros) {
    const [antes, papel] = [de, para].map((papeisEspaco) => papelNaLista({ ...lista, papeisEspaco }, membro)) as [Papel | null, Papel | null];
    if (antes === papel) continue;
    if (!antes) mudanca.ganham.push({ membro, papel: papel! });
    else if (!papel) mudanca.perdem.push(membro);
    else mudanca.trocam.push({ membro, antes, papel });
  }
  return mudanca;
}

/**
 * Papel sugerido nas listas de onde o espaço puxa dados, para quem passa a criar listas nele. É só o que a tela oferece
 * marcado; quem organiza decide. `null` desliga a oferta.
 */
export const PAPEL_SUGERIDO_NAS_PUXADAS: Papel | null = 'leitor';

/**
 * Listas de onde as do espaço puxam dados e em que a pessoa não tem papel, com os campos que ficariam fora da cópia feita
 * por ela. Ler só por referência não conta. `papelNoEspaco`: o que ela terá neste espaço.
 */
export function puxadasSemPapel(espacoId: string, listas: Lista[], pessoa: Membro, papelNoEspaco: Papel | null): { lista: Lista; campos: string[] }[] {
  const achadas = new Map<string, { lista: Lista; campos: string[] }>();
  for (const daqui of listas) {
    if (daqui.espacoId !== espacoId || daqui.arquivada) continue;
    for (const c of ativos(daqui.campos)) {
      const lista = c.tipo === 'referencia' ? listas.find((l) => l.id === c.listaRef) : undefined;
      if (!lista || lista.papeis[pessoa.uid]) continue;
      if (lista.espacoId === espacoId ? papelNoEspaco : lista.papeisEspaco[pessoa.uid]) continue;
      const { campos } = achadas.get(lista.id) ?? { campos: [] };
      achadas.set(lista.id, { lista, campos: [...new Set([...campos, c.nome])] });
    }
  }
  return [...achadas.values()];
}
