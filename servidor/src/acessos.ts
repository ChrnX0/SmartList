// Espalha os acessos: quem lê cada lista, direto, pelo espaço ou por referência.
//
// Os avisos do banco chegam repetidos, fora de ordem e ao mesmo tempo. Por isso nada aqui confia no aviso:
// cada função relê o estado atual numa transação e grava só o que mudou. Rodar de novo não faz mal.
//
// Dois documentos ficam guardados em listas/{listaId}/servidor, fechado ao app pelas regras:
//   referencias   bloqueados: campos que nunca mais apontam para outra lista
//                 aprovadas: referências conferidas, com a pessoa de quem cada uma depende e o estado dela
//                 assinadoPor: as pessoas de quem esta lista depende, para achá-la a partir da pessoa
//                 alvos e leitores: o que esta lista já somou na conta das listas de destino
//                 papeisCopiados: a lista original já foi conferida, e a cópia de acesso já foi decidida
//                 repassar: há novidade que as cópias desta lista ainda não herdaram; vazio quando já herdaram
//   leitoresRef   contagem: por pessoa, quantas listas dela apontam para esta
//                 assinantes e suspensos: por lista que aponta para esta, as pessoas de quem a referência depende;
//                 em `assinantes` as que sustentam a referência, em `suspensos` as que não leem esta lista agora
//
// De quem a referência depende: de quem assinou por último sem organizar (`por`) e, na falta dela, de quem criou a lista
// (`criador`). Vale enquanto UMA das duas ler o destino, por papel ou por organizar, conferido na transação que grava.
// Ex.: Otto organiza, muda o nome do campo que a Carla fez e depois é rebaixado: a referência passa a valer pela Carla.
// Nada é trocado quando uma perde e a outra assume: a conta olha as duas, e por isso não importa a ordem dos avisos.
// O ataque que a assinatura impede: criar uma lista que aponta para outra proibida e esperar alguém que pode ler mexer nela.
// Quem criou só sustenta a referência que ele mesmo poderia ter feito. Se não lê, a que ele pôs é apagada para sempre.
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { FieldPath, type DocumentData, type DocumentSnapshot, type Firestore, type Timestamp } from './banco.js';
import { aponta, camposDe, idValido, leitoresDe, PAPEIS, papeisDe, textos, versoesQueValem, type Papel } from './conferir.js';

/** Uma lista de verdade tem um ou dois campos de referência. O teto impede uma lista inventada de custar caro. */
const MAXIMO_REFERENCIAS = 20;

/**
 * Referência que o servidor conferiu. `por` é quem a assinou: ela vale enquanto essa pessoa ler o destino.
 * Se era organizadora (`organizador`), vale sempre, e outra organizadora assinar depois não muda isso. Mas, se depois mexe no
 * campo, pela primeira vez, alguém que já perdeu o cargo quando o servidor olha, passa a depender dessa pessoa e de quem criou
 * a lista. Na cópia que segue a original, isso não muda.
 * `criador`: quem criou a lista, e sustenta a referência quando `por` não lê. Na cópia, é o criador da original.
 * `estado` é só o de `por`; se a referência vale, quem diz é `referenciaVale`:
 *   vale       `por` lê o destino, ou saiu da empresa enquanto lia
 *   suspensa   já valeu; `por` não lê mais o destino. O campo continua lá
 *   indecisa   nunca valeu por `por`, que tem convite a aplicar
 */
export interface Aprovada {
  campo: string; lista: string; por: string; criador: string | null; organizador: boolean; assinaram: string[]; estado: 'vale' | 'suspensa' | 'indecisa';
}

/**
 * A referência dá leitura do destino? `le` diz se a pessoa o lê agora, por papel ou por organizar; nulo: não é mais membro.
 * Quem saiu da empresa não derruba o que valia, mas também não sustenta nada como criador. Os avisos usam a mesma conta.
 */
export const referenciaVale = (a: Aprovada, le: (uid: string, lista: string) => boolean | null): boolean =>
  (a.estado === 'vale' && (a.organizador || le(a.por, a.lista) !== false))
  || (!a.organizador && !!a.criador && le(a.criador, a.lista) === true);

/** `espera`: a lista original, que precisa ser conferida antes. `repassar`: marca de novidade a levar às cópias. */
interface Resposta { espera?: string; repassar?: string | null }

/** Entrada de alguém pelo convite: o acesso antigo dessa pessoa sai, e entra `papel`, se houver. */
interface Entrada { uid: string; convite: DocumentSnapshot; papel?: Papel }

/** Lê documentos em grupo dentro da transação, cada um uma vez só. */
function leitor(db: Firestore, tx: FirebaseFirestore.Transaction) {
  const lidos = new Map<string, DocumentSnapshot>();
  return {
    async buscar(caminhos: string[]) {
      const faltam = [...new Set(caminhos)].filter((c) => !lidos.has(c));
      if (faltam.length === 0) return;
      for (const d of await tx.getAll(...faltam.map((c) => db.doc(c)))) lidos.set(d.ref.path, d);
    },
    lido: (caminho: string) => lidos.has(caminho),
    existe: (caminho: string) => lidos.get(caminho)?.exists === true,
    dados: (caminho: string): DocumentData => lidos.get(caminho)?.data() ?? {},
  };
}

const aprovadasDe = (v: unknown): Aprovada[] => (Array.isArray(v) ? (v as Aprovada[]).map((a) => ({ ...a, criador: a.criador ?? null, assinaram: [...a.assinaram] })) : []);

/** Endereço do convite de um membro. O nome do documento é o e-mail em minúsculas. */
function caminhoConvite(empresaId: string, membro: DocumentData): string[] {
  const id = typeof membro.email === 'string' ? membro.email.toLowerCase() : '';
  return idValido(id) ? [`empresas/${empresaId}/convites/${id}`] : [];
}

/** É o mesmo convite, criado na mesma hora? Cancelado e feito de novo é outro, com o mesmo endereço. */
const mesmoConvite = (a: DocumentSnapshot | undefined, b: DocumentSnapshot) => a?.exists === true && !!b.createTime && a.createTime?.isEqual(b.createTime) === true;

/**
 * Recalcula uma lista e o que ela muda nas listas de destino, tudo numa transação: ou vale tudo, ou nada.
 * Se a lista é cópia de outra que ainda não está em `vistas`, não grava nada e devolve o nome da original,
 * que precisa ser conferida antes.
 */
async function recalcular(db: Firestore, empresaId: string, listaId: string, vistas: Set<string>, versao?: DocumentData): Promise<Resposta> {
  const empresa = `empresas/${empresaId}`;
  const cLista = (l: string) => `${empresa}/listas/${l}`;
  const cRefs = (l: string) => `${cLista(l)}/servidor/referencias`;
  const cContagem = (l: string) => `${cLista(l)}/servidor/leitoresRef`;
  const cEspaco = (v: unknown) => (idValido(v) ? [`${empresa}/espacos/${v}`] : []);
  const cMembro = (uid: string) => `${empresa}/membros/${uid}`;

  return db.runTransaction<Resposta>(async (tx) => {
    const { buscar, lido, existe, dados } = leitor(db, tx);

    // 1. A lista e o que o servidor guardou dela.
    await buscar([cLista(listaId), cRefs(listaId), cContagem(listaId)]);
    const existeLista = existe(cLista(listaId));
    if (!existeLista && !existe(cRefs(listaId))) return {};
    const lista = dados(cLista(listaId));
    const guardado = dados(cRefs(listaId));
    // `duplicadaDe` vem do aparelho e pode ser mentira: dela só se herda restrição, nunca leitura.
    const original = idValido(lista.duplicadaDe) && lista.duplicadaDe !== listaId ? lista.duplicadaDe : null;
    if (original && guardado.papeisCopiados !== true && !vistas.has(original)) return { espera: original };

    // A versão do aviso também é conferida: se outra pessoa assinou por cima antes de o servidor olhar,
    // é nela que está o nome de quem pôs a referência.
    const versoes = existeLista ? [lista, ...(versao ? [versao] : [])] : [];
    const destinos = [...new Set(versoes.flatMap((v) => camposDe(v).map((c) => c.listaRef).filter(idValido)))].slice(0, MAXIMO_REFERENCIAS);
    const alvosAntes = textos(guardado.alvos);
    const aprovadas = aprovadasDe(guardado.aprovadas);
    // Todo destino em que esta lista pode ter deixado alguma conta ou dependência.
    const destinosAntes = [...new Set([...alvosAntes, ...aprovadas.map((a) => a.lista)])];
    const origem = guardado.papeisCopiados !== true ? original : null;

    // 2. O espaço, a lista de origem e as de destino.
    await buscar([
      ...cEspaco(lista.espacoId), ...(original ? [cRefs(original)] : []), ...(origem ? [cLista(origem)] : []),
      ...destinos.map(cLista), ...[...destinos, ...destinosAntes].map(cContagem), ...alvosAntes.map(cLista),
    ]);
    const daOriginal = original ? dados(cRefs(original)) : {};
    const aprovadasDaOriginal = aprovadasDe(daOriginal.aprovadas);
    const papeisDoEspaco = (l: DocumentData) => papeisDe(cEspaco(l.espacoId).map(dados)[0]?.papeis);
    const papeisOrigem = papeisDe(origem ? dados(cLista(origem)).papeis : null);

    // 3. O espaço dessas listas e o cadastro de todo mundo citado: só membro tem acesso.
    // As regras garantem: é a conta que criou a lista, e o app não muda isso depois.
    const criador = idValido(lista.criadoPor) ? lista.criadoPor : null;
    const assinantes = [...new Set([...versoes.map((v) => v.estruturaPor).filter(idValido), ...(criador && destinos.length > 0 ? [criador] : []),
      ...[...aprovadas, ...aprovadasDaOriginal].filter((a) => !a.organizador).map((a) => a.por)])];
    const citados = [...papeisDe(lista.papeis).keys(), ...papeisDoEspaco(lista).keys(), ...papeisOrigem.keys(), ...assinantes,
      ...(criador && origem ? [criador] : []),
      ...[...aprovadas, ...aprovadasDaOriginal].flatMap((a) => (!a.organizador && a.criador ? [a.criador] : []))];
    await buscar([...destinos, ...(origem ? [origem] : [])].flatMap((l) => cEspaco(dados(cLista(l)).espacoId)).concat(citados.map(cMembro)));
    const ehMembro = (uid: string) => existe(cMembro(uid));
    const ehOrganizador = (uid: string) => dados(cMembro(uid)).organizador === true;
    const soMembros = (p: Map<string, Papel>) => new Map([...p].filter(([uid]) => ehMembro(uid)));
    /** Conta papel direto e pelo espaço. `leitoresRef` nunca conta: senão a referência se justificaria sozinha. */
    const recebeu = (uid: string, l: string) => ehMembro(uid) && existe(cLista(l))
      && (papeisDe(dados(cLista(l)).papeis).has(uid) || papeisDoEspaco(dados(cLista(l))).has(uid));

    // 4. Quem assinou, ou criou a lista, e não lê algum destino pode ter um convite a caminho.
    const convitesDe = (uid: string) => (ehMembro(uid) && !ehOrganizador(uid) ? caminhoConvite(empresaId, dados(cMembro(uid))) : []);
    await buscar(assinantes.filter((uid) => destinos.some((l) => !recebeu(uid, l))).flatMap(convitesDe));
    const temConvite = (uid: string) => convitesDe(uid).map(dados).some((c) => papeisDe(c.papeisEspaco).size + papeisDe(c.papeisLista).size > 0);

    // ---------- Quem lê esta lista ----------
    const papeis = soMembros(papeisDe(lista.papeis));
    if (origem && criador && ((ehMembro(criador) && ehOrganizador(criador)) || recebeu(criador, origem))) {
      for (const [uid, papel] of soMembros(papeisOrigem)) if (!papeis.has(uid)) papeis.set(uid, papel);
    }
    const papeisEspaco = soMembros(papeisDoEspaco(lista));
    const leitores = leitoresDe(papeis, papeisEspaco);

    // ---------- Referências ----------
    // A cópia herda os bloqueios da original para sempre.
    const bloqueados = new Set([...textos(guardado.bloqueados), ...textos(daOriginal.bloqueados)]);
    const le = (uid: string, l: string) => (ehMembro(uid) && ehOrganizador(uid)) || recebeu(uid, l);
    const busca = (onde: Aprovada[], campo: string, l: string) => onde.find((a) => a.campo === campo && a.lista === l);

    const temDestino = (l: string) => destinos.includes(l) && existe(cLista(l));
    /** Vale pela pessoa que assinou ou pela que criou a lista. */
    const vale = (a: Aprovada) => temDestino(a.lista) && referenciaVale(a, (uid, l) => (ehMembro(uid) ? le(uid, l) : null));

    /** Situação de quem assinou uma referência já registrada. Nulo: ela nunca valeu, e ninguém a sustenta. */
    const situacao = (a: Aprovada): Aprovada['estado'] | null => {
      if (!temDestino(a.lista)) return a.estado === 'indecisa' ? null : 'suspensa';
      if (a.organizador || le(a.por, a.lista)) return 'vale';
      if (a.estado === 'indecisa') return ehMembro(a.por) && temConvite(a.por) ? 'indecisa' : vale(a) ? 'suspensa' : null;
      // Quem saiu da empresa não derruba o que valia: os outros ainda usam o campo. E não reativa o suspenso.
      return ehMembro(a.por) ? 'suspensa' : a.estado;
    };

    /** Confere um campo de uma versão assinada por `assinante`. Nulo: nunca foi permitido, e deve ser apagado. */
    const conferir = (assinante: unknown, campo: Record<string, unknown>): Aprovada | null => {
      const { id, listaRef } = campo;
      if (!idValido(assinante) || typeof id !== 'string' || id === '' || bloqueados.has(id) || !idValido(listaRef)) return null;
      let a = busca(aprovadas, id, listaRef);
      const existeDestino = temDestino(listaRef);
      if (!a && !existeDestino) return null; // vale também para o que passa do teto
      const organizador = ehMembro(assinante) && ehOrganizador(assinante);
      const semBase = !le(assinante, listaRef);

      // Na cópia feita pela organizadora, ou pela mesma pessoa, a referência depende de quem a pôs na original.
      // Se quem criou a cópia não é organizador, a referência é dele e a original não muda isso.
      const herdada = busca(aprovadasDaOriginal, id, listaRef);
      const criou = assinante === criador;
      const ehDoCriador = (r: Aprovada) => !r.organizador && (r.por === criador || r.criador === criador);
      const segueOriginal = (r: Aprovada) => !!herdada && !herdada.organizador && !ehDoCriador(r);
      if (herdada && !herdada.organizador && (a ? segueOriginal(a) && (a.por !== herdada.por || a.criador !== herdada.criador)
        : organizador || (assinante === herdada.por && semBase))) {
        // Só a cópia de quem organiza pode valer pelo criador da original: `duplicadaDe` pode ser mentira.
        const nova = {
          ...herdada, criador: a || organizador ? herdada.criador : criador, assinaram: [...(a?.assinaram ?? []), ...(organizador ? [assinante] : [])],
        };
        if (a) Object.assign(a, nova); else aprovadas.push(a = nova);
      }
      // O que é de quem criou esta lista depende só dele. O nulo é de registro antigo, de antes de `criador` existir.
      if (a && (a.por === criador || (a.criador === null && !segueOriginal(a)))) a.criador = criador;

      if (a?.por !== assinante && !a?.assinaram.includes(assinante)) {
        // Pelas regras, só quem organizava mexe nos campos de lista alheia. Se já não organiza nem lê, a posse é dela, mas
        // suspensa: a referência vale por quem criou a lista, se essa pessoa lê o destino agora. Se o servidor nem viu a criação,
        // confere primeiro como se fosse a assinatura de quem criou.
        const soMexeu = existeDestino && semBase && !criou;
        if (soMexeu && !a && criador) a = conferir(criador, campo) ?? undefined;
        const espera = semBase && ehMembro(assinante) && temConvite(assinante);
        if (existeDestino && semBase && !espera && !(soMexeu && a)) return null;
        const nova: Aprovada = {
          campo: id, lista: listaRef, por: assinante, criador: criou ? criador : a?.criador ?? criador, organizador,
          assinaram: [...(a?.assinaram ?? []), assinante], estado: soMexeu && a ? 'suspensa' : espera ? 'indecisa' : 'vale',
        };
        // Mexer não muda de quem depende a cópia que segue a original, nem aprova o que ainda espera um convite.
        // E a assinatura de quem criou, se chega depois, não tira a de quem mexeu: as duas já contam.
        const jaConta = a && (criou ? !semBase && !herdada && !a.organizador && a.criador === criador && a.estado !== 'indecisa'
          : segueOriginal(a) || (a.estado === 'indecisa' && (semBase || a.por === criador)));
        if (!a) aprovadas.push(a = nova);
        // Só organizador muda os campos depois. Assinatura de quem criou é a da criação: a referência é dela,
        // mesmo que o aviso tenha chegado depois da edição da organizadora.
        else if (existeDestino && !organizador && !jaConta) Object.assign(a, nova);
        else if (!semBase || jaConta) a.assinaram.push(assinante);
      }
      const estado = a && situacao(a);
      if (!a || !estado) return null;
      a.estado = estado;
      return a;
    };
    // Primeiro bloqueia, olhando todas as versões, também as que perderam; depois monta os campos. Bloqueio ganha de aprovação.
    for (const v of versoes) {
      for (const c of camposDe(v)) if (aponta(c) && !conferir(v.estruturaPor, c) && typeof c.id === 'string' && c.id !== '') bloqueados.add(c.id);
    }

    const referencias = new Set<string>();
    // Por destino, as pessoas de quem esta lista depende: as que a sustentam e as que não leem.
    const dependencias = { assinantes: new Map<string, Set<string>>(), suspensos: new Map<string, Set<string>>() };
    // Só a versão que vale de cada campo dá leitura, e só ela é gravada: a que perdeu poderia manter aberta uma ligação
    // que alguém já removeu.
    const campos = Array.isArray(lista.campos) ? versoesQueValem(lista.campos).map((c) => {
      const campo = camposDe({ campos: [c] })[0];
      if (!campo || !aponta(campo)) return c;
      const a = conferir(lista.estruturaPor, campo);
      if (!a) {
        const { listaRef: _fora, ...resto } = campo;
        return { ...resto, removido: true };
      }
      if (campo.tipo === 'referencia' && campo.removido !== true) {
        if (vale(a)) referencias.add(a.lista);
        if (!a.organizador && a.lista !== listaId) {
          const depender = (uid: string, sustenta: boolean) => {
            const mapa = dependencias[sustenta ? 'assinantes' : 'suspensos'];
            mapa.set(a.lista, (mapa.get(a.lista) ?? new Set()).add(uid));
          };
          depender(a.por, a.estado === 'vale');
          if (a.criador && a.criador !== a.por) depender(a.criador, le(a.criador, a.lista));
        }
      }
      return c; // se não vale, o campo fica como está, mas não entra em `referencias`
    }) : lista.campos;

    // Bloqueio novo, ou referência que passou a depender de uma pessoa: as cópias, se houver, precisam saber.
    const ficam = aprovadas.filter((a) => !bloqueados.has(a.campo));
    const antigas = aprovadasDe(guardado.aprovadas);
    const novidade = bloqueados.size > textos(guardado.bloqueados).length
      || ficam.some((a) => !a.organizador && busca(antigas, a.campo, a.lista)?.por !== a.por);
    const temCopia = async () => !(await tx.get(db.collection(`${empresa}/listas`).where('duplicadaDe', '==', listaId).limit(1))).empty;
    const repassar: string | null = novidade && await temCopia() ? randomUUID() : guardado.repassar ?? null;

    // ---------- Gravar só o que mudou ----------
    const alvos = [...referencias].filter((l) => l !== listaId).sort();
    const dependeDe = [...dependencias.assinantes, ...dependencias.suspensos];
    for (const alvo of new Set([...destinosAntes, ...alvos, ...dependeDe.map(([l]) => l)])) {
      if (!lido(cContagem(alvo))) throw new Error('Conta de leitores não lida'); // gravar por cima apagaria a dos outros
      const conta = dados(cContagem(alvo));
      const contagem: Record<string, number> = { ...conta.contagem };
      const somar = (uids: string[], n: number) => { for (const uid of uids) contagem[uid] = (contagem[uid] ?? 0) + n; };
      if (alvosAntes.includes(alvo)) somar(textos(guardado.leitores), -1);
      if (alvos.includes(alvo)) somar(leitores, 1);
      for (const [uid, n] of Object.entries(contagem)) if (n <= 0) delete contagem[uid];
      const nova: DocumentData = { contagem };
      for (const tipo of ['assinantes', 'suspensos'] as const) {
        nova[tipo] = { ...conta[tipo] };
        delete nova[tipo][listaId];
        const pessoas = dependencias[tipo].get(alvo);
        if (pessoas) nova[tipo][listaId] = [...pessoas].sort();
      }
      if (!isDeepStrictEqual(nova, { contagem: {}, assinantes: {}, suspensos: {}, ...conta })) tx.set(db.doc(cContagem(alvo)), nova);
      const leitoresRef = Object.keys(contagem).sort();
      if (existe(cLista(alvo)) && !isDeepStrictEqual(dados(cLista(alvo)).leitoresRef, leitoresRef)) tx.update(db.doc(cLista(alvo)), { leitoresRef });
    }

    const guardar = {
      bloqueados: [...bloqueados].sort(), aprovadas: ficam, alvos,
      assinadoPor: [...new Set(dependeDe.flatMap(([, uids]) => [...uids]))].sort().map((uid) => chaveAssinante(empresaId, uid)), leitores: alvos.length > 0 ? leitores : [],
      papeisCopiados: guardado.papeisCopiados === true || origem !== null, repassar,
    };
    const vazio = { bloqueados: [], aprovadas: [], alvos: [], assinadoPor: [], leitores: [], papeisCopiados: false, repassar: null };
    if (!isDeepStrictEqual(guardar, { ...vazio, ...guardado })) tx.set(db.doc(cRefs(listaId)), guardar);

    if (!existeLista) return { repassar };
    const novo: DocumentData = {
      papeis: Object.fromEntries(papeis), papeisEspaco: Object.fromEntries(papeisEspaco), leitores,
      leitoresRef: Object.keys(dados(cContagem(listaId)).contagem ?? {}).sort(), referencias: [...referencias], campos,
    };
    const mudou = Object.fromEntries(Object.entries(novo).filter(([campo, valor]) => !isDeepStrictEqual(valor, lista[campo])));
    if (Object.keys(mudou).length > 0) tx.update(db.doc(cLista(listaId)), mudou);
    return { repassar };
  });
}

/**
 * Recalcula a lista, conferindo antes a original, se ela for cópia, e a original da original.
 * `vistas` guarda por onde já passou: com listas em círculo, para em vez de girar sem fim.
 */
async function comOriginal(db: Firestore, empresaId: string, listaId: string, versao?: DocumentData, vistas = new Set<string>()): Promise<Resposta> {
  vistas.add(listaId);
  let resposta = await recalcular(db, empresaId, listaId, vistas, versao);
  while (resposta.espera) {
    await comOriginal(db, empresaId, resposta.espera, undefined, vistas);
    resposta = await recalcular(db, empresaId, listaId, vistas, versao);
  }
  return resposta;
}

/**
 * Recalcula a lista e, só se houver novidade, as cópias dela; cada cópia faz o mesmo com as suas.
 * A marca sai no fim: se algo falhar antes, repetir recomeça daqui. `feitas` impede giro com listas em círculo.
 */
async function refazer(db: Firestore, empresaId: string, listaId: string, versao?: DocumentData, feitas = new Set<string>()): Promise<void> {
  const { repassar } = await comOriginal(db, empresaId, listaId, versao);
  if (!repassar || feitas.has(repassar)) return;
  feitas.add(repassar);
  const listas = db.collection(`empresas/${empresaId}/listas`);
  const copias = await listas.where('duplicadaDe', '==', listaId).select().get();
  await todos(copias.docs.map((c) => () => refazer(db, empresaId, c.id, undefined, feitas)));
  const guardado = listas.doc(`${listaId}/servidor/referencias`);
  await db.runTransaction(async (tx) => {
    // Marca diferente é novidade que chegou no meio: fica para quem a pôs.
    if ((await tx.get(guardado)).get('repassar') === repassar) tx.update(guardado, { repassar: null });
  });
}

/** Diz se cada pessoa lê cada lista por papel ou por ser organizadora. Nulo: não é mais membro. */
export async function quemLe(db: Firestore, empresaId: string, uids: string[], listas: string[]): Promise<(uid: string, lista: string) => boolean | null> {
  const ler = async (caminhos: string[]) => new Map(caminhos.length === 0 ? []
    : (await db.getAll(...[...new Set(caminhos)].map((c) => db.doc(`empresas/${empresaId}/${c}`)))).map((d) => [d.id, d.data()]));
  const [membros, dadosListas] = await Promise.all([ler(uids.map((u) => `membros/${u}`)), ler(listas.map((l) => `listas/${l}`))]);
  const espacos = await ler([...dadosListas.values()].map((l) => l?.espacoId).filter(idValido).map((e) => `espacos/${e}`));
  return (uid, l) => {
    const membro = membros.get(uid);
    if (!membro) return null;
    const lista = dadosListas.get(l);
    return membro.organizador === true || papeisDe(lista?.papeis).has(uid) || papeisDe(espacos.get(lista?.espacoId)?.papeis).has(uid);
  };
}

/**
 * Listas que dependem de alguém ler esta: recalcula só aquelas em que a pessoa perdeu a leitura, ou a recuperou.
 * As já acertadas saem da conta, então repetir depois de uma falha continua de onde parou.
 */
export async function conferirAssinantes(db: Firestore, empresaId: string, listaId: string): Promise<void> {
  const conta = (await db.doc(`empresas/${empresaId}/listas/${listaId}/servidor/leitoresRef`).get()).data() ?? {};
  const valem = Object.entries<string[]>(conta.assinantes ?? {});
  const esperam = Object.entries<string[]>(conta.suspensos ?? {});
  const uids = [...valem, ...esperam].flatMap(([, u]) => u);
  if (uids.length === 0) return;
  const le = await quemLe(db, empresaId, uids, [listaId]);
  const mudaram = [
    ...valem.filter(([, u]) => u.some((uid) => le(uid, listaId) === false)),
    ...esperam.filter(([, u]) => u.some((uid) => le(uid, listaId) === true)),
  ].map(([l]) => l);
  await todos([...new Set(mudaram)].map((l) => () => refazer(db, empresaId, l)));
}

/** Uma busca por este texto acha as listas que dependem da pessoa, sem misturar empresas. */
const chaveAssinante = (empresaId: string, uid: string) => `${empresaId}/${uid}`;

/**
 * O mesmo, partindo da pessoa: ela entrou na empresa, usou o convite, ou passou a ser ou deixou de ser organizadora.
 * O que esperava o convite é sempre refeito, porque agora dá para decidir. E também o que vale ou pode valer por ela ter criado
 * a lista: são poucas, e refazer o que está certo não grava nada.
 */
export async function conferirAssinadasPor(db: Firestore, empresaId: string, uid: string): Promise<void> {
  if (!idValido(uid)) return;
  const achadas = await db.collectionGroup('servidor').where('assinadoPor', 'array-contains', chaveAssinante(empresaId, uid)).get();
  const dela = achadas.docs.map((d) => ({ lista: d.ref.parent.parent?.id ?? '', aprovadas: aprovadasDe(d.get('aprovadas')).filter((a) => (a.por === uid || a.criador === uid) && !a.organizador) }));
  if (dela.length === 0) return;
  const le = await quemLe(db, empresaId, [uid], dela.flatMap((d) => d.aprovadas.map((a) => a.lista)));
  const mudaram = dela.filter((d) => d.aprovadas.some((a) => a.por !== uid || a.estado === 'indecisa' || le(uid, a.lista) === (a.estado === 'suspensa')));
  await todos(mudaram.map((d) => () => recalcularLista(db, empresaId, d.lista)));
}

/**
 * Refaz os acessos de uma lista. `versao` é a que veio no aviso do banco: ela diz quem assinou antes,
 * mesmo que outra pessoa já tenha gravado por cima.
 */
export async function recalcularLista(db: Firestore, empresaId: string, listaId: string, versao?: DocumentData): Promise<void> {
  // Uma cópia com falha não pode atrasar a retirada de leitura nas listas que dependem desta.
  await todos([() => refazer(db, empresaId, listaId, versao), () => conferirAssinantes(db, empresaId, listaId)]);
}

/** Troca o papel direto de quem entrou pelo convite, sem conferir referências: isso vem depois de todos os papéis. */
async function trocarPapel(db: Firestore, empresaId: string, listaId: string, { uid, convite, papel }: Entrada): Promise<void> {
  const ref = db.doc(`empresas/${empresaId}/listas/${listaId}`);
  await db.runTransaction(async (tx) => {
    const [lista, membro, pendente] = await tx.getAll(ref, db.doc(`empresas/${empresaId}/membros/${uid}`), convite.ref);
    if (!lista?.exists) return;
    // Outro aviso igual já terminou e apagou o convite, ou ele foi cancelado: o que está na lista vale.
    if (membro?.exists && !mesmoConvite(pendente, convite)) return;
    const papeis = papeisDe(lista.get('papeis'));
    papeis.delete(uid);
    // Pessoa removida no meio do caminho: não entra.
    if (papel && membro?.exists) papeis.set(uid, papel);
    const novo = Object.fromEntries(papeis);
    if (!isDeepStrictEqual(novo, lista.get('papeis'))) tx.update(ref, { papeis: novo });
  });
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
    // Como em `trocarPapel`: se o convite não é mais este, o que está no espaço vale.
    const conviteVale = entrada ? mesmoConvite(await tx.get(entrada.convite.ref), entrada.convite) : false;
    for (const uid of papeis.keys()) if (!membros.has(uid)) papeis.delete(uid);
    criadores = criadores.filter((uid) => membros.has(uid));
    if (entrada && conviteVale && membros.has(entrada.uid)) {
      papeis.delete(entrada.uid);
      criadores = criadores.filter((uid) => uid !== entrada.uid);
      if (entrada.papel) papeis.set(entrada.uid, entrada.papel);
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
 * Primeiro entram todos os papéis; só depois as referências são conferidas, já com o acesso completo da pessoa.
 * `entrouEm` é a hora do cadastro que veio no aviso: convite feito depois dela é para quem já estava, e é de `somarConvite`.
 * Sem isso, um aviso de entrada repetido zeraria o acesso atual da pessoa.
 */
export async function aplicarConvite(db: Firestore, empresaId: string, uid: string, email: string, entrouEm?: Timestamp): Promise<void> {
  await usarConvite(db, empresaId, uid, email, entrouEm);
  // Sem convite pendente, o que dependia dele já pode ser decidido. Fica fora de `usarConvite` para ser
  // feito também na repetição, quando o convite já foi apagado.
  await conferirAssinadasPor(db, empresaId, uid);
}

async function usarConvite(db: Firestore, empresaId: string, uid: string, email: string, entrouEm?: Timestamp): Promise<void> {
  const id = email.toLowerCase();
  if (!idValido(id) || !idValido(uid)) return;
  const caminho = `empresas/${empresaId}/convites/${id}`;
  const [convite, membro] = await db.getAll(db.doc(caminho), db.doc(`empresas/${empresaId}/membros/${uid}`));
  if (!convite?.exists || !membro?.exists) return;
  if (entrouEm && veioDepois(convite, entrouEm)) return;
  // Só para a própria pessoa convidada.
  const doMembro: unknown = membro.get('email');
  if (typeof doMembro !== 'string' || doMembro.toLowerCase() !== id || convite.get('email') !== id) return;

  const espacos = papeisDe(convite.get('papeisEspaco'));
  const listas = papeisDe(convite.get('papeisLista'));
  const antes = await ondeAparece(db, empresaId, uid);
  const entrada = (papel?: Papel): Entrada => ({ uid, convite, ...(papel && { papel }) });
  const todosEspacos = [...new Set([...antes.espacos, ...espacos.keys()])];
  await todos(todosEspacos.map((e) => () => conferirEspaco(db, empresaId, e, entrada(espacos.get(e)))));
  const todasListas = [...new Set([...antes.listas, ...listas.keys()])];
  await todos(todasListas.map((l) => () => trocarPapel(db, empresaId, l, entrada(listas.get(l)))));
  await todos(todasListas.map((l) => () => recalcularLista(db, empresaId, l)));
  await todos(todosEspacos.map((e) => () => recalcularEspaco(db, empresaId, e)));
  // Se o convite mudou enquanto isso, o apagar falha de propósito: o aviso é repetido e vale a versão nova.
  await convite.ref.delete({ lastUpdateTime: convite.updateTime });
}

const veioDepois = (convite: DocumentSnapshot, entrouEm: Timestamp) => !!convite.createTime && convite.createTime.valueOf() > entrouEm.valueOf();

/** O papel que pode mais; `PAPEIS` está do maior para o menor. */
const maior = (a: Papel | undefined, b: Papel): Papel => (a && PAPEIS.indexOf(a) <= PAPEIS.indexOf(b) ? a : b);

/**
 * Convite feito para quem já está na empresa: soma os papéis dele aos que a pessoa tem, e o apaga. Nunca baixa um papel
 * nem tira acesso. Quem ainda vai entrar, ou entrou depois do convite, é com `aplicarConvite`.
 * Repetir não faz mal: o convite só sai depois de todos os papéis dados, e sem ele não há o que somar.
 * `perdidoAte`: só a rotina diária usa. O aviso de quem entrou até essa hora já não chega mais, então o convite que ficou
 * também é somado. Nunca por `aplicarConvite`: ele começa do zero, e apagaria o acesso dado à mão depois da entrada.
 */
export async function somarConvite(db: Firestore, empresaId: string, id: string, perdidoAte?: Timestamp): Promise<void> {
  if (!idValido(id)) return;
  const empresa = db.doc(`empresas/${empresaId}`);
  // O cadastro guarda o e-mail como a pessoa o escreve, então a comparação não dá para fazer na busca.
  const membros = await empresa.collection('membros').select('email').get();
  const membro = membros.docs.find((m) => String(m.get('email')).toLowerCase() === id);
  if (!membro || !idValido(membro.id)) return;
  const convite = await empresa.collection('convites').doc(id).get();
  if (convite.exists) await somar(db, empresaId, convite, membro, perdidoAte);
  await conferirAssinadasPor(db, empresaId, membro.id);
}

async function somar(db: Firestore, empresaId: string, convite: DocumentSnapshot, membro: DocumentSnapshot, perdidoAte?: Timestamp): Promise<void> {
  if (convite.get('email') !== convite.id || !membro.createTime) return;
  const daEntrada = !veioDepois(convite, membro.createTime);
  if (daEntrada && !(perdidoAte && membro.createTime.valueOf() < perdidoAte.valueOf())) return;
  const uid = membro.id;
  /** Roda só se o convite e o cadastro ainda são os que foram lidos. Se mudaram, a mudança traz o próprio aviso. */
  const seVale = (fazer: (tx: FirebaseFirestore.Transaction, atual: DocumentSnapshot) => Promise<void>) => db.runTransaction(async (tx) => {
    const [c, m] = await tx.getAll(convite.ref, membro.ref);
    if (!c?.exists || !m?.exists || !convite.updateTime || !c.updateTime?.isEqual(convite.updateTime) || !m.createTime?.isEqual(membro.createTime!)) return;
    await fazer(tx, m);
  });
  const dar = (caminho: string, papel: Papel) => () => seVale(async (tx) => {
    const alvo = await tx.get(db.doc(`empresas/${empresaId}/${caminho}`));
    if (!alvo.exists) return;
    const atual = papeisDe(alvo.get('papeis')).get(uid);
    const novo = maior(atual, papel);
    if (novo !== atual) tx.update(alvo.ref, new FieldPath('papeis', uid), novo);
  });
  const espacos = [...papeisDe(convite.get('papeisEspaco'))].map(([id, papel]) => ({ id, papel }));
  const listas = [...papeisDe(convite.get('papeisLista'))].map(([id, papel]) => ({ id, papel }));
  await todos([...espacos.map(({ id, papel }) => dar(`espacos/${id}`, papel)), ...listas.map(({ id, papel }) => dar(`listas/${id}`, papel))]);
  // O convite sai antes de refazer as listas: se uma delas falhasse sempre, ele ficaria, e um papel tirado à mão voltaria a
  // cada repetição. Se parar aqui, nada se perde: a conta das listas lê os papéis já gravados, e o aviso delas ou a rotina a faz.
  await seVale(async (tx, atual) => {
    // Virar organizador só outro organizador decide, no app. O convite fica, sem papéis, para o app avisar quem o fez.
    // O da entrada já foi usado: a pessoa entrou organizando, e se hoje não organiza é porque alguém mudou isso depois.
    if (daEntrada || convite.get('organizador') !== true || atual.get('organizador') === true) tx.delete(convite.ref);
    else if (espacos.length + listas.length > 0) tx.update(convite.ref, { papeisEspaco: {}, papeisLista: {} });
  });
  await todos([...listas.map(({ id }) => () => recalcularLista(db, empresaId, id)), ...espacos.map(({ id }) => () => recalcularEspaco(db, empresaId, id))]);
}

/** Tira de tudo quem saiu da empresa. Se a pessoa já voltou, quem limpa é `aplicarConvite`. */
export async function limparMembro(db: Firestore, empresaId: string, uid: string): Promise<void> {
  if (!idValido(uid)) return;
  const membro = db.doc(`empresas/${empresaId}/membros/${uid}`);
  if ((await membro.get()).exists) return;
  // Os aparelhos e o Meu Dia ficam abaixo do cadastro e não somem com ele. Saem primeiro: se o resto falhar, os avisos já pararam.
  const dela = await Promise.all(['aparelhos', 'meu'].map((c) => membro.collection(c).select().get()));
  await Promise.all(dela.flatMap((c) => c.docs).map((d) => d.ref.delete()));
  const { espacos, listas } = await ondeAparece(db, empresaId, uid);
  // Os cálculos já deixam de fora quem não é membro; basta refazê-los.
  await todos([
    ...espacos.map((e) => () => conferirEspaco(db, empresaId, e)),
    ...listas.map((l) => () => recalcularLista(db, empresaId, l)),
    ...espacos.map((e) => () => recalcularEspaco(db, empresaId, e)),
    // Se ela já não aparece na lista que criou, só aqui para a referência que valia por ela. Por isso roda mesmo que uma conta acima falhe.
    // E a que esperava um convite dela não tem mais o que esperar.
    () => conferirAssinadasPor(db, empresaId, uid),
  ]);
}

const MUDAM_ACESSO = ['espacoId', 'papeis', 'campos', 'referencias', 'estruturaPor', 'duplicadaDe'];

/** Diz o que fazer com um aviso de lista, sem ler o banco: a maioria (nome, conclusão) não mexe em acesso. */
export function avisoDeLista(antes: DocumentData | undefined, depois: DocumentData | undefined): 'nada' | 'recalcular' | 'assinantes' {
  if (!antes || !depois || MUDAM_ACESSO.some((c) => !isDeepStrictEqual(antes[c], depois[c]))) return 'recalcular';
  // Gravação do próprio servidor deixa a conta certa e não precisa de outra volta.
  if (!isDeepStrictEqual(depois.leitores, leitoresDe(papeisDe(depois.papeis), papeisDe(depois.papeisEspaco)))) return 'recalcular';
  // Quem perdeu a leitura suspende referências; quem ganhou pode reativar.
  return isDeepStrictEqual(antes.leitores, depois.leitores) ? 'nada' : 'assinantes';
}
