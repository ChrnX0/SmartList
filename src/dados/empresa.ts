// De que empresa a pessoa participa, quem mais está nela e os convites, sempre atualizados pelo banco.
// O estado fica aqui, e não numa tela, porque as funções que gravam também precisam saber qual é a empresa.
import type { User } from 'firebase/auth';
import {
  collection, collectionGroup, deleteField, doc, FieldPath, getCountFromServer, getDocFromServer, onSnapshot, query, runTransaction, serverTimestamp,
  updateDoc, where, writeBatch, type DocumentReference, type Transaction, type Unsubscribe,
} from 'firebase/firestore';
import { useSyncExternalStore } from 'react';
import { lerEmail, nomeOuEmail } from '../dominio/convite';
import { exigirNome } from '../dominio/nome';
import type { Convite, Empresa, Membro } from '../dominio/tipos';
import { esquecerCancelamento, registrarCancelamento, registrarSemEfeito } from './cancelamentos';
import { chaveEscondidos, criacaoDosConvites, gravarEscondidos, lerEscondidos, type Escondidos } from './escondidos';
import { auth, db } from './firebase';
import { ler } from './itens';
import { comPrazo } from './limpeza';
import { enviar, falhaPassageira, operacoesDaPessoa, type Json } from './pendentes';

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
  /** Os que dá para aceitar: não traz os de empresa em que a pessoa já está, nem os escondidos. */
  convites: ConviteRecebido[];
  /** Quantos daria para aceitar, mas a pessoa escondeu neste aparelho. */
  escondidos: number;
  /** Quem foi convidado e ainda não entrou. Só organizador pode ver; para os outros, vazio. */
  convidados: Convite[];
  /** A empresa que está na tela, mesmo enquanto os dados dela carregam. */
  aberta: string | null;
  /** O servidor já disse de quais empresas a pessoa participa: a que não está em `empresas` não é dela. */
  completas: boolean;
  /** A lista de pessoas veio da cópia do aparelho, sem o servidor confirmar: pode faltar alguém. */
  daCopia: boolean;
  /**
   * Por uid: quem acabou de entrar e tem um convite que o servidor ainda não terminou de usar. Ele começa do zero e apagaria um
   * acesso dado agora. Convite de organizador para quem já é membro não conta: fica até o app avisar (ver `semEfeito`).
   */
  entrando: ReadonlyMap<string, Espera>;
  /** O servidor já disse quem está na empresa, mas não quem foi convidado: `entrando` pode estar incompleto. */
  faltamConvites: Espera | null;
}

/** 'demorou': passou 1 minuto desde que este aparelho viu a espera começar, e a tela não segura mais ninguém. */
export type Espera = 'esperando' | 'demorou';

// ---------- Estado ----------

const vazio = () => ({
  usuario: null as User | null,
  lidos: new Map<string, Membro>(), // o próprio cadastro, por empresa, como a escuta contou
  fora: new Set<string>(), // empresas de que a pessoa saiu, mas que a escuta ainda conta (ver conferirCadastro)
  meus: new Map<string, Membro>(), // `lidos` sem as de `fora`: é o que vale
  confirmado: false, // o servidor já respondeu "de quais empresas participo?"
  soContado: false, // `confirmado` veio só da contagem, que diz quantas são, não quais
  recebidos: null as ConviteRecebido[] | null, // null: ainda não se sabe
  respostas: 0, // quantas vezes a escuta trouxe novidade em `recebidos`
  sumidos: new Set<string>(), // empresas de `recebidos` cujo convite o servidor diz que não existe mais
  escondidos: {} as Escondidos, // convites que não aparecem neste aparelho
  empresas: new Map<string, Empresa>(),
  membros: new Map<string, Map<string, Membro>>(), // por empresa
  daCopia: new Set<string>(), // empresas com `membros` ainda sem confirmação do servidor
  feitos: new Map<string, Convite[]>(), // por empresa
  feitosDoServidor: new Set<string>(), // empresas com `feitos` já confirmados
  aberta: null as string | null, // a empresa que está na tela
  abrir: null as string | null, // a que deve abrir assim que o cadastro chegar
  idNova: null as string | null, // ver criarEmpresa
  semEfeito: new Set<string>(), // convites esperando para sair: ver conferirSemEfeito
});
let d = vazio();

const PROCURANDO: Situacao = { estado: 'procurando', atual: null, empresas: [], convites: [], escondidos: 0, convidados: [], aberta: null, completas: false, daCopia: false, entrando: new Map(), faltamConvites: null };
let situacao = PROCURANDO;
const observadores = new Set<() => void>();

function observar(avisar: () => void) {
  observadores.add(avisar);
  return () => void observadores.delete(avisar);
}

export const useSituacao = (): Situacao => useSyncExternalStore(observar, () => situacao);

/** A empresa aberta, ou null enquanto não se sabe ou se não há nenhuma. */
export const useEmpresa = (): EmpresaAtual | null => useSyncExternalStore(observar, () => situacao.atual);

/** O mesmo, para os outros módulos de dados. */
export const empresaAberta = (): EmpresaAtual | null => situacao.atual;
export const observarEmpresa = observar;
/** Todas as empresas da pessoa, por código. Vazio enquanto não se sabe. */
export const minhasEmpresas = (): string[] => situacao.empresas.map((e) => e.id);

function publicar(nova: Situacao = montar()) {
  situacao = nova;
  cronometrar();
  observadores.forEach((avisar) => avisar());
}

// ---------- Prazo das esperas ----------
// O servidor pode estar parado, e o convite nunca sumir: sem prazo, ninguém mais daria nem tiraria o acesso da pessoa.

const PRAZO_DA_ESPERA = 60_000;
/** As que estão valendo na empresa aberta. Ficam aqui, e não na tela, para fechar e abrir a tela não recomeçar a conta. */
const esperas = new Map<string, { relogio: ReturnType<typeof setTimeout>; demorou: boolean }>();
const espera = (chave: string): Espera => (esperas.get(chave)?.demorou ? 'demorou' : 'esperando');

/** Os convites que o servidor ainda está usando, por uid. A chave leva o convite inteiro: um diferente conta de novo. */
function convitesEmUso(): Map<string, string> {
  const id = aberta();
  const atual = id ? montarAtual(id) : null;
  if (!atual?.eu.organizador) return new Map();
  const uids = new Map([...atual.membros.values()].map((m) => [m.email.toLowerCase(), m.uid]));
  return new Map((d.feitos.get(atual.empresa.id) ?? []).filter((c) => !c.organizador && uids.has(c.email))
    .map((c) => [uids.get(c.email)!, `${id} ${JSON.stringify(c)}`]));
}

/** A chave da espera pelos convites; null se não falta nada. */
function convitesQueFaltam(): string | null {
  const id = aberta();
  // Sem internet as duas buscas vêm da cópia do aparelho, e vale o que ela tem: esperar prenderia a tela.
  return id && montarAtual(id)?.eu.organizador && !d.daCopia.has(id) && !d.feitosDoServidor.has(id) ? `${id} convites` : null;
}

/** Liga o relógio das esperas que começaram e desliga o das que acabaram, também por troca de empresa ou de conta. */
function cronometrar() {
  const falta = convitesQueFaltam();
  const agora = new Set([...convitesEmUso().values(), ...(falta ? [falta] : [])]);
  for (const [chave, { relogio }] of esperas) {
    if (agora.has(chave)) continue;
    clearTimeout(relogio);
    esperas.delete(chave);
  }
  for (const chave of agora) {
    if (esperas.has(chave)) continue;
    const nova = { demorou: false, relogio: setTimeout(() => { nova.demorou = true; publicar(); }, PRAZO_DA_ESPERA) };
    esperas.set(chave, nova);
  }
}

function montar(): Situacao {
  const id = aberta();
  const atual = id ? montarAtual(id) : null;
  const daCasa = new Set([...(atual?.membros.values() ?? [])].map((m) => m.email.toLowerCase()));
  // O convite aceito continua no banco até o servidor liberar as listas. Só dá para saber que ele já foi
  // aceito depois que o servidor diz de quais empresas a pessoa participa.
  const recebidos = d.confirmado ? (d.recebidos ?? []).filter((c) => !d.meus.has(c.empresaId) && !d.sumidos.has(c.empresaId)) : [];
  const convites = recebidos.filter((c) => !Object.hasOwn(d.escondidos, c.empresaId));
  const falta = convitesQueFaltam();
  return {
    estado: estadoDaBusca(id, atual),
    atual,
    empresas: [...d.meus.keys()].sort().map((e) => ({ id: e, nome: d.empresas.get(e)?.nome ?? '' })),
    convites,
    escondidos: recebidos.length - convites.length,
    convidados: (atual?.eu.organizador && d.feitos.get(atual.empresa.id) || []).filter((c) => !daCasa.has(c.email)),
    aberta: id,
    completas: d.confirmado && !d.soContado,
    daCopia: id !== null && d.daCopia.has(id),
    entrando: new Map([...convitesEmUso()].map(([uid, chave]) => [uid, espera(chave)])),
    faltamConvites: falta === null ? null : espera(falta),
  };
}

function montarAtual(id: string): EmpresaAtual | null {
  const [empresa, eu, membros] = [d.empresas.get(id), d.meus.get(id), d.membros.get(id)];
  if (!empresa || !eu || !membros) return null;
  // Sem novidade, devolve o mesmo objeto: a tela que depende dele não refaz trabalho à toa.
  const antes = situacao.atual;
  if (antes?.empresa === empresa && antes.eu === eu && membros.get(eu.uid) === eu && antes.membros === membros) return antes;
  // Na primeira vez sem internet, a cópia pode não ter a lista completa. O mapa é sempre outro quando algo muda nele: as telas
  // guardam o anterior, e só assim percebem que o nome da própria pessoa mudou.
  const todos = membros.get(eu.uid) === eu ? membros : new Map(membros).set(eu.uid, eu);
  d.membros.set(id, todos);
  return { empresa, eu, membros: todos };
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
/** `null`: desiste da que estava esperando para abrir. */
export function abrirEmpresa(id: string | null): void {
  if (id === d.abrir) return;
  d.abrir = id;
  sincronizar();
  publicar();
}

// ---------- Ouvir o banco ----------

const ouvindo = new Map<string, Unsubscribe>();
const falhas = new Set<string>();
let nova: ReturnType<typeof setTimeout> | undefined;
let quando = Infinity; // o instante de `nova`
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
    else { d.feitos.delete(id); d.feitosDoServidor.delete(id); }
  }
  for (const [chave, parar] of ouvindo) {
    if (querer.has(chave)) continue;
    parar();
    ouvindo.delete(chave);
  }
  for (const chave of falhas) if (!querer.has(chave)) falhas.delete(chave);
  // Da empresa de que a pessoa saiu, não fica nada.
  for (const lidos of [d.empresas, d.membros, d.feitos, d.feitosDoServidor]) for (const e of lidos.keys()) if (!d.meus.has(e)) lidos.delete(e);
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
  conferirSemEfeito();
}

const duvidosas = () => [...d.fora].filter((id) => d.lidos.has(id));

function desmarcar() {
  clearTimeout(nova);
  quando = Infinity;
}

/** Cada nova tentativa espera o dobro da anterior, de 10 segundos até 5 minutos: a recusa pode ser definitiva. */
function repetirMaisTarde() {
  const espera = Math.min(10_000 * 2 ** tentativas, 5 * 60_000);
  if (Date.now() + espera >= quando) return; // já há uma marcada para antes: uma falha não adia a outra
  clearTimeout(nova);
  quando = Date.now() + espera;
  nova = setTimeout(() => {
    quando = Infinity;
    if (document.visibilityState !== 'visible') return; // ninguém está olhando; `aoVoltar` pergunta quando ela voltar
    tentativas++;
    perguntarDeNovo();
  }, espera);
}

function perguntarDeNovo() {
  desmarcar();
  for (const id of d.fora) void conferirCadastro(id);
  sincronizar(true);
  void conferirBusca();
}

/** Com o celular guardado, algo pode ter mudado sem a escuta contar, como um convite refeito com o mesmo conteúdo. */
const aoVoltar = () => { if (document.visibilityState === 'visible') perguntarDeNovo(); };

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
  const antes = d.meus;
  d.meus = new Map([...d.lidos].filter(([id]) => !d.fora.has(id)));
  // O total pode ter batido por coincidência: a cópia com a empresa de que a pessoa saiu, o servidor com outra.
  if (d.soContado && [...antes.keys()].some((id) => !d.meus.has(id))) {
    d.confirmado = d.soContado = false;
    void conferirBusca();
  }
}

/** Só uma resposta do servidor tira ou devolve uma empresa. Sem internet, fica como está. */
export async function conferirCadastro(id: string) {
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
  if (!cadastro) void conferirBusca();
}

/**
 * Com duas abas, a escuta pode nunca receber a resposta do servidor: o app ficaria "procurando" para sempre, ou oferecendo
 * um convite que já foi usado. Aqui ele pergunta por fora da escuta. `getDocsFromServer` não serve: fica preso com ela.
 */
async function conferirBusca() {
  const estado = d;
  const { usuario } = d;
  if (!usuario) return;
  if (!d.confirmado) {
    await umaSoVez(`${usuario.uid}/contagem`, contarEmpresas);
    if (estado !== d) return;
    if (!d.confirmado) repetirMaisTarde(); // não respondeu, ou o total não bateu
  }
  await umaSoVez(`${usuario.uid}/convites`, () => conferirConvites());
}

async function contarEmpresas() {
  const estado = d;
  let total = -1;
  const pergunta = getCountFromServer(query(collectionGroup(db, 'membros'), where('uid', '==', d.usuario!.uid)));
  // Com prazo: um pedido pendurado prenderia todas as próximas tentativas, que esperam por ele em `umaSoVez`.
  await comPrazo(pergunta.then((t) => { total = t.data().count; }), 10_000);
  // Se o total não bate, falta ler alguma empresa: ainda não dá para dizer quais são.
  if (estado !== d || d.confirmado || total !== d.meus.size) return;
  d.confirmado = d.soContado = true;
  publicar();
}

/** Outra aba descobriu que a pessoa saiu de uma empresa ou voltou para ela, ou escondeu e mostrou convites. */
function aoMudarOutraAba(evento: StorageEvent) {
  if (!d.usuario) return;
  if (evento.key === chaveEscondidos(d.usuario.uid)) {
    d.escondidos = lerEscondidos(d.usuario.uid) ?? {};
    publicar();
  }
  if (evento.key !== chaveFora(d.usuario.uid)) return;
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
      d.soContado = false;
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
    if (!s.metadata.fromCache || s.docChanges().length > 0) d.respostas++;
    if (s.metadata.fromCache) for (const { doc: c } of s.docChanges()) d.sumidos.delete(c.ref.parent.parent!.id);
    else {
      d.sumidos.clear();
      void conferirConvites(true);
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
    if (s.metadata.fromCache) d.feitosDoServidor.delete(id);
    else d.feitosDoServidor.add(id);
    chegou(chave, s.metadata.fromCache);
  }, aoFalhar(chave));
}

/** Começa a acompanhar a empresa de quem entrou. Devolve como parar, o que também esquece tudo o que foi lido. */
export function vigiarEmpresa(usuario: User): () => void {
  d = vazio();
  d.usuario = usuario;
  try { d.aberta = localStorage.getItem(CHAVE_ABERTA); } catch { /* abre a primeira */ }
  d.fora = new Set(lerFora(usuario.uid));
  d.escondidos = lerEscondidos(usuario.uid) ?? {};
  tentativas = 0;
  for (const id of d.fora) void conferirCadastro(id); // pode ter voltado por outro aparelho
  sincronizar();
  const semResposta = setTimeout(() => { if (!d.confirmado) void conferirBusca(); }, 3000);
  window.addEventListener('storage', aoMudarOutraAba);
  window.addEventListener('online', aoVoltar);
  document.addEventListener('visibilitychange', aoVoltar);
  return () => {
    window.removeEventListener('storage', aoMudarOutraAba);
    window.removeEventListener('online', aoVoltar);
    document.removeEventListener('visibilitychange', aoVoltar);
    desmarcar();
    clearTimeout(semResposta);
    ouvindo.forEach((parar) => parar());
    ouvindo.clear();
    falhas.clear();
    d = vazio();
    publicar(PROCURANDO);
  };
}

// ---------- Esconder convite recebido ----------

function mudarEscondidos(mudar: (e: Escondidos) => void) {
  if (!d.usuario) return;
  // Parte do que está guardado agora: outra aba pode ter escondido outro convite.
  const novos = { ...(lerEscondidos(d.usuario.uid) ?? d.escondidos) };
  mudar(novos);
  d.escondidos = novos;
  gravarEscondidos(d.usuario.uid, novos);
  publicar();
}

/** Esconde só neste aparelho e nesta conta. Precisa de internet para saber qual é o convite: ver escondidos.ts. */
export async function esconderConvite(c: ConviteRecebido): Promise<void> {
  const estado = d;
  const criacao = (await criacaoDosConvites(exigirUsuario()))[c.empresaId];
  if (!criacao) throw new Error('O convite não existe mais');
  if (estado === d) mudarEscondidos((e) => { e[c.empresaId] = criacao; });
}

export const mostrarConvites = (): void => mudarEscondidos((e) => { for (const id of Object.keys(e)) delete e[id]; });

/**
 * Tira o convite que não existe mais e traz de volta o escondido que foi apagado e refeito. Só alterado, continua escondido:
 * é o mesmo convite, e ele muda sempre que alguém libera mais uma lista. Sem resposta do servidor, fica como está.
 * `soEscondidos`: a escuta acabou de responder, então o que ela conta vale.
 */
async function conferirConvites(soEscondidos = false) {
  const estado = d;
  const { respostas } = d;
  const antes = { ...d.escondidos };
  const naTela = d.recebidos?.map((c) => c.empresaId); // o que chegar durante a pergunta não entra na conta
  if (!d.usuario?.email || (Object.keys(antes).length === 0 && (soEscondidos || naTela?.length === 0))) return;
  try {
    const agora = await criacaoDosConvites(d.usuario);
    if (estado !== d) return;
    if (!soEscondidos) {
      // A escuta trouxe algo mais novo durante a pergunta, como um convite apagado e refeito: esta resposta já é velha.
      if (respostas !== d.respostas) return await conferirConvites();
      if (naTela) d.sumidos = new Set(naTela.filter((id) => !agora[id]));
      else if (Object.keys(agora).length === 0) d.recebidos ??= [];
      else if (!d.recebidos) repetirMaisTarde(); // há convite, mas a escuta ainda não o trouxe
      publicar();
    }
    const mudou = Object.keys(antes).filter((id) => agora[id] !== antes[id]);
    if (mudou.length === 0) return;
    // Compara de novo com o que foi perguntado: a pessoa pode ter escondido o convite novo enquanto isso.
    mudarEscondidos((e) => { for (const id of mudou) if (e[id] === antes[id]) delete e[id]; });
  } catch (erro) {
    console.error(erro);
    if (estado === d) repetirMaisTarde();
  }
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
    const limpo = exigirNome(nome);
    const estado = d;
    // O mesmo endereço em toda tentativa: se a primeira valeu sem o app saber, a segunda não cria outra empresa.
    const id = (estado.idNova ??= doc(collection(db, 'empresas')).id);
    const empresa = doc(db, `empresas/${id}`);
    const cadastro = doc(empresa, 'membros', usuario.uid);
    await entrarNaEmpresa(cadastro, async (t) => {
      t.set(empresa, { nome: limpo, criadoPor: usuario.uid, criadoEm: serverTimestamp() });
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
    }).catch((erro: unknown) => {
      if (estado === d && (erro as { code?: string }).code === 'permission-denied') void conferirConvites();
      throw erro;
    });
    if (estado === d) entrou(c.empresaId);
  });
}

// ---------- Cuidar das pessoas: vale também sem internet ----------

function exigirEmpresa(): EmpresaAtual {
  if (!situacao.atual) throw new Error('Nenhuma empresa aberta');
  return situacao.atual;
}

/**
 * Só organizador pode. Se dois mudam, vale o último que chegar ao servidor. Nome que não serve lança `RangeError`.
 * Os convites que já saíram continuam com o nome antigo: ele diz o que quem convidou informou naquele dia.
 */
export function renomearEmpresa(nome: string): void {
  const caminho = `empresas/${exigirEmpresa().empresa.id}`;
  const limpo = exigirNome(nome);
  enviar({ caminho, descricao: `Mudança do nome da empresa para ${limpo}`, esperado: { nome: limpo } }, () => updateDoc(doc(db, caminho), { nome: limpo }));
}

/**
 * O próprio nome, só nesta empresa: nas outras fica o que está lá. O histórico e os avisos leem o cadastro na hora, então passam
 * a mostrar o novo; os convites que já saíram ficam com o antigo. Nome que não serve lança `RangeError`.
 */
export function mudarMeuNome(nome: string): void {
  const { empresa, eu } = exigirEmpresa();
  const caminho = `empresas/${empresa.id}/membros/${eu.uid}`;
  const limpo = exigirNome(nome);
  enviar({ caminho, descricao: `Mudança do seu nome para ${limpo}`, esperado: { nome: limpo } }, () => updateDoc(doc(db, caminho), { nome: limpo }));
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
  const assinatura = { criadoPor: eu.uid, nomeEmpresa: nomeOuEmail(empresa.nome, 'Empresa sem nome'), convidadoPorNome: nomeOuEmail(eu.nome, eu.email) };
  const lote = writeBatch(db);
  // Sem internet, ou antes de os convites carregarem, não dá para saber se outro organizador já convidou esta pessoa, e
  // gravar por cima apagaria os papéis. Se o convite dele for de organizador e este não, as regras recusam e a pessoa é avisada.
  // `merge` só acrescenta, mas um mapa vazio apagaria o que existe, e sem mapa o convite novo seria recusado.
  // Então cada mapa vai com um papel de reserva, tirado no mesmo lote: ninguém chega a ver o convite com ele.
  lote.set(convite, {
    email, organizador, ...assinatura,
    papeisEspaco: { ...c.papeisEspaco, [RESERVA]: 'leitor' }, papeisLista: { ...c.papeisLista, [RESERVA]: 'leitor' },
  }, { merge: true });
  lote.update(convite, new FieldPath('papeisEspaco', RESERVA), deleteField(), new FieldPath('papeisLista', RESERVA), deleteField());

  const esperado: Record<string, Json> = { email, organizador };
  // Depois de um cancelamento que ainda não chegou, o convite nasce do zero: confere tudo, para não confundir com o antigo.
  const ultima = operacoesDaPessoa().filter((op) => op.caminho === convite.path && !op.recusada).at(-1);
  const recria = !!ultima && (ultima.esperado === null || !!ultima.recria);
  if (recria) Object.assign(esperado, assinatura);
  for (const mapa of ['papeisEspaco', 'papeisLista'] as const) {
    if (recria) esperado[mapa] = { ...(ultima.esperado?.[mapa] as Convite[typeof mapa] | undefined), ...c[mapa] };
    else for (const [id, papel] of Object.entries(c[mapa])) esperado[`${mapa}.${id}`] = papel;
  }
  esquecerCancelamento({ uid: eu.uid, empresaId: empresa.id, email }); // convidou de novo: o resultado do anterior não importa
  enviar({ caminho: convite.path, descricao: `Convite para ${email}`, esperado, ...(recria && { recria }) }, () => lote.commit());
}

/** Apaga o convite. O que aconteceu, inclusive se a pessoa entrou antes, aparece em `useCancelamentos`. */
export function cancelarConvite(email: string): void {
  const { empresa } = exigirEmpresa();
  const convite = d.feitos.get(empresa.id)?.find((f) => f.email === email);
  const { id: _, ...antes } = convite ?? { id: '' };
  registrarCancelamento({ empresaId: empresa.id, nomeEmpresa: nomeOuEmail(empresa.nome, 'Empresa sem nome'), email },
    convite && antes);
}

// ---------- Convite que não muda nada ----------
// O servidor só usa o convite quando a pessoa entra. Quem convida sem internet pode não saber que ela já entrou: o convite
// ficaria no banco, sem efeito e sem aparecer para ninguém.

const ESPERA = 10_000; // logo depois de um aceite, o servidor ainda está usando o convite

/**
 * Quem avisa é o app de quem assinou o convite; se essa pessoa não organiza mais, o de qualquer organizador.
 * Convite com papéis fica: o servidor pode repetir por até 24 horas, e sem o convite a pessoa perderia as listas.
 */
function semEfeito(c: Convite, m: Membro, { eu, membros }: EmpresaAtual): boolean {
  const temPapeis = Object.keys({ ...c.papeisLista, ...c.papeisEspaco }).length > 0;
  return !temPapeis && c.organizador && !m.organizador && (c.criadoPor === eu.uid || !membros.get(c.criadoPor)?.organizador);
}

function conferirSemEfeito() {
  const { atual } = situacao;
  if (!atual?.eu.organizador || d.daCopia.has(atual.empresa.id)) return;
  const estado = d;
  for (const c of d.feitos.get(atual.empresa.id) ?? []) {
    const membro = membroComEmail(atual, c.email);
    const caminho = `empresas/${atual.empresa.id}/convites/${c.email}`;
    if (!membro || d.semEfeito.has(caminho) || !semEfeito(c, membro, atual)) continue;
    d.semEfeito.add(caminho);
    setTimeout(() => { if (estado === d) void tirarSemEfeito(caminho, membro, atual); }, ESPERA);
  }
}

/** Apaga e avisa. A transação confere no servidor: com o app em várias abas ou aparelhos, só um apaga, e só ele avisa. */
async function tirarSemEfeito(caminho: string, { uid, nome, email }: Membro, atual: EmpresaAtual) {
  const estado = d;
  const { empresa, eu } = atual;
  try {
    const apagou = await runTransaction(db, async (t) => {
      const convite = await t.get(doc(db, caminho));
      const membro = await t.get(doc(db, `empresas/${empresa.id}/membros/${uid}`));
      if (!convite.exists() || !membro.exists() || !semEfeito(ler<Convite>(convite), ler<Membro>(membro), atual)) return false;
      t.delete(convite.ref);
      return true;
    });
    if (apagou) registrarSemEfeito({ uid: eu.uid, empresaId: empresa.id, nomeEmpresa: nomeOuEmail(empresa.nome, 'Empresa sem nome'), email: email.toLowerCase(), nome: nomeOuEmail(nome, email) });
    estado.semEfeito.delete(caminho);
  } catch (erro) {
    console.error(erro);
    if (!falhaPassageira(erro)) return; // recusado: insistir não adianta
    estado.semEfeito.delete(caminho);
    if (estado === d) conferirSemEfeito();
  }
}

export function mudarOrganizador(uid: string, valor: boolean): void {
  const { membro, caminho } = exigirOutro(uid);
  const { empresa, eu } = exigirEmpresa();
  if (valor) esquecerCancelamento({ uid: eu.uid, empresaId: empresa.id, email: membro.email.toLowerCase() }); // fez o que o aviso pedia
  const nome = nomeOuEmail(membro.nome, membro.email);
  enviar(
    { caminho, descricao: valor ? `Tornar ${nome} organizador` : `Tirar ${nome} da organização`, esperado: { organizador: valor } },
    () => updateDoc(doc(db, caminho), { organizador: valor }),
  );
}

/** Tira a pessoa da empresa. O convite dela sai junto, exista ou não: com ele, ela voltaria sozinha. */
export function removerMembro(uid: string): void {
  const { membro, caminho } = exigirOutro(uid);
  const { empresa, eu } = exigirEmpresa();
  const lote = writeBatch(db);
  lote.delete(doc(db, caminho));
  const email = membro.email.toLowerCase();
  esquecerCancelamento({ uid: eu.uid, empresaId: empresa.id, email }); // quem entrou antes do cancelamento está saindo agora
  // E-mail com "/" não serve de endereço no banco, então nunca teve convite.
  if (email && !email.includes('/')) lote.delete(doc(db, `empresas/${empresa.id}/convites/${email}`));
  enviar({ caminho, descricao: `Remover ${nomeOuEmail(membro.nome, membro.email)} da empresa`, esperado: null }, () => lote.commit());
}
