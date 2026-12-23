// Liga e desliga este aparelho para os avisos. Num celular dividido, quem sai não pode deixar os avisos dele para o próximo.
import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { comPrazo, esvaziarBanco, gravarControle, lerControle } from './controle';
import { auth, db } from './firebase';

const ouvintes = new Set<() => void>();
/** Chama `avisar` quando o aparelho é ligado ou desligado. */
export function observarAparelho(avisar: () => void): () => void {
  ouvintes.add(avisar);
  return () => void ouvintes.delete(avisar);
}

/** O service worker desta página. `ready` esperaria para sempre se ele não existisse. */
const oSw = async (): Promise<ServiceWorkerRegistration | undefined> => navigator.serviceWorker?.getRegistration();

const caminho = (empresaId: string, uid: string, fid: string) => doc(db, `empresas/${empresaId}/membros/${uid}/aparelhos/${fid}`);

// Transação, e não uma gravação comum: sem internet ela falha na hora, em vez de entrar na fila e prender a saída.
const gravar = (empresaId: string, uid: string, fid: string) =>
  runTransaction(db, async (t) => void t.set(caminho(empresaId, uid, fid), { atualizadoEm: serverTimestamp() }));
const apagar = (empresaId: string, uid: string, fid: string) => runTransaction(db, async (t) => void t.delete(caminho(empresaId, uid, fid)));

/** Uma ligação por vez. Quem desliga espera a que está no meio, ou ela gravaria depois de tudo apagado. */
let andando: Promise<unknown> = Promise.resolve();
/** Muda a cada desligamento: a ligação que estava no meio percebe e desiste. */
let vez = 0;

/**
 * Cadastra este aparelho em todas as empresas da pessoa. Serve também para renovar: repetir não faz mal.
 * Precisa de internet e da permissão já dada. Rejeita se não conseguir.
 */
export function ligarAparelho(uid: string, empresas: string[]): Promise<void> {
  const esta = vez;
  const fez = andando.catch(() => {}).then(() => ligar(uid, empresas, () => esta === vez && auth.currentUser?.uid === uid));
  andando = fez;
  return fez;
}

async function ligar(uid: string, empresas: string[], vale: () => boolean) {
  if (!vale()) return;
  const sw = await oSw();
  if (!sw) throw new Error('Sem service worker');
  const { registrar } = await import('./mensagens');
  const antes = (await lerControle())?.aparelho ?? null;
  // O Firebase confia no cadastro que ele mesmo guardou e não percebe que o navegador parou de receber.
  if (antes?.uid !== uid || !(await sw.pushManager.getSubscription())) await esquecerCadastro(sw);
  const fid = await registrar(sw, (novo) => {
    // O Google trocou o código com o app aberto. `ligar` acha o novo e tira o velho.
    void lerControle().then((c) => (c?.aparelho?.uid === uid && c.aparelho.fid !== novo ? ligarAparelho(uid, c.aparelho.empresas) : undefined)).catch(console.error);
  });
  if (!vale()) return esquecerCadastro(sw);
  // Antes de gravar nas empresas: se o app fechar no meio, a saída ainda sabe de onde apagar.
  const todas = [...new Set([...empresas, ...(antes?.uid === uid ? antes.empresas : [])])];
  if (!(await gravarControle({ aparelho: { uid, fid, empresas: todas } }))) throw new Error('Não deu para guardar o aparelho');
  if (antes?.uid === uid && antes.fid !== fid) await Promise.allSettled(antes.empresas.map((e) => apagar(e, uid, antes.fid)));
  const gravadas = await Promise.allSettled(empresas.map((e) => gravar(e, uid, fid)));
  ouvintes.forEach((f) => f());
  // Uma empresa pode ter tirado a pessoa agora mesmo; as outras valem.
  const falhou = gravadas.find((g) => g.status === 'rejected');
  if (falhou && !gravadas.some((g) => g.status === 'fulfilled')) throw falhou.reason;
}

/** O que não depende de internet: o navegador para de receber, e o próximo cadastro começa do zero, com outro código. */
async function esquecerCadastro(sw: ServiceWorkerRegistration | undefined) {
  await comPrazo((async () => (await sw?.pushManager?.getSubscription())?.unsubscribe())(), 2000);
  // Os nomes que o Firebase dá aos bancos dele. Sem o cadastro guardado, ele faz outro.
  for (const banco of ['firebase-messaging-database', 'firebase-installations-database']) await comPrazo(esvaziarBanco(banco), 2000);
}

/**
 * Este aparelho deixa de receber os avisos de quem estava ligado. Não rejeita e não prende: a parte que depende de internet
 * tem prazo curto. Chamar antes do signOut, enquanto a pessoa ainda pode apagar o cadastro dela.
 */
export async function desligarAparelho(): Promise<void> {
  vez++;
  await comPrazo(andando.catch(() => {}), 2000);
  const aparelho = (await lerControle())?.aparelho;
  if (!aparelho) return;
  const { uid, fid, empresas } = aparelho;
  if (navigator.onLine && auth.currentUser?.uid === uid) {
    await comPrazo(Promise.allSettled([
      ...empresas.map((e) => apagar(e, uid, fid)),
      import('./mensagens').then(({ cancelar }) => cancelar()),
    ]), 3000);
  }
  const sw = await oSw().catch(() => undefined);
  await esquecerCadastro(sw);
  await gravarControle({ aparelho: null, vistos: null });
  // Os que já estão na barra trazem nomes e quantidades da conta que saiu.
  await comPrazo((async () => (await sw?.getNotifications())?.forEach((n) => n.close()))(), 2000);
  ouvintes.forEach((f) => f());
}
