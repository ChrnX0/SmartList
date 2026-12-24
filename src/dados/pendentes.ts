// Controle do que ainda não chegou ao servidor e do que ele recusou.
// O Firestore guarda e reenvia as gravações sozinho, mas não diz quantas faltam, nem avisa de uma
// recusa que aconteceu depois de o app ser fechado. Por isso cada gravação deixa aqui um registro.
import { doc, getDocFromServer, waitForPendingWrites, type DocumentSnapshot } from 'firebase/firestore';
import { useSyncExternalStore } from 'react';
import { apagarDaCopia, apagarPessoaDaCopia, copiaPronta, esperarCopia, ligarCopia, mudarNaCopia, porNaCopia, type Linha } from './copia-pendentes';
import { auth, db } from './firebase';

export type Json = string | number | boolean | null | Json[] | { [chave: string]: Json };

/** Campos como devem ficar depois da gravação; `null` quando o documento deve sumir. */
export type Esperado = Record<string, Json> | null;

type PorId = Record<string, { [chave: string]: Json; id: string }[]>;

/** Por campo que é uma lista de textos: o que deve estar nela (`true`) e o que não deve (`false`). */
type Contem = Record<string, Record<string, boolean>>;

export type NovaOperacao = {
  /** Documento que serve de prova de que a gravação chegou. */
  caminho: string;
  /** O texto que a pessoa lê se for recusada: "Baixa de 2 em Morango". */
  descricao: string;
} & (
  | { /** `caminho` é um registro de histórico criado agora: existir no servidor já é a prova. */ historicoNovo: true; esperado?: undefined; porId?: undefined; contem?: undefined; recria?: undefined }
  | {
      historicoNovo?: false; esperado: Esperado;
      /** Para listas que outras pessoas também mudam, como `campos`: só os itens que esta gravação pôs, achados pelo `id`. */ porId?: PorId;
      /** O mesmo para listas de textos, como `criadores`. */ contem?: Contem;
      /** Só ao apagar: como o documento estava. É o que separa o antigo de um criado depois no mesmo endereço. */ antes?: Record<string, Json>;
      /** Cria de novo o que uma gravação anterior apaga. `esperado` traz o documento inteiro, com os mapas completos. */ recria?: true;
    }
);

export type Operacao = NovaOperacao & {
  id: string;
  uid: string; // de quem é: num celular dividido, cada pessoa só vê o que é dela
  em: number;
  aba?: string; // a aba que gravou: enquanto estiver aberta, só ela dá o resultado
  recusada?: boolean; // já saiu da contagem; fica guardada até a pessoa tocar no aviso
  incerta?: boolean; // não deu para ter certeza de que foi recusada
};

// Uma chave por operação: duas abas gravam ao mesmo tempo sem uma apagar o registro da outra.
const PREFIXO = 'smartlist:pendente:';

// O que voltou do IndexedDB e não coube no localStorage.
const reserva = new Map<string, Operacao>();

// As operações feitas nesta aba. É também a reserva para quando o localStorage falha.
const daAba = new Map<string, Operacao>();

// Cada aba segura uma trava enquanto existe; o navegador a solta quando a aba fecha ou trava de vez.
// É assim que as outras sabem se quem gravou ainda está lá para dar o resultado.
const travas = globalThis.navigator?.locks as LockManager | undefined; // navegador antigo não tem
const esquecidas = new Set<string>(); // para não voltarem se o localStorage não deixar apagar, ou por algo atrasado
const nomeTrava = (aba: string) => `smartlist:aba:${aba}`;
const ABA = globalThis.crypto.randomUUID?.() ?? String(Math.random()); // sem https o navegador não oferece randomUUID
void travas?.request(nomeTrava(ABA), { mode: 'exclusive' }, () => new Promise(() => {})).catch(() => {});

const meuUid = () => auth.currentUser?.uid ?? '';

// ---------- Guardar ----------
// Cada registro fica em dois lugares. O localStorage responde na hora e avisa as outras abas, mas chega ao disco com atraso.
// O IndexedDB (copia-pendentes.ts) chega na hora, mas demora a responder: serve para devolver, ao abrir, o que uma queda levou.
// Os dois podem falhar (navegação privada, memória cheia). A gravação de verdade não depende deles.

function tentar<T>(fazer: () => T, senao: T): T {
  try {
    return fazer();
  } catch {
    return senao;
  }
}

function lerGuardada(chave: string): Operacao | null {
  const op = tentar(() => JSON.parse(localStorage.getItem(chave) ?? 'null') as Operacao | null, null);
  return op?.id ? op : null;
}

function todas(): Operacao[] {
  const chaves = tentar(() => Object.keys(localStorage).filter((c) => c.startsWith(PREFIXO)), []);
  const porId = new Map(daAba);
  for (const chave of chaves) {
    const op = lerGuardada(chave);
    if (op && !porId.has(op.id) && !esquecidas.has(op.id)) porId.set(op.id, op);
  }
  for (const op of reserva.values()) if (!porId.has(op.id)) porId.set(op.id, op);
  return [...porId.values()].sort((a, b) => a.em - b.em);
}

const minhas = (uid = meuUid()) => todas().filter((op) => op.uid === uid);

/** Tudo o que está registrado desta pessoa: o que ainda não chegou e as recusas não dispensadas. */
export const operacoesDaPessoa = (): Operacao[] => minhas();

const noLocalStorage = (op: Operacao) => tentar(() => { localStorage.setItem(PREFIXO + op.id, JSON.stringify(op)); return true; }, false);

function guardar(op: Operacao, naCopia = mudarNaCopia) {
  if (esquecidas.has(op.id)) return; // a pessoa saiu, ou já viu
  if (daAba.has(op.id)) daAba.set(op.id, op);
  noLocalStorage(op);
  naCopia(op);
  avisarMudanca();
}

function tirarDaqui(id: string) {
  daAba.delete(id);
  reserva.delete(id);
  esquecidas.add(id);
  tentar(() => localStorage.removeItem(PREFIXO + id), undefined);
}

function esquecer(id: string) {
  tirarDaqui(id);
  apagarDaCopia([id]);
  avisarMudanca();
}

/** Apaga os registros de uma pessoa; usado quando ela sai deste aparelho. */
export function esquecerPessoa(uid: string): void {
  const ids = minhas(uid).map((op) => op.id);
  ids.forEach(tirarDaqui);
  // O IndexedDB pode ter mais, e responder só depois. O que esta aba gravar até lá já é de quem entrou de novo: fica.
  apagarPessoaDaCopia(uid, ids, (id) => daAba.has(id), (achados) => { achados.forEach(tirarDaqui); avisarMudanca(); });
  avisarMudanca();
}

/** Ao abrir: traz do IndexedDB o que falta aqui e devolve o que falta lá, como os registros de uma versão antiga do app. */
function juntar(daCopia: Linha[]): Linha[] {
  const aqui = new Map(todas().map((op) => [op.id, op]));
  const faltaLa = new Map<string, Linha>(aqui);
  for (const linha of daCopia) {
    const { id } = linha;
    const minha = aqui.get(id);
    if ('apagada' in linha) {
      if (!minha) continue;
      // O localStorage voltou velho de uma queda. A marca é renovada: ele pode voltar velho outra vez.
      tirarDaqui(id);
      faltaLa.set(id, { id, apagada: Date.now() });
    } else if (esquecidas.has(id)) {
      faltaLa.set(id, { id, apagada: Date.now() });
    } else if (!minha || (linha.recusada && !minha.recusada)) {
      // Recusada não volta a ser pendente: entre as duas versões, vale a que sabe da recusa.
      if (!noLocalStorage(linha)) reserva.set(id, linha);
      faltaLa.delete(id);
    } else if (linha.recusada === minha.recusada) faltaLa.delete(id);
  }
  avisarMudanca();
  return [...faltaLa.values()];
}

// Outra aba mexeu num registro. Pode ser de uma versão antiga do app, que só conhece o localStorage.
globalThis.addEventListener?.('storage', ({ key, newValue, oldValue }: StorageEvent) => {
  if (!key?.startsWith(PREFIXO)) return;
  const id = key.slice(PREFIXO.length);
  if (newValue !== null) {
    // Ela abriu bem na hora em que este era apagado aqui, e o trouxe de volta.
    if (esquecidas.has(id)) tentar(() => localStorage.removeItem(key), undefined);
    return;
  }
  const minha = daAba.get(id);
  if (minha && !minha.recusada) return; // ainda espera resposta nesta aba
  // A pessoa tocou em "Entendi" na outra aba: a recusa some daqui também, e não volta do IndexedDB se ele ainda estiver abrindo.
  // Só vale para a recusa: a de um pendente ainda pode chegar pela aba que o enviou, e precisa aparecer.
  if (tentar(() => (JSON.parse(oldValue ?? 'null') as Operacao | null)?.recusada, false)) esquecidas.add(id);
  daAba.delete(id);
  reserva.delete(id);
  apagarDaCopia([id]);
});

// ---------- Contar ----------

const observadores = new Set<() => void>();
function avisarMudanca() { observadores.forEach((avisar) => avisar()); }

/** Chama `avisar` quando algo muda aqui ou em outra aba. Devolve como parar. */
export function observarPendentes(avisar: () => void): () => void {
  observadores.add(avisar);
  window.addEventListener('storage', avisar);
  return () => {
    observadores.delete(avisar);
    window.removeEventListener('storage', avisar);
  };
}

export function contarPendentes(): number {
  return minhas().filter((op) => !op.recusada).length;
}

/** Quantas alterações desta pessoa ainda não chegaram ao servidor, somando todas as abas. */
export function usePendentes(): number {
  return useSyncExternalStore(observarPendentes, contarPendentes);
}

// ---------- Avisar da recusa ----------

let ultimasRecusas: Operacao[] = [];
function lerRecusas(): Operacao[] {
  const novas = minhas().filter((op) => op.recusada);
  // O React compara por identidade: sem mudança de verdade, precisa receber a mesma lista.
  if (!igual(novas, ultimasRecusas)) ultimasRecusas = novas;
  return ultimasRecusas;
}

export const haRecusas = () => lerRecusas().length > 0;

/** O que o servidor recusou e a pessoa ainda não dispensou, de todas as abas. */
export function useRecusas(): Operacao[] {
  return useSyncExternalStore(observarPendentes, lerRecusas);
}

const ouvintes = new Set<(ops: Operacao[]) => void>();

/** Chama `fn` a cada recusa, e logo de início com as que a pessoa ainda não viu. Devolve como parar. */
export function aoRecusar(fn: (ops: Operacao[]) => void): () => void {
  ouvintes.add(fn);
  const naoVistas = minhas().filter((op) => op.recusada);
  if (naoVistas.length > 0) fn(naoVistas);
  return () => void ouvintes.delete(fn);
}

/** A pessoa tocou no aviso: estas recusas não precisam aparecer de novo. */
export function dispensarRecusas(ops: Operacao[]): void {
  for (const op of ops) esquecer(op.id);
}

// ---------- Enviar ----------

let ultimoInstante = 0;
// Sempre crescente, para saber qual de duas gravações feitas no mesmo instante veio depois.
export const agora = () => (ultimoInstante = Math.max(Date.now(), ultimoInstante + 1));

/**
 * Faz a gravação e acompanha até o servidor responder. Não devolve promessa de propósito:
 * sem internet ela ficaria aberta, e nenhuma tela pode esperar por isso.
 */
export function enviar(nova: NovaOperacao, gravar: () => Promise<void>): void {
  const op: Operacao = { ...nova, id: crypto.randomUUID(), uid: meuUid(), em: agora(), aba: ABA };
  daAba.set(op.id, op);
  guardar(op, porNaCopia); // antes de gravar: se o app fechar no meio, sobra um aviso, nunca um sumiço
  void acompanhar(op, gravar);
}

async function acompanhar(op: Operacao, gravar: () => Promise<void>) {
  try {
    await gravar();
  } catch (erro) {
    // A resposta pode ter se perdido no caminho: o reenvio é recusado por ser repetido, mas a gravação valeu.
    // Se nem dá para conferir, o aviso diz "pode não ter sido aceita".
    const chegou = op.historicoNovo ? await noServidor(op).then((d) => confere(op, d, []), () => null) : false;
    if (!chegou) {
      console.error(erro); // a tela mostra um texto simples; o motivo exato fica para quem for investigar
      const recusada = { ...op, recusada: true, incerta: chegou === null };
      guardar(recusada);
      if (op.uid === meuUid()) ouvintes.forEach((avisar) => avisar([recusada]));
      return;
    }
  }
  esquecer(op.id);
}

// ---------- Conferir o que ficou de antes ----------

// Sempre do servidor: a cópia do aparelho mostraria a própria gravação que queremos conferir.
const noServidor = (op: Operacao) => getDocFromServer(doc(db, op.caminho));

function igual(a: unknown, b: unknown): boolean {
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return (a ?? null) === (b ?? null);
  const [ca, cb] = [Object.keys(a), Object.keys(b)];
  return Array.isArray(a) === Array.isArray(b) && ca.length === cb.length
    && ca.every((c) => Object.hasOwn(b, c) && igual((a as Record<string, unknown>)[c], (b as Record<string, unknown>)[c]));
}

const bate = (documento: DocumentSnapshot, campos: Record<string, Json>) =>
  documento.exists() && Object.entries(campos).every(([campo, valor]) => igual(documento.get(campo), valor));

/** O servidor está como a operação deixaria? `outras` são as demais operações da mesma pessoa. */
function confere(op: Operacao, documento: DocumentSnapshot, outras: Operacao[]): boolean {
  // Desfazer tem endereço fixo: se o registro é de outra pessoa, foi ela quem desfez, não esta gravação.
  if (op.historicoNovo) return documento.exists() && documento.get('uid') === op.uid;
  const depois = outras.filter((o) => o.caminho === op.caminho && o.em > op.em && !o.recusada);
  // Apagado e criado de novo: só vale se o que está lá é o novo e não pode ser o antigo. Uma simples alteração não prova nada.
  if (!op.esperado) {
    const { antes } = op;
    return !documento.exists() || (!!antes && !bate(documento, antes) && depois.some((o) => o.recria && o.esperado && bate(documento, o.esperado)));
  }
  // Criado e depois apagado: está como a gravação mais nova deixou.
  if (!documento.exists() && depois.some((o) => o.esperado === null)) return true;
  const campos = Object.entries(op.esperado);
  const itens = Object.entries(op.porId ?? {}).flatMap(([campo, lista]) => lista.map((item) => [campo, item] as const));
  const textos = Object.entries(op.contem ?? {}).flatMap(([campo, quais]) => Object.entries(quais).map(([texto, deve]) => [campo, texto, deve] as const));
  return documento.exists() && campos.length + itens.length + textos.length > 0 && campos.every(([campo, valor]) => {
    const atual: unknown = documento.get(campo);
    // Renomear duas vezes: o primeiro nome não está mais lá porque o segundo valeu.
    return igual(atual, valor) || depois.some((o) => o.esperado && campo in o.esperado && igual(atual, o.esperado[campo]));
  }) && itens.every(([campo, item]) => {
    const atuais: unknown = documento.get(campo);
    const esta = (x: Json) => Array.isArray(atuais) && atuais.some((a) => igual(a, x));
    return esta(item) || depois.some((o) => o.porId?.[campo]?.some((x) => x.id === item.id && esta(x)));
  }) && textos.every(([campo, texto, deve]) => {
    const atuais: unknown = documento.get(campo);
    return (Array.isArray(atuais) && atuais.includes(texto)) === deve || depois.some((o) => o.contem?.[campo]?.[texto] === !deve);
  });
}

/** Espera a internet voltar, ou 15 segundos quando o problema é outro. */
export function esperarConexao(): Promise<void> {
  return new Promise((pronto) => {
    const seguir = () => {
      clearTimeout(relogio);
      globalThis.removeEventListener?.('online', seguir);
      pronto();
    };
    const relogio = setTimeout(seguir, 15_000);
    globalThis.addEventListener?.('online', seguir);
  });
}

/** Espera o Firestore enviar o que tinha. Devolve false se a pessoa mudou no meio. */
async function esperarEnvio(uid: string): Promise<boolean> {
  while (meuUid() === uid) {
    try {
      await waitForPendingWrites(db);
      return meuUid() === uid;
    } catch {
      // O Firestore desiste da espera quando a pessoa muda; se ainda é a mesma, vale tentar de novo.
      if (meuUid() === uid) await esperarConexao();
    }
  }
  return false;
}

const PASSAGEIROS = ['unavailable', 'deadline-exceeded', 'cancelled', 'aborted', 'internal', 'resource-exhausted'];
/** Falha que passa sozinha, como falta de internet: vale perguntar de novo. */
export const falhaPassageira = (erro: unknown) => PASSAGEIROS.includes((erro as { code?: string }).code ?? '');

async function julgar(op: Operacao, outras: Operacao[]): Promise<'aceita' | 'recusada' | 'incerta' | 'depois'> {
  let olhadas = 0;
  while (meuUid() === op.uid) {
    try {
      if (confere(op, await noServidor(op), outras)) return 'aceita';
      // Olha duas vezes, com nova espera no meio: outra aba pode ter registrado a operação
      // e ainda não ter entregado a gravação ao Firestore.
      if (++olhadas === 2) return op.historicoNovo ? 'recusada' : 'incerta';
    } catch (erro) {
      // Sem acesso, por exemplo: não dá para saber, então avisa.
      if (!falhaPassageira(erro)) return 'incerta';
      await esperarConexao();
    }
    if (!(await esperarEnvio(op.uid))) break;
  }
  return 'depois';
}

/** As operações sem resultado que não são desta aba. */
const deFora = () => minhas().filter((op) => !daAba.has(op.id) && !op.recusada);

async function abasAbertas(): Promise<Set<string | undefined>> {
  const { held = [], pending = [] } = (await travas?.query().catch(() => undefined)) ?? {};
  // 'shared' é de quem só espera a aba fechar; a própria aba usa 'exclusive'.
  return new Set([...held, ...pending].filter((t) => t.mode === 'exclusive').map((t) => t.name));
}

let conferindo = false;
let conferirOutraVez = false;
async function conferirDeNovo() {
  conferirOutraVez = true;
  if (conferindo) return;
  conferindo = true;
  while (conferirOutraVez) {
    conferirOutraVez = false;
    await conferirAntigas().catch(console.error);
  }
  conferindo = false;
}

const vigiadas = new Set<string>();
/** Para cada aba que deixou algo sem resultado, espera ela fechar e então confere. */
function vigiarAbas() {
  for (const { aba } of deFora()) {
    if (!travas || !aba || vigiadas.has(aba)) continue;
    vigiadas.add(aba);
    // O navegador só entrega esta trava depois que a aba dona fecha.
    void travas.request(nomeTrava(aba), { mode: 'shared' }, () => {}).catch(() => {}).then(() => {
      vigiadas.delete(aba);
      return conferirDeNovo();
    });
  }
}

/** Confere agora e sempre que outra aba fechar deixando algo sem resultado. O que não valeu aparece em `useRecusas`. */
export function vigiarAntigas(): () => void {
  const aoVoltar = () => { if (deFora().length > 0) void conferirDeNovo(); };
  const parar = observarPendentes(vigiarAbas);
  window.addEventListener('online', aoVoltar);
  document.addEventListener('visibilitychange', aoVoltar);
  void conferirDeNovo();
  void copiaPronta().then(aoVoltar); // a cópia pode chegar depois do prazo de `conferirAntigas`
  vigiarAbas();
  return () => {
    parar();
    window.removeEventListener('online', aoVoltar);
    document.removeEventListener('visibilitychange', aoVoltar);
  };
}

/**
 * Confere o que ficou sem resposta de abas que não existem mais. Espera o envio terminar e devolve o que não valeu.
 * Pode demorar (sem internet, não termina): nenhuma tela deve esperar por ela.
 */
export async function conferirAntigas(): Promise<Operacao[]> {
  await esperarCopia(5000); // uma gravação que só está lá pode explicar a anterior
  const uid = meuUid();
  const abertas = await abasAbertas();
  const antigas = deFora().filter((op) => !op.aba || !abertas.has(nomeTrava(op.aba)));
  if (antigas.length === 0 || !(await esperarEnvio(uid))) return [];
  // As mais novas entram na comparação, inclusive as feitas enquanto esperava.
  const outras = [...antigas, ...minhas(uid)];
  const naoAceitas = await Promise.all(antigas.map(async (op) => {
    const resultado = await julgar(op, outras);
    // Outra aba pode ter resolvido esta enquanto conferíamos.
    if (resultado === 'depois' || !(lerGuardada(PREFIXO + op.id) ?? reserva.get(op.id))) return null;
    if (resultado === 'aceita') {
      esquecer(op.id);
      return null;
    }
    const recusada = { ...op, recusada: true, incerta: resultado === 'incerta' };
    // Passa a ser desta aba: se não couber no localStorage, o aviso aparece mesmo assim
    // e a operação não volta a ser conferida em laço.
    daAba.set(op.id, recusada);
    guardar(recusada);
    return recusada;
  }));
  return naoAceitas.filter((op) => op !== null);
}

ligarCopia(juntar);
