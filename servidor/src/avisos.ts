// O aviso no celular: quem recebe, com que texto, e o envio. As regras repetidas do app têm um teste que compara os dois.
import type { DocumentData, DocumentSnapshot, FidMessage, Firestore } from './banco.js';
import { quemLe, referenciaVale, type Aprovada } from './acessos.js';
import { camposDe, idValido, leitoresDe, papeisDe, textos, versoesQueValem } from './conferir.js';

/** Depois disto, o registro é velho: o Google pode repetir a entrega horas depois, e aí o aviso só confundiria. O normal são segundos. */
export const PRAZO = 10 * 60_000;
/** Por quanto tempo o Google guarda o aviso de um celular desligado, em segundos. Depois de 4 horas, abrir o app conta melhor. */
const GUARDAR = String(4 * 60 * 60);
/** O máximo que o Google aceita por chamada. */
const POR_LOTE = 500;
const NOME_MAXIMO = 100;

/** Manda as mensagens e diz o que houve com cada uma, na mesma ordem. */
export type Enviar = (mensagens: FidMessage[]) => Promise<{ responses: { success: boolean; error?: { code: string } }[] }>;

// Sozinhos, não mostram nada. A mesma conta de `estaVazio`, em src/dominio/nome.ts.
const INVISIVEIS = /[\s\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/gu;
const texto = (v: unknown): string => (typeof v === 'string' && v.replace(INVISIVEIS, '') ? v.trim() : '');

// ---------- Quem ----------

/**
 * Quem tem papel na lista (`leitores`) recebe, a não ser que tenha desligado. Quem organiza e não tem papel, só se pediu.
 * Quem fez nunca recebe. É a mesma regra de `recebeAvisos` do app (src/dominio/avisos.ts).
 */
export function destinatarios(lista: { id: string; leitores: string[] }, membros: { uid: string; organizador?: unknown; avisos?: unknown }[], autor: string): string[] {
  return membros.filter(({ uid, organizador, avisos }) => {
    const pediu = (avisos as Record<string, unknown> | null | undefined)?.[lista.id];
    return uid !== autor && (lista.leitores.includes(uid) ? pediu !== false : organizador === true && pediu === true);
  }).map((m) => m.uid);
}

// ---------- O texto ----------

/** Os campos em uso, na ordem da tela. A mesma regra de `arrumarCampos` do app. */
function camposEmUso(lista: DocumentData): Record<string, unknown>[] {
  const campos = camposDe({ campos: Array.isArray(lista.campos) ? versoesQueValem(lista.campos) : [] })
    .map((c, i) => ({ ...c, id: texto(c.id), ordem: typeof c.ordem === 'number' ? c.ordem : i } as Record<string, unknown> & { id: string; ordem: number }));
  return campos.sort((a, b) => a.ordem - b.ordem || (a.id < b.id ? -1 : 1)).filter((c) => !c.removido);
}

/**
 * O nome do item, pela mesma regra de `tituloItem` do app: o primeiro campo de texto, ou o nome que vem da lista puxada.
 * Só segue ligação que vale, das que esta lista tem. `null` onde o app diria "Sem nome".
 * `de`: as outras listas de onde o nome veio. Quem não lê todas não pode vê-lo.
 */
export async function nomeDoItem(db: Firestore, empresaId: string, lista: DocumentData, item: DocumentData | undefined): Promise<{ nome: string | null; de: DocumentSnapshot[] }> {
  const de: DocumentSnapshot[] = [];
  const valem = textos(lista.referencias);
  const seguir = new Set(camposEmUso(lista).filter((c) => c.tipo === 'referencia' && valem.includes(c.listaRef as string)).map((c) => c.listaRef as string));
  for (let [l, i] = [lista, item]; ;) {
    const campo = camposEmUso(l).find((c) => c.tipo === 'texto' || c.tipo === 'referencia');
    const valor = texto(campo && i?.valores?.[campo.id as string]);
    if (!campo || !valor) return { nome: null, de };
    if (campo.tipo === 'texto') return { nome: valor, de };
    const id = campo.listaRef as string;
    // `delete`: cada lista uma vez só, para duas que puxam uma da outra não girarem sem fim.
    if (!seguir.delete(id) || !idValido(id) || !idValido(valor)) return { nome: null, de };
    const caminho = `empresas/${empresaId}/listas/${id}`;
    const [outra, dela] = await db.getAll(db.doc(caminho), db.doc(`${caminho}/itens/${valor}`));
    if (!outra?.exists || !dela?.exists) return { nome: null, de };
    de.push(outra);
    [l, i] = [outra.data()!, dela.data()];
  }
}

/** Milésimos como o app mostra: 1250000 vira "1.250"; 2500, "2,5". A mesma regra de `mostrarQuantidade`. */
export function quantidadeNoTexto(milesimos: number): string {
  const total = Math.round(Math.abs(milesimos));
  const inteiro = String(Math.floor(total / 1000)).replace(/\B(?=(\d{3})+$)/g, '.');
  const fracao = String(total % 1000).padStart(3, '0').replace(/0+$/, '');
  return inteiro + (fracao && `,${fracao}`);
}

/** "Pedido · Loja A" e "Ana deu baixa de 2 em Morango". `nomeItem` nulo: "um item". */
export function montarAviso(h: DocumentData, lista: DocumentData, autor: DocumentData | undefined, nomeItem: string | null): { titulo: string; corpo: string } {
  const quem = autor ? texto(autor.nome) || texto(autor.email) || 'Pessoa sem nome' : 'Pessoa removida';
  const item = !nomeItem ? 'um item' : nomeItem.length > NOME_MAXIMO ? `${nomeItem.slice(0, NOME_MAXIMO)}…` : nomeItem;
  const conta = camposEmUso(lista).some((c) => c.tipo === 'quantidade') && typeof h.quantidade === 'number';
  const fez = h.tipo === 'criacao' ? 'incluiu' : `deu baixa ${conta ? `de ${quantidadeNoTexto(h.quantidade as number)} ` : ''}em`;
  return { titulo: texto(lista.nome) || 'SmartList', corpo: `${quem.slice(0, NOME_MAXIMO)} ${fez} ${item}` };
}

/**
 * De quem recebe (`para`), quem pode ver o nome que veio das listas `de`: todos, se a ligação daqui para lá vale agora; senão, só
 * quem lê a outra lista pelos papéis de agora. `leitores` e `leitoresRef` de lá não servem: podem estar atrasados.
 */
async function quemVeNome(db: Firestore, empresaId: string, listaId: string, lista: DocumentData, de: string[], para: string[]): Promise<(uid: string) => boolean> {
  if (de.length === 0) return () => true;
  // Só o servidor escreve aqui. `por` e `criador`: as pessoas de quem a ligação depende. Ver acessos.ts.
  const guardado: unknown = (await db.doc(`empresas/${empresaId}/listas/${listaId}/servidor/referencias`).get()).get('aprovadas');
  const emUso = camposEmUso(lista);
  const aprovadas = (Array.isArray(guardado) ? guardado as Aprovada[] : [])
    .filter((a) => emUso.some((c) => c.id === a.campo && c.listaRef === a.lista));
  const le = await quemLe(db, empresaId, [...para, ...aprovadas.flatMap((a) => [a.por, ...(a.criador ? [a.criador] : [])])], de);
  const vale = new Set(aprovadas.filter((a) => referenciaVale(a, le)).map((a) => a.lista));
  return (uid) => de.every((l) => vale.has(l) || le(uid, l) === true);
}

// ---------- O envio ----------

/**
 * Avisa de um registro novo do histórico. Lê o acesso na hora, da lista e do espaço: `leitores` e `papeisEspaco` podem
 * estar atrasados, porque quem os acerta é outra função.
 * Devolve quantas mensagens falharam, por código. Aparelho que o Google não conhece mais é apagado.
 */
export async function avisar(
  db: Firestore, { empresaId, listaId, histId }: { empresaId: string; listaId: string; histId: string }, h: DocumentData | undefined, enviar: Enviar,
): Promise<Record<string, number>> {
  if (!h || (h.tipo !== 'criacao' && h.tipo !== 'baixa') || h.silencioso !== false || !idValido(h.uid)) return {};
  const quando: unknown = h.registradoEm?.toMillis?.();
  if (typeof quando !== 'number' || Date.now() - quando > PRAZO) return {};

  const e = `empresas/${empresaId}`;
  const lista = (await db.doc(`${e}/listas/${listaId}`).get()).data();
  if (!lista) return {};
  const [espaco, item, organizam] = await Promise.all([
    idValido(lista.espacoId) ? db.doc(`${e}/espacos/${lista.espacoId}`).get() : null,
    idValido(h.itemId) ? db.doc(`${e}/listas/${listaId}/itens/${h.itemId}`).get() : null,
    db.collection(`${e}/membros`).where('organizador', '==', true).get(),
  ]);
  const leitores = leitoresDe(papeisDe(lista.papeis), papeisDe(espaco?.get('papeis')));
  const uids = [...new Set([h.uid, ...leitores])];
  const comPapel = await db.getAll(...uids.map((uid) => db.doc(`${e}/membros/${uid}`)));
  // Sem cadastro na empresa, não recebe, mesmo que o papel ainda esteja lá.
  const membros = new Map([...organizam.docs, ...comPapel].filter((m) => m.exists).map((m) => [m.id, m.data()!]));

  const para = destinatarios({ id: listaId, leitores }, [...membros].map(([uid, m]) => ({ uid, organizador: m.organizador, avisos: m.avisos })), h.uid);
  if (para.length === 0) return {};
  const { nome, de } = await nomeDoItem(db, empresaId, lista, item?.data());
  const autor = membros.get(h.uid);
  const podeVerNome = nome ? await quemVeNome(db, empresaId, listaId, lista, de.map((l) => l.id), para) : () => false;

  const envios = (await Promise.all(para.map(async (uid) => {
    const aparelhos = await db.collection(`${e}/membros/${uid}/aparelhos`).select().get();
    // `para`: num celular que trocou de conta, o aparelho recusa o aviso que não é da pessoa atual.
    const data = { para: uid, empresaId, listaId, histId, ...montarAviso(h, lista, autor, podeVerNome(uid) ? nome : null) };
    return aparelhos.docs.map(({ ref, id: fid }) => ({ ref, mensagem: { fid, data, webpush: { headers: { TTL: GUARDAR, Urgency: 'high' } } } }));
  }))).flat();

  const falhas: Record<string, number> = {};
  let caiu: unknown = null;
  for (let i = 0; i < envios.length; i += POR_LOTE) {
    const lote = envios.slice(i, i + POR_LOTE);
    try {
      const { responses } = await enviar(lote.map((x) => x.mensagem));
      await Promise.all(responses.map(async ({ success, error }, n) => {
        if (success) return;
        const codigo = error?.code ?? 'sem código';
        if (codigo === 'messaging/installation-id-not-registered') await lote[n]!.ref.delete();
        else falhas[codigo] = (falhas[codigo] ?? 0) + 1;
      }));
    } catch (erro) { caiu ??= erro; } // os outros lotes ainda vão
  }
  if (caiu) throw caiu;
  return falhas;
}
