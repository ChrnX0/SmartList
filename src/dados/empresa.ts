// De que empresa a pessoa participa, quem mais está nela e os convites, sempre atualizados pelo banco.
// O estado fica aqui, e não numa tela, porque as funções que gravam também precisam saber qual é a empresa.
import type { User } from 'firebase/auth';
import {
  collection, collectionGroup, deleteField, doc, FieldPath, getDocFromServer, onSnapshot, query, runTransaction, serverTimestamp,
  updateDoc, where, writeBatch, type DocumentReference, type Transaction, type Unsubscribe,
} from 'firebase/firestore';
import { useSyncExternalStore } from 'react';
import { lerEmail, nomeOuEmail } from '../dominio/convite';
import type { Convite, Empresa, Membro } from '../dominio/tipos';
import { auth, db } from './firebase';
import { ler } from './itens';
import { enviar, type Json } from './pendentes';

export interface EmpresaAtual { empresa: Empresa; eu: Membro; membros: Map<string, Membro> }
/** Convite para quem está usando o app. O `id` dele é o e-mail, então a empresa vai à parte. */
export type ConviteRecebido = Convite & { empresaId: string };

export interface Situacao {
  /**
   * `procurando`: ainda não se sabe; sem internet pode ficar assim. `sem-empresa`: o servidor confirmou que não há.
   * `falhou`: o servidor recusou a busca; o app continua tentando.
   */
  estado: 'procurando' | 'sem-empresa' | 'com-empresa' | 'falhou';
  atual: EmpresaAtual | null;
  /** Todas de que a pessoa participa. O nome vem vazio até ser lido. */
  empresas: { id: string; nome: string }[];
  /** Os que dá para aceitar: não traz os de empresa em que a pessoa já está. */
  convites: ConviteRecebido[];
  /** Quem foi convidado e ainda não entrou. Só organizador pode ver; para os outros, vazio. */
  convidados: Convite[];
  /** A empresa que está na tela, mesmo enquanto os dados dela carregam. */
  aberta: string | null;
  /** A lista de pessoas veio da cópia do aparelho, sem o servidor confirmar: pode faltar alguém. */
  daCopia: boolean;
}

// ---------- Estado ----------

const vazio = () => ({
  usuario: null as User | null,
  lidos: new Map<string, Membro>(), // o próprio cadastro, por empresa, como a escuta contou
  fora: new Set<string>(), // empresas de que a pessoa saiu, mas que a escuta ainda conta (ver conferirCadastro)
  meus: new Map<string, Membro>(), // `lidos` sem as de `fora`: é o que vale
  confirmado: false, // o servidor já respondeu "de quais empresas participo?"
  recebidos: null as ConviteRecebido[] | null, // null: ainda não se sabe
  empresas: new Map<string, Empresa>(),
  membros: new Map<string, Map<string, Membro>>(), // por empresa
  daCopia: new Set<string>(), // empresas com `membros` ainda sem confirmação do servidor
  feitos: new Map<string, Convite[]>(), // por empresa
  aberta: null as string | null, // a empresa que está na tela
  abrir: null as string | null, // a que deve abrir assim que o cadastro chegar
  idNova: null as string | null, // ver criarEmpresa
});
let d = vazio();

const PROCURANDO: Situacao = { estado: 'procurando', atual: null, empresas: [], convites: [], convidados: [], aberta: null, daCopia: false };
let situacao = PROCURANDO;
const observadores = new Set<() => void>();

function observar(avisar: () => void) {
  observadores.add(avisar);
  return () => void observadores.delete(avisar);
}

export const useSituacao = (): Situacao => useSyncExternalStore(observar, () => situacao);

/** A empresa aberta, ou null enquanto não se sabe ou se não há nenhuma. */
export const useEmpresa = (): EmpresaAtual | null => useSyncExternalStore(observar, () => situacao.atual);

function publicar(nova: Situacao = montar()) {
  situacao = nova;
  observadores.forEach((avisar) => avisar());
}

function montar(): Situacao {
  const id = aberta();
  const atual = id ? montarAtual(id) : null;
  const daCasa = new Set([...(atual?.membros.values() ?? [])].map((m) => m.email.toLowerCase()));
  return {
    estado: estadoDaBusca(id, atual),
    atual,
    empresas: [...d.meus.keys()].sort().map((e) => ({ id: e, nome: d.empresas.get(e)?.nome ?? '' })),
    // O convite aceito continua no banco até o servidor liberar as listas. Só dá para saber que ele já foi
    // aceito depois que o servidor diz de quais empresas a pessoa participa.
    convites: d.confirmado ? (d.recebidos ?? []).filter((c) => !d.meus.has(c.empresaId)) : [],
    convidados: (atual?.eu.organizador && d.feitos.get(atual.empresa.id) || []).filter((c) => !daCasa.has(c.email)),
    aberta: id,
    daCopia: id !== null && d.daCopia.has(id),
  };
}

function montarAtual(id: string): EmpresaAtual | null {
  const [empresa, eu, membros] = [d.empresas.get(id), d.meus.get(id), d.membros.get(id)];
  if (!empresa || !eu || !membros) return null;
  // Sem novidade, devolve o mesmo objeto: a tela que depende dele não refaz trabalho à toa.
  const antes = situacao.atual;
  if (antes?.empresa === empresa && antes.eu === eu && membros.get(eu.uid) === eu && antes.membros === membros) return antes;
  membros.set(eu.uid, eu); // na primeira vez sem internet, a cópia pode não ter a lista completa
  return { empresa, eu, membros };
}

function estadoDaBusca(id: string | null, atual: EmpresaAtual | null): Situacao['estado'] {
  if (atual) return 'com-empresa';
  if (id) return falhas.has(`empresas/${id}`) || falhas.has(`empresas/${id}/membros`) ? 'falhou' : 'procurando';
  if (d.confirmado) return d.recebidos || falhas.has('recebidos') ? 'sem-empresa' : 'procurando';
  return falhas.has('meus') ? 'falhou' : 'procurando';
}

// ---------- Qual empresa está aberta ----------

// Só o código da empresa, que não diz nada sobre ninguém; se a próxima pessoa não participa dela, é ignorado.
const CHAVE_ABERTA = 'smartlist:empresa';

function aberta(): string | null {
  if (d.abrir && d.meus.has(d.abrir)) {
    lembrar(d.abrir);
    d.abrir = null;
  }
  if (d.meus.size === 0) return null;
  if (!d.aberta || !d.meus.has(d.aberta)) lembrar([...d.meus.keys()].sort()[0]!);
  return d.aberta;
}

function lembrar(id: string) {
  d.aberta = id;
  try { localStorage.setItem(CHAVE_ABERTA, id); } catch { /* na próxima vez abre a primeira */ }
}

/** O servidor acabou de aceitar a pessoa nesta empresa: abre sem esperar a escuta, que pode estar muda. */
function entrou(id: string) {
  marcarFora(id, false);
  atualizarMeus();
  void conferirCadastro(id);
  abrirEmpresa(id);
}

/** Abre outra empresa da pessoa. Se ela acabou de entrar e o cadastro ainda não chegou, abre quando chegar. */
export function abrirEmpresa(id: string): void {
  d.abrir = id;
  sincronizar();
  publicar();
}

// ---------- Ouvir o banco ----------

const ouvindo = new Map<string, Unsubscribe>();
const falhas = new Set<string>();
let nova: ReturnType<typeof setTimeout> | undefined;
let tentativas = 0;

/**
 * Liga as escutas que faltam e desliga as que não servem mais: a pessoa pode entrar, sair e mudar de papel com o app aberto.
 * As que falharam só voltam com `repetir`: insistir a cada novidade daria recusas sem parar.
 */
function sincronizar(repetir = false) {
  if (!d.usuario) return;
  const { uid } = d.usuario;
  const email = d.usuario.email?.toLowerCase();
  const querer = new Map<string, () => Unsubscribe>([['meus', () => ouvirMeus(uid)]]);
  if (email) querer.set('recebidos', () => ouvirRecebidos(email));
  else d.recebidos = [];
  for (const id of d.meus.keys()) querer.set(`empresas/${id}`, () => ouvirEmpresa(id));
  const id = aberta();
  if (id) {
    querer.set(`empresas/${id}/membros`, () => ouvirMembros(id));
    // Pedir os convites sem ser organizador seria recusado.
    if (d.meus.get(id)!.organizador) querer.set(`empresas/${id}/convites`, () => ouvirFeitos(id));
    else d.feitos.delete(id);
  }
  for (const [chave, parar] of ouvindo) {
    if (querer.has(chave)) continue;
    parar();
    ouvindo.delete(chave);
  }
  for (const chave of falhas) if (!querer.has(chave)) falhas.delete(chave);
  // Da empresa de que a pessoa saiu, não fica nada.
  for (const lidos of [d.empresas, d.membros, d.feitos]) for (const e of lidos.keys()) if (!d.meus.has(e)) lidos.delete(e);
  for (const [chave, ligar] of querer) if (!ouvindo.has(chave) && (repetir || !falhas.has(chave))) ouvindo.set(chave, ligar());
}

/** O que toda escuta faz depois de guardar o que leu. A cópia do aparelho não prova que o servidor voltou a aceitar. */
function chegou(chave: string, daCopia: boolean) {
  if (!daCopia) {
    falhas.delete(chave);
    if (falhas.size === 0 && duvidosas().length === 0) tentativas = 0;
  }
  sincronizar();
  publicar();
}

const duvidosas = () => [...d.fora].filter((id) => d.lidos.has(id));

/** Cada nova tentativa espera o dobro da anterior, de 10 segundos até 5 minutos: a recusa pode ser definitiva. */
function repetirMaisTarde() {
  clearTimeout(nova);
  nova = setTimeout(() => {
    tentativas++;
    for (const id of d.fora) void conferirCadastro(id);
    sincronizar(true);
  }, Math.min(10_000 * 2 ** tentativas, 5 * 60_000));
}

// ---------- Saí desta empresa? ----------
// Medido no emulador: quando a pessoa é removida, a escuta "de quais empresas participo?" pode ficar muda. Com o app em
// duas abas, que dividem a mesma escuta, nem recarregar resolve. Por isso, a cada recusa, o app pergunta direto.

const chaveFora = (uid: string) => `smartlist:fora:${uid}`; // só códigos de empresa
const lerFora = (uid: string): string[] => {
  try { return JSON.parse(localStorage.getItem(chaveFora(uid)) ?? '[]') as string[]; } catch { return []; }
};

/** Guarda no aparelho para valer também nas outras abas e ao reabrir sem internet, quando não dá para perguntar. */
function marcarFora(id: string, saiu: boolean) {
  if (!d.usuario || d.fora.has(id) === saiu) return;
  if (saiu) d.fora.add(id);
  else d.fora.delete(id);
  try { localStorage.setItem(chaveFora(d.usuario.uid), JSON.stringify([...d.fora])); } catch { /* vale só nesta aba */ }
}

function atualizarMeus() {
  d.meus = new Map([...d.lidos].filter(([id]) => !d.fora.has(id)));
}

/** Só uma resposta do servidor tira ou devolve uma empresa. Sem internet, fica como está. */
async function conferirCadastro(id: string) {
  const estado = d;
  if (!d.usuario) return;
  let cadastro: Membro | null = null;
  try {
    const c = await getDocFromServer(doc(db, `empresas/${id}/membros/${d.usuario.uid}`));
    if (c.exists()) cadastro = ler<Membro>(c);
  } catch (erro) {
    // As regras deixam cada um ler o próprio cadastro: ser recusado quer dizer que ele não existe.
    if ((erro as { code?: string }).code !== 'permission-denied') {
      // Ela pode ter voltado por outro aparelho: sem nova pergunta, a empresa ficaria escondida até recarregar.
      if (estado === d && d.fora.has(id)) repetirMaisTarde();
      return;
    }
  }
  if (estado !== d) return; // trocou de pessoa no meio
  if (cadastro) d.lidos.set(id, cadastro);
  marcarFora(id, !cadastro);
  if (duvidosas().length > 0) repetirMaisTarde();
  atualizarMeus();
  sincronizar();
  publicar();
}

/** Outra aba descobriu que a pessoa saiu de uma empresa ou voltou para ela. */
function aoMudarFora(evento: StorageEvent) {
  if (!d.usuario || evento.key !== chaveFora(d.usuario.uid)) return;
  const antes = d.fora;
  d.fora = new Set(lerFora(d.usuario.uid));
  for (const id of antes) {
    if (d.fora.has(id)) continue;
    d.fora.add(id); // só volta depois de o servidor confirmar também aqui
    void conferirCadastro(id);
  }
  atualizarMeus();
  sincronizar();
  publicar();
}

/** O Firestore encerra a escuta que o servidor recusa. Fica o que já foi lido, e tenta de novo daqui a pouco. */
const aoFalhar = (chave: string) => (erro: unknown) => {
  console.error(erro);
  ouvindo.delete(chave);
  falhas.add(chave);
  repetirMaisTarde();
  // Recusa numa empresa quase sempre quer dizer que a pessoa saiu dela.
  if (d.usuario && chave.startsWith('empresas/') && ouvindo.has('meus')) {
    void conferirCadastro(chave.split('/')[1]!);
    ouvindo.get('meus')!(); // a que ficou muda; ligada de novo, volta a contar as novidades
    ouvindo.set('meus', ouvirMeus(d.usuario.uid));
  }
  publicar();
};

// Todas pedem também os avisos de metadados: é por eles que se sabe se a resposta é do servidor ou da
// cópia do aparelho. Uma cópia vazia não prova que não há empresa nem convite.
const comOrigem = { includeMetadataChanges: true };

function ouvirMeus(uid: string) {
  return onSnapshot(query(collectionGroup(db, 'membros'), where('uid', '==', uid)), comOrigem, (s) => {
    const { fromCache } = s.metadata;
    if (!d.confirmado || !fromCache || s.docChanges().length > 0) {
      d.lidos = new Map(s.docs.map((m) => [m.ref.parent.parent!.id, ler<Membro>(m)]));
      atualizarMeus();
    }
    if (!fromCache) {
      d.confirmado = true;
      for (const id of [...d.fora]) {
        // Se nem a escuta conta mais a empresa, não há o que ignorar. Se conta, só o servidor diz se a pessoa voltou.
        if (d.lidos.has(id)) void conferirCadastro(id);
        else marcarFora(id, false);
      }
    }
    chegou('meus', fromCache);
  }, aoFalhar('meus'));
}

function ouvirRecebidos(email: string) {
  return onSnapshot(query(collectionGroup(db, 'convites'), where('email', '==', email)), comOrigem, (s) => {
    if (!s.empty || !s.metadata.fromCache || d.recebidos) {
      d.recebidos = s.docs.map((c) => ({ ...ler<Convite>(c), empresaId: c.ref.parent.parent!.id }));
    }
    chegou('recebidos', s.metadata.fromCache);
  }, aoFalhar('recebidos'));
}

function ouvirEmpresa(id: string) {
  const chave = `empresas/${id}`;
  return onSnapshot(doc(db, chave), comOrigem, (s) => {
    if (s.exists()) d.empresas.set(id, ler<Empresa>(s));
    chegou(chave, s.metadata.fromCache);
  }, aoFalhar(chave));
}

function ouvirMembros(id: string) {
  const chave = `empresas/${id}/membros`;
  return onSnapshot(collection(db, chave), comOrigem, (s) => {
    d.membros.set(id, new Map(s.docs.map((m) => [m.id, ler<Membro>(m)])));
    if (s.metadata.fromCache) d.daCopia.add(id);
    else d.daCopia.delete(id);
    chegou(chave, s.metadata.fromCache);
  }, aoFalhar(chave));
}

function ouvirFeitos(id: string) {
  const chave = `empresas/${id}/convites`;
  return onSnapshot(collection(db, chave), comOrigem, (s) => {
    d.feitos.set(id, s.docs.map((c) => ler<Convite>(c)));
    chegou(chave, s.metadata.fromCache);
  }, aoFalhar(chave));
}

/** Começa a acompanhar a empresa de quem entrou. Devolve como parar, o que também esquece tudo o que foi lido. */
export function vigiarEmpresa(usuario: User): () => void {
  d = vazio();
  d.usuario = usuario;
  try { d.aberta = localStorage.getItem(CHAVE_ABERTA); } catch { /* abre a primeira */ }
  d.fora = new Set(lerFora(usuario.uid));
  tentativas = 0;
  for (const id of d.fora) void conferirCadastro(id); // pode ter voltado por outro aparelho
  sincronizar();
  window.addEventListener('storage', aoMudarFora);
  return () => {
    window.removeEventListener('storage', aoMudarFora);
    clearTimeout(nova);
    ouvindo.forEach((parar) => parar());
    ouvindo.clear();
    falhas.clear();
    d = vazio();
    publicar(PROCURANDO);
  };
}

// ---------- Criar empresa e aceitar convite: só com internet ----------
// Vão por transação, que não entra na fila do aparelho: ou vale agora ou falha. Se ficassem na fila, a pessoa
// desistiria, tentaria de novo, e as duas chegariam depois.

const emCurso = new Map<string, Promise<unknown>>();

/** Toque repetido, na mesma ou em outra tela, espera o primeiro em vez de mandar outra vez. */
function umaSoVez<T>(chave: string, fazer: () => Promise<T>): Promise<T> {
  const promessa = (emCurso.get(chave) as Promise<T> | undefined) ?? fazer().finally(() => emCurso.delete(chave));
  emCurso.set(chave, promessa);
  return promessa;
}

function exigirUsuario(): User {
  if (!auth.currentUser) throw new Error('Ninguém entrou no app');
  return auth.currentUser;
}

const meuCadastro = (u: User, organizador: boolean): Omit<Membro, 'id'> =>
  ({ uid: u.uid, nome: nomeOuEmail(u.displayName, u.email), email: u.email ?? '', fotoUrl: u.photoURL ?? '', organizador, avisos: {} });

const PRAZO = 20_000;
const semResposta = (code: string) => Object.assign(new Error('O servidor não respondeu'), { code });

/**
 * O Firestore não tem prazo: se o sinal some sem o aparelho perceber, a promessa dele fica aberta, e tudo o mais que o app
 * pedir ao banco espera atrás dela. Por isso `deadline-exceeded` pede para recarregar o app, e não para tentar de novo.
 * O pedido antigo ainda pode ter chegado; nesse caso a empresa aparece ao reabrir.
 */
async function entrarNaEmpresa(cadastro: DocumentReference, gravar: (t: Transaction) => Promise<void>): Promise<void> {
  if (!navigator.onLine) throw semResposta('unavailable');
  let venceu = false;
  let relogio: ReturnType<typeof setTimeout> | undefined;
  const prazo = new Promise<never>((_, recusar) => {
    relogio = setTimeout(() => { venceu = true; recusar(semResposta('deadline-exceeded')); }, PRAZO);
  });
  const tentar = (t: Transaction) => {
    if (venceu) throw semResposta('cancelled'); // a pessoa já foi avisada: não insiste por trás
    return gravar(t);
  };
  try {
    await Promise.race([gravarOuConferir(cadastro, tentar), prazo]);
  } finally {
    clearTimeout(relogio);
  }
}

async function gravarOuConferir(cadastro: DocumentReference, gravar: (t: Transaction) => Promise<void>): Promise<void> {
  try {
    await runTransaction(db, gravar, { maxAttempts: 3 });
  } catch (erro) {
    // A resposta pode ter se perdido: a gravação valeu e a repetição foi recusada. Se o cadastro está lá, deu certo.
    const valeu = (erro as { code?: string }).code === 'permission-denied'
      && await getDocFromServer(cadastro).then((c) => c.exists(), () => false);
    if (!valeu) throw erro;
  }
}

/** Cria a empresa, com a pessoa como organizadora, e a abre. Devolve o `id`. Sem internet, falha na hora. */
export function criarEmpresa(nome: string): Promise<string> {
  const usuario = exigirUsuario();
  return umaSoVez(`${usuario.uid}/criar`, async () => {
    if (!nome.trim()) throw new RangeError('Empresa sem nome');
    const estado = d;
    // O mesmo endereço em toda tentativa: se a primeira valeu sem o app saber, a segunda não cria outra empresa.
    const id = (estado.idNova ??= doc(collection(db, 'empresas')).id);
    const empresa = doc(db, `empresas/${id}`);
    const cadastro = doc(empresa, 'membros', usuario.uid);
    await entrarNaEmpresa(cadastro, async (t) => {
      t.set(empresa, { nome: nome.trim(), criadoPor: usuario.uid, criadoEm: serverTimestamp() });
      t.set(cadastro, meuCadastro(usuario, true));
    });
    estado.idNova = null;
    if (estado === d) entrou(id);
    return id;
  });
}

/** Entra na empresa do convite e a abre. As listas só aparecem depois que o servidor liberar. Sem internet, falha na hora. */
export function aceitarConvite(c: ConviteRecebido): Promise<void> {
  const usuario = exigirUsuario();
  return umaSoVez(`${usuario.uid}/aceitar/${c.empresaId}`, async () => {
    const estado = d;
    const cadastro = doc(db, `empresas/${c.empresaId}/membros/${usuario.uid}`);
    await entrarNaEmpresa(cadastro, async (t) => {
      // Relê o convite: o que está na tela pode ter mudado, e o servidor só aceita o que vale agora.
      const convite = await t.get(doc(db, `empresas/${c.empresaId}/convites/${c.email}`));
      t.set(cadastro, meuCadastro(usuario, convite.get('organizador') === true));
    });
    if (estado === d) entrou(c.empresaId);
  });
}

// ---------- Cuidar das pessoas: vale também sem internet ----------

function exigirEmpresa(): EmpresaAtual {
  if (!situacao.atual) throw new Error('Nenhuma empresa aberta');
  return situacao.atual;
}

/** O cadastro de outra pessoa. As regras não deixam o organizador mexer no próprio: a empresa ficaria sem nenhum. */
function exigirOutro(uid: string): { membro: Membro; caminho: string } {
  const { empresa, eu, membros } = exigirEmpresa();
  const membro = membros.get(uid);
  if (!membro || uid === eu.uid) throw new Error('Só dá para alterar outra pessoa da empresa');
  return { membro, caminho: `empresas/${empresa.id}/membros/${uid}` };
}

/** De quem é este e-mail, se já for de alguém da empresa. */
export const membroComEmail = ({ membros }: EmpresaAtual, email: string): Membro | undefined =>
  [...membros.values()].find((m) => m.email.toLowerCase() === email);

const RESERVA = 'reserva';

/**
 * Convida ou acrescenta acesso a um convite que já existe; nunca tira o que ele dá, nem o de organizador.
 * E-mail inválido ou de quem já é da empresa lança `RangeError` e nada é gravado.
 */
export function convidar(c: Omit<Convite, 'id' | 'criadoPor' | 'nomeEmpresa' | 'convidadoPorNome'>): void {
  const atual = exigirEmpresa();
  const { empresa, eu } = atual;
  const email = lerEmail(c.email);
  if (!email || membroComEmail(atual, email)) throw new RangeError('E-mail que não pode ser convidado');
  const organizador = c.organizador || !!d.feitos.get(empresa.id)?.find((f) => f.email === email)?.organizador;

  const convite = doc(db, `empresas/${empresa.id}/convites/${email}`);
  const lote = writeBatch(db);
  // Sem internet, ou antes de os convites carregarem, não dá para saber se outro organizador já convidou esta pessoa, e
  // gravar por cima apagaria os papéis. Se o convite dele for de organizador e este não, as regras recusam e a pessoa é avisada.
  // `merge` só acrescenta, mas um mapa vazio apagaria o que existe, e sem mapa o convite novo seria recusado.
  // Então cada mapa vai com um papel de reserva, tirado no mesmo lote: ninguém chega a ver o convite com ele.
  lote.set(convite, {
    email, organizador, criadoPor: eu.uid, nomeEmpresa: nomeOuEmail(empresa.nome, 'Empresa sem nome'), convidadoPorNome: nomeOuEmail(eu.nome, eu.email),
    papeisEspaco: { ...c.papeisEspaco, [RESERVA]: 'leitor' }, papeisLista: { ...c.papeisLista, [RESERVA]: 'leitor' },
  }, { merge: true });
  lote.update(convite, new FieldPath('papeisEspaco', RESERVA), deleteField(), new FieldPath('papeisLista', RESERVA), deleteField());

  const esperado: Record<string, Json> = { email, organizador };
  for (const mapa of ['papeisEspaco', 'papeisLista'] as const) {
    for (const [id, papel] of Object.entries(c[mapa])) esperado[`${mapa}.${id}`] = papel;
  }
  enviar({ caminho: convite.path, descricao: `Convite para ${email}`, esperado }, () => lote.commit());
}

export function mudarOrganizador(uid: string, valor: boolean): void {
  const { membro, caminho } = exigirOutro(uid);
  const nome = nomeOuEmail(membro.nome, membro.email);
  enviar(
    { caminho, descricao: valor ? `Tornar ${nome} organizador` : `Tirar ${nome} da organização`, esperado: { organizador: valor } },
    () => updateDoc(doc(db, caminho), { organizador: valor }),
  );
}

/** Tira a pessoa da empresa. O convite dela sai junto, exista ou não: com ele, ela voltaria sozinha. */
export function removerMembro(uid: string): void {
  const { membro, caminho } = exigirOutro(uid);
  const lote = writeBatch(db);
  lote.delete(doc(db, caminho));
  const email = membro.email.toLowerCase();
  // E-mail com "/" não serve de endereço no banco, então nunca teve convite.
  if (email && !email.includes('/')) lote.delete(doc(db, `empresas/${exigirEmpresa().empresa.id}/convites/${email}`));
  enviar({ caminho, descricao: `Remover ${nomeOuEmail(membro.nome, membro.email)} da empresa`, esperado: null }, () => lote.commit());
}
