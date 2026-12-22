// Espalha os acessos: quem lê cada lista, direto, pelo espaço ou por referência.
//
// Os avisos do banco chegam repetidos, fora de ordem e ao mesmo tempo. Por isso nada aqui confia no aviso:
// cada função relê o estado atual numa transação e grava só o que mudou. Rodar de novo não faz mal.
//
// Dois documentos ficam guardados em listas/{listaId}/servidor, fechado ao app pelas regras:
//   referencias   bloqueados: campos que nunca mais apontam para outra lista
//                 aprovadas: referências conferidas, e quem as assinou
//                 alvos e leitores: o que esta lista já somou na conta das listas de destino
//                 papeisCopiados: a cópia de acesso da lista duplicada já foi decidida
//   leitoresRef   contagem: por pessoa, quantas listas dela apontam para esta
//                 assinantes: listas que dependem de quem assinou continuar lendo esta
import { isDeepStrictEqual } from 'node:util';
import { FieldPath, type DocumentData, type DocumentSnapshot, type Firestore } from './banco.js';
import { aponta, camposDe, idValido, leitoresDe, PAPEIS, papeisDe, textos, type Papel } from './conferir.js';

/** Uma lista de verdade tem um ou dois campos de referência. O teto impede uma lista inventada de custar caro. */
const MAXIMO_REFERENCIAS = 20;

interface Aprovada { campo: string; lista: string; por: string[]; organizador: boolean }

/** Entrada de alguém pelo convite: o acesso antigo dessa pessoa sai, e entra `papel`, se houver. */
interface Entrada { uid: string; convite: string; papel?: Papel }

/** Lê documentos em grupo dentro da transação, cada um uma vez só. */
function leitor(db: Firestore, tx: FirebaseFirestore.Transaction) {
  const lidos = new Map<string, DocumentSnapshot>();
  return {
    async buscar(caminhos: string[]) {
      const faltam = [...new Set(caminhos)].filter((c) => !lidos.has(c));
      if (faltam.length === 0) return;
      for (const d of await tx.getAll(...faltam.map((c) => db.doc(c)))) lidos.set(d.ref.path, d);
    },
    existe: (caminho: string) => lidos.get(caminho)?.exists === true,
    dados: (caminho: string): DocumentData => lidos.get(caminho)?.data() ?? {},
  };
}

const aprovadasDe = (v: unknown): Aprovada[] => (Array.isArray(v) ? (v as Aprovada[]).map((a) => ({ ...a, por: [...a.por] })) : []);

/** Recalcula uma lista e o que ela muda nas listas de destino, tudo numa transação: ou vale tudo, ou nada. */
async function recalcular(db: Firestore, empresaId: string, listaId: string, versao?: DocumentData, entrada?: Entrada): Promise<void> {
  const empresa = `empresas/${empresaId}`;
  const cLista = (l: string) => `${empresa}/listas/${l}`;
  const cRefs = (l: string) => `${cLista(l)}/servidor/referencias`;
  const cContagem = (l: string) => `${cLista(l)}/servidor/leitoresRef`;
  const cEspaco = (v: unknown) => (idValido(v) ? [`${empresa}/espacos/${v}`] : []);
  const cMembro = (uid: string) => `${empresa}/membros/${uid}`;

  await db.runTransaction(async (tx) => {
    const { buscar, existe, dados } = leitor(db, tx);

    // 1. A lista e o que o servidor guardou dela.
    await buscar([cLista(listaId), cRefs(listaId), cContagem(listaId), ...(entrada ? [entrada.convite] : [])]);
    const existeLista = existe(cLista(listaId));
    if (!existeLista && !existe(cRefs(listaId))) return;
    const lista = dados(cLista(listaId));
    const guardado = dados(cRefs(listaId));

    // A versão do aviso também é conferida: se outra pessoa assinou por cima antes de o servidor olhar,
    // é nela que está o nome de quem pôs a referência.
    const versoes = existeLista ? [lista, ...(versao ? [versao] : [])] : [];
    const destinos = [...new Set(versoes.flatMap((v) => camposDe(v).map((c) => c.listaRef).filter(idValido)))].slice(0, MAXIMO_REFERENCIAS);
    const alvosAntes = textos(guardado.alvos);
    const origem = idValido(lista.duplicadaDe) && guardado.papeisCopiados !== true ? lista.duplicadaDe : null;

    // 2. O espaço, a lista de origem e as de destino.
    await buscar([
      ...cEspaco(lista.espacoId), ...(origem ? [cLista(origem)] : []),
      ...destinos.map(cLista), ...[...destinos, ...alvosAntes].map(cContagem), ...alvosAntes.map(cLista),
    ]);
    const papeisDoEspaco = (l: DocumentData) => papeisDe(cEspaco(l.espacoId).map(dados)[0]?.papeis);
    const papeisOrigem = papeisDe(origem ? dados(cLista(origem)).papeis : null);

    // 3. O espaço dessas listas e o cadastro de todo mundo citado: só membro tem acesso.
    const assinantes = versoes.map((v) => v.estruturaPor).filter(idValido);
    const citados = [...papeisDe(lista.papeis).keys(), ...papeisDoEspaco(lista).keys(), ...papeisOrigem.keys(), ...assinantes,
      ...(idValido(lista.criadoPor) && origem ? [lista.criadoPor] : []), ...(entrada ? [entrada.uid] : [])];
    await buscar([...destinos, ...(origem ? [origem] : [])].flatMap((l) => cEspaco(dados(cLista(l)).espacoId)).concat(citados.map(cMembro)));
    const ehMembro = (uid: string) => existe(cMembro(uid));
    const ehOrganizador = (uid: string) => dados(cMembro(uid)).organizador === true;
    const soMembros = (p: Map<string, Papel>) => new Map([...p].filter(([uid]) => ehMembro(uid)));
    /** Conta papel direto e pelo espaço. `leitoresRef` nunca conta: senão a referência se justificaria sozinha. */
    const recebeu = (uid: string, l: string) => ehMembro(uid) && existe(cLista(l))
      && (papeisDe(dados(cLista(l)).papeis).has(uid) || papeisDoEspaco(dados(cLista(l))).has(uid));

    // ---------- Quem lê esta lista ----------
    const papeis = soMembros(papeisDe(lista.papeis));
    const criador: unknown = lista.criadoPor;
    if (origem && idValido(criador) && ((ehMembro(criador) && ehOrganizador(criador)) || recebeu(criador, origem))) {
      for (const [uid, papel] of soMembros(papeisOrigem)) if (!papeis.has(uid)) papeis.set(uid, papel);
    }
    if (entrada) {
      papeis.delete(entrada.uid);
      // Convite cancelado ou pessoa removida no meio do caminho: não entra.
      if (entrada.papel && ehMembro(entrada.uid) && existe(entrada.convite)) papeis.set(entrada.uid, entrada.papel);
    }
    const papeisEspaco = soMembros(papeisDoEspaco(lista));
    const leitores = leitoresDe(papeis, papeisEspaco);

    // ---------- Referências ----------
    const bloqueados = new Set(textos(guardado.bloqueados));
    let aprovadas = aprovadasDe(guardado.aprovadas);
    const vale = (assinante: unknown, campo: Record<string, unknown>): boolean => {
      const { id, listaRef } = campo;
      if (!idValido(assinante) || typeof id !== 'string' || id === '' || bloqueados.has(id)) return false;
      if (!idValido(listaRef) || !destinos.includes(listaRef) || !existe(cLista(listaRef))) return false;
      let aprovada = aprovadas.find((a) => a.campo === id && a.lista === listaRef);
      const organizador = ehOrganizador(assinante);
      if (organizador || recebeu(assinante, listaRef)) {
        if (!aprovada) aprovadas.push(aprovada = { campo: id, lista: listaRef, por: [], organizador: false });
        if (!aprovada.por.includes(assinante)) aprovada.por.push(assinante);
        aprovada.organizador ||= organizador;
        return true;
      }
      // Já conferida antes. Quem assinou deixar de ser organizador, ou sair da empresa, não apaga os campos
      // dos outros. Mas quem continua na empresa e perdeu o destino não pode seguir lendo por aqui.
      return aprovada !== undefined && aprovada.por.includes(assinante) && (aprovada.organizador || !ehMembro(assinante));
    };
    // Primeiro bloqueia, olhando todas as versões; depois monta os campos. Bloqueio ganha de aprovação.
    for (const v of versoes) {
      for (const c of camposDe(v)) if (aponta(c) && !vale(v.estruturaPor, c) && typeof c.id === 'string' && c.id !== '') bloqueados.add(c.id);
    }
    aprovadas = aprovadas.filter((a) => !bloqueados.has(a.campo));

    const referencias = new Set<string>();
    const dependeDaLeitura = new Set<string>();
    const campos = Array.isArray(lista.campos) ? lista.campos.map((c: unknown) => {
      const campo = camposDe({ campos: [c] })[0];
      if (!campo || !aponta(campo)) return c;
      if (!vale(lista.estruturaPor, campo)) {
        const { listaRef: _fora, ...resto } = campo;
        return { ...resto, removido: true };
      }
      if (campo.tipo === 'referencia' && campo.removido !== true) {
        const destino = campo.listaRef as string;
        referencias.add(destino);
        if (!aprovadas.find((a) => a.campo === campo.id && a.lista === destino)?.organizador && ehMembro(lista.estruturaPor)) dependeDaLeitura.add(destino);
      }
      return c;
    }) : lista.campos;

    // ---------- Gravar só o que mudou ----------
    const alvos = [...referencias].filter((l) => l !== listaId).sort();
    for (const alvo of new Set([...alvosAntes, ...alvos])) {
      const conta = dados(cContagem(alvo));
      const contagem: Record<string, number> = { ...conta.contagem };
      const somar = (uids: string[], n: number) => { for (const uid of uids) contagem[uid] = (contagem[uid] ?? 0) + n; };
      if (alvosAntes.includes(alvo)) somar(textos(guardado.leitores), -1);
      if (alvos.includes(alvo)) somar(leitores, 1);
      for (const [uid, n] of Object.entries(contagem)) if (n <= 0) delete contagem[uid];
      const dependentes: Record<string, true> = { ...conta.assinantes };
      delete dependentes[listaId];
      if (alvos.includes(alvo) && dependeDaLeitura.has(alvo)) dependentes[listaId] = true;
      const nova = { contagem, assinantes: dependentes };
      if (!isDeepStrictEqual(nova, { contagem: conta.contagem ?? {}, assinantes: conta.assinantes ?? {} })) tx.set(db.doc(cContagem(alvo)), nova);
      const leitoresRef = Object.keys(contagem).sort();
      if (existe(cLista(alvo)) && !isDeepStrictEqual(dados(cLista(alvo)).leitoresRef, leitoresRef)) tx.update(db.doc(cLista(alvo)), { leitoresRef });
    }

    const guardar = {
      bloqueados: [...bloqueados].sort(), aprovadas, alvos, leitores: alvos.length > 0 ? leitores : [],
      papeisCopiados: guardado.papeisCopiados === true || origem !== null,
    };
    const vazio = { bloqueados: [], aprovadas: [], alvos: [], leitores: [], papeisCopiados: false };
    if (!isDeepStrictEqual(guardar, { ...vazio, ...guardado })) tx.set(db.doc(cRefs(listaId)), guardar);

    if (!existeLista) return;
    const novo: DocumentData = {
      papeis: Object.fromEntries(papeis), papeisEspaco: Object.fromEntries(papeisEspaco), leitores,
      leitoresRef: Object.keys(dados(cContagem(listaId)).contagem ?? {}).sort(), referencias: [...referencias], campos,
    };
    const mudou = Object.fromEntries(Object.entries(novo).filter(([campo, valor]) => !isDeepStrictEqual(valor, lista[campo])));
    if (Object.keys(mudou).length > 0) tx.update(db.doc(cLista(listaId)), mudou);
  });
}

/**
 * Listas que apontam para esta com a assinatura de quem só a lia: se a pessoa perdeu o acesso, são recalculadas.
 * Roda depois da transação; se falhar aqui, o aviso é repetido e a conferência recomeça.
 */
async function conferirAssinantes(db: Firestore, empresaId: string, listaId: string): Promise<void> {
  const listas = `empresas/${empresaId}/listas`;
  const dependentes = Object.keys((await db.doc(`${listas}/${listaId}/servidor/leitoresRef`).get()).data()?.assinantes ?? {});
  for (const outra of dependentes) await recalcular(db, empresaId, outra);
}

/**
 * Refaz os acessos de uma lista. `versao` é a que veio no aviso do banco: ela diz quem assinou antes,
 * mesmo que outra pessoa já tenha gravado por cima.
 */
export async function recalcularLista(db: Firestore, empresaId: string, listaId: string, versao?: DocumentData): Promise<void> {
  await recalcular(db, empresaId, listaId, versao);
  await conferirAssinantes(db, empresaId, listaId);
}

/** Tira do espaço quem não é membro, e põe quem entrou pelo convite. Devolve os papéis que ficaram. */
async function conferirEspaco(db: Firestore, empresaId: string, espacoId: string, entrada?: Entrada): Promise<Map<string, Papel>> {
  const ref = db.doc(`empresas/${empresaId}/espacos/${espacoId}`);
  return db.runTransaction(async (tx) => {
    const espaco = await tx.get(ref);
    if (!espaco.exists) return new Map();
    const dados = espaco.data() ?? {};
    const papeis = papeisDe(dados.papeis);
    let criadores = [...new Set(textos(dados.criadores))].filter(idValido);
    const uids = [...new Set([...papeis.keys(), ...criadores, ...(entrada ? [entrada.uid] : [])])];
    const membros = new Set<string>();
    if (uids.length > 0) {
      for (const m of await tx.getAll(...uids.map((uid) => db.doc(`empresas/${empresaId}/membros/${uid}`)))) if (m.exists) membros.add(m.id);
    }
    const conviteVale = entrada ? (await tx.get(db.doc(entrada.convite))).exists : false;
    for (const uid of papeis.keys()) if (!membros.has(uid)) papeis.delete(uid);
    criadores = criadores.filter((uid) => membros.has(uid));
    if (entrada) {
      papeis.delete(entrada.uid);
      criadores = criadores.filter((uid) => uid !== entrada.uid);
      if (entrada.papel && conviteVale && membros.has(entrada.uid)) papeis.set(entrada.uid, entrada.papel);
    }
    const novo = { papeis: Object.fromEntries(papeis), criadores };
    if (!isDeepStrictEqual(novo, { papeis: dados.papeis, criadores: dados.criadores })) tx.update(ref, novo);
    return papeis;
  });
}

/** Faz tudo da fila mesmo que um falhe, e só no fim acusa o erro: uma lista com problema não segura as outras. */
async function todos(tarefas: (() => Promise<unknown>)[]): Promise<void> {
  let falha: unknown;
  for (const tarefa of tarefas) {
    try { await tarefa(); } catch (erro) { falha ??= erro; }
  }
  if (falha) throw falha;
}

/**
 * Leva os papéis do espaço para as listas dele, uma transação por lista: não há limite de listas.
 * As que já estão certas são puladas, então repetir depois de uma falha continua de onde parou.
 */
export async function recalcularEspaco(db: Firestore, empresaId: string, espacoId: string): Promise<void> {
  const papeisEspaco = await conferirEspaco(db, empresaId, espacoId);
  const listas = await db.collection(`empresas/${empresaId}/listas`).where('espacoId', '==', espacoId).get();
  const erradas = listas.docs.filter((d) => !isDeepStrictEqual(d.get('papeisEspaco'), Object.fromEntries(papeisEspaco))
    || !isDeepStrictEqual(d.get('leitores'), leitoresDe(papeisDe(d.get('papeis')), papeisEspaco)));
  await todos(erradas.map((d) => () => recalcularLista(db, empresaId, d.id)));
}

/** Espaços e listas em que a pessoa aparece. */
async function ondeAparece(db: Firestore, empresaId: string, uid: string): Promise<{ espacos: string[]; listas: string[] }> {
  const espacos = db.collection(`empresas/${empresaId}/espacos`);
  const listas = db.collection(`empresas/${empresaId}/listas`);
  const comPapel = (campo: string): [FieldPath, 'in', Papel[]] => [new FieldPath(campo, uid), 'in', [...PAPEIS]];
  const buscas = [
    espacos.where(...comPapel('papeis')), espacos.where('criadores', 'array-contains', uid),
    listas.where(...comPapel('papeis')), listas.where(...comPapel('papeisEspaco')), listas.where('leitores', 'array-contains', uid),
  ];
  const ids = (await Promise.all(buscas.map((b) => b.select().get()))).map((r) => r.docs.map((d) => d.id));
  return { espacos: [...new Set(ids.slice(0, 2).flat())], listas: [...new Set(ids.slice(2).flat())] };
}

/**
 * Convite aceito: dá os papéis dele a quem entrou e apaga o convite.
 * Começa do zero: acesso de uma passagem anterior pela empresa sai, mesmo que a limpeza da saída tenha atrasado.
 * O convite é o último a sair; se algo falhar antes, ele continua lá e repetir refaz tudo.
 */
export async function aplicarConvite(db: Firestore, empresaId: string, uid: string, email: string): Promise<void> {
  const id = email.toLowerCase();
  if (!idValido(id) || !idValido(uid)) return;
  const caminho = `empresas/${empresaId}/convites/${id}`;
  const [convite, membro] = await db.getAll(db.doc(caminho), db.doc(`empresas/${empresaId}/membros/${uid}`));
  if (!convite?.exists || !membro?.exists) return;
  // Só para a própria pessoa convidada.
  const doMembro: unknown = membro.get('email');
  if (typeof doMembro !== 'string' || doMembro.toLowerCase() !== id || convite.get('email') !== id) return;

  const espacos = papeisDe(convite.get('papeisEspaco'));
  const listas = papeisDe(convite.get('papeisLista'));
  const antes = await ondeAparece(db, empresaId, uid);
  const entrada = (papel?: Papel): Entrada => ({ uid, convite: caminho, ...(papel && { papel }) });
  const todosEspacos = [...new Set([...antes.espacos, ...espacos.keys()])];
  await todos(todosEspacos.map((e) => () => conferirEspaco(db, empresaId, e, entrada(espacos.get(e)))));
  await todos([...new Set([...antes.listas, ...listas.keys()])].map((l) => async () => {
    await recalcular(db, empresaId, l, undefined, entrada(listas.get(l)));
    await conferirAssinantes(db, empresaId, l);
  }));
  await todos(todosEspacos.map((e) => () => recalcularEspaco(db, empresaId, e)));
  // Se o convite mudou enquanto isso, o apagar falha de propósito: o aviso é repetido e vale a versão nova.
  await convite.ref.delete({ lastUpdateTime: convite.updateTime });
}

/** Tira de tudo quem saiu da empresa. Se a pessoa já voltou, quem limpa é `aplicarConvite`. */
export async function limparMembro(db: Firestore, empresaId: string, uid: string): Promise<void> {
  if (!idValido(uid)) return;
  const membro = db.doc(`empresas/${empresaId}/membros/${uid}`);
  if ((await membro.get()).exists) return;
  const { espacos, listas } = await ondeAparece(db, empresaId, uid);
  // Os cálculos já deixam de fora quem não é membro; basta refazê-los.
  await todos(espacos.map((e) => () => conferirEspaco(db, empresaId, e)));
  await todos(listas.map((l) => () => recalcularLista(db, empresaId, l)));
  await todos(espacos.map((e) => () => recalcularEspaco(db, empresaId, e)));
  // Os aparelhos ficam abaixo do cadastro e não somem com ele; sem isto continuariam recebendo avisos.
  const aparelhos = await membro.collection('aparelhos').select().get();
  await Promise.all(aparelhos.docs.map((a) => a.ref.delete()));
}

const MUDAM_ACESSO = ['espacoId', 'papeis', 'campos', 'referencias', 'estruturaPor', 'duplicadaDe'];

/** Diz o que fazer com um aviso de lista, sem ler o banco: a maioria (nome, conclusão) não mexe em acesso. */
export function avisoDeLista(antes: DocumentData | undefined, depois: DocumentData | undefined): 'nada' | 'recalcular' | 'assinantes' {
  if (!antes || !depois || MUDAM_ACESSO.some((c) => !isDeepStrictEqual(antes[c], depois[c]))) return 'recalcular';
  // Gravação do próprio servidor deixa a conta certa e não precisa de outra volta.
  if (!isDeepStrictEqual(depois.leitores, leitoresDe(papeisDe(depois.papeis), papeisDe(depois.papeisEspaco)))) return 'recalcular';
  return textos(antes.leitores).some((uid) => !textos(depois.leitores).includes(uid)) ? 'assinantes' : 'nada';
}

export { conferirAssinantes };
