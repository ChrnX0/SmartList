// As regras dos avisos no celular que não dependem do banco nem do navegador.
import type { Lista, Membro } from './tipos';

/**
 * Esta pessoa recebe os avisos desta lista? Quem tem papel nela recebe, a não ser que tenha desligado. Quem organiza e
 * não tem papel, só se pediu. É a mesma regra de `destinatarios` no servidor (servidor/src/avisos.ts); um teste compara as duas.
 */
export function recebeAvisos(lista: Pick<Lista, 'id' | 'papeis' | 'papeisEspaco'>, eu: Pick<Membro, 'uid' | 'organizador' | 'avisos'>): boolean {
  const pediu = eu.avisos?.[lista.id];
  return lista.papeis[eu.uid] || lista.papeisEspaco[eu.uid] ? pediu !== false : eu.organizador && pediu === true;
}

/** O que chega do servidor em cada aviso: ver `avisar` em servidor/src/avisos.ts. */
export interface DadosAviso { para: string; empresaId: string; listaId: string; histId: string; titulo: string; corpo: string }
/** O que fica guardado no aviso que está na barra do celular. `ids`: os registros que ele já conta. */
export type AvisoNaBarra = Pick<DadosAviso, 'para' | 'empresaId' | 'listaId'> & { ids: string[] };

/**
 * O aviso é de quem está usando o aparelho agora, e os avisos estão ligados para ela? Se não der para saber, não é.
 * `dono`: de quem é a cópia das listas. `aparelho` conta também: quando a sessão acaba sem o botão Sair, a cópia continua
 * sendo da conta anterior. `saindo`: tocou em Sair e o resto ainda está acontecendo.
 */
export const podeMostrar = (c: { dono: string | null; saindo: string | null; aparelho: { uid: string } | null } | null, para: string): boolean =>
  !!c && c.dono === para && c.aparelho?.uid === para && c.saindo === null;

/** O código do registro pode se repetir entre listas. */
export const chaveDoAviso = (a: Pick<DadosAviso, 'listaId' | 'histId'>): string => `${a.listaId}/${a.histId}`;
/** O Google pode entregar o mesmo aviso duas vezes. `vistos`: os últimos que este aparelho já mostrou. */
export const avisoRepetido = (vistos: string[] | null, a: DadosAviso): boolean => !!vistos?.includes(chaveDoAviso(a));

/** O aviso que fica na barra: um por lista. `antes`: o que já está lá para a mesma lista. */
export function juntarAvisos(antes: AvisoNaBarra | null, novo: DadosAviso): { titulo: string; corpo: string; dados: AvisoNaBarra } {
  const { para, empresaId, listaId, histId, titulo, corpo } = novo;
  const ids = [...(antes?.para === para ? antes.ids : []), histId];
  return { titulo: ids.length > 1 ? `${ids.length} novidades em ${titulo}` : titulo, corpo, dados: { para, empresaId, listaId, ids } };
}
