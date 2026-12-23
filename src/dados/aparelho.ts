// Liga e desliga este aparelho para os avisos. Num celular dividido, quem sai não pode deixar os avisos dele para o próximo.
import { comPrazo, esvaziarBanco, gravarControle, lerControle } from './controle';
import { app, auth, enderecoFirestore } from './firebase';

const ouvintes = new Set<() => void>();
/** Chama `avisar` quando o aparelho é ligado ou desligado. */
export function observarAparelho(avisar: () => void): () => void {
  ouvintes.add(avisar);
  return () => void ouvintes.delete(avisar);
}

/** O service worker desta página. `ready` esperaria para sempre se ele não existisse. */
const oSw = async (): Promise<ServiceWorkerRegistration | undefined> => navigator.serviceWorker?.getRegistration();

/**
 * Grava ou apaga o cadastro do aparelho numa empresa. Vai pela API REST do Firestore, e não pelo SDK: um pedido do SDK sem resposta
 * impede o Firestore de ser encerrado, e a saída esperava mais 10 segundos por ele. Este se corta com `corte`, e nada fica na fila.
 */
async function noServidor(o: 'gravar' | 'apagar', empresaId: string, uid: string, fid: string, corte: AbortSignal) {
  const usuario = auth.currentUser;
  if (usuario?.uid !== uid) throw new Error('A conta mudou');
  const banco = `projects/${app.options.projectId}/databases/(default)`;
  const name = `${banco}/documents/empresas/${empresaId}/membros/${uid}/aparelhos/${fid}`;
  const resposta = await fetch(`${enderecoFirestore}/v1/${banco}/documents:commit`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await usuario.getIdToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ writes: [o === 'apagar' ? { delete: name }
      : { update: { name, fields: {} }, updateTransforms: [{ fieldPath: 'atualizadoEm', setToServerValue: 'REQUEST_TIME' }] }] }),
    signal: corte,
  });
  if (!resposta.ok) throw new Error(`Cadastro do aparelho recusado: ${resposta.status}`);
}

/** Uma ligação por vez. Quem desliga espera a que está no meio, ou ela gravaria depois de tudo apagado. */
let andando: Promise<unknown> = Promise.resolve();
/** Muda a cada desligamento: a ligação que estava no meio percebe e desiste. */
let vez = 0;
/** Interrompe os pedidos da ligação que está no meio. */
let cortar = () => {};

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
  const corte = new AbortController();
  cortar = () => corte.abort();
  const antes = (await lerControle())?.aparelho ?? null;
  // O Firebase confia no cadastro que ele mesmo guardou e não percebe que o navegador parou de receber.
  if (antes?.uid !== uid || !(await sw.pushManager.getSubscription())) await esquecerCadastro(sw);
  const fid = await registrar(sw, (novo) => {
    // O Google trocou o código com o app aberto. `ligar` acha o novo e tira o velho.
    void lerControle().then((c) => (c?.aparelho?.uid === uid && c.aparelho.fid !== novo ? ligarAparelho(uid, c.aparelho.empresas) : undefined)).catch(console.error);
  });
  if (!vale()) return esquecerCadastro(sw);
  setTimeout(cortar, 10_000); // sinal fraco não pode deixar o botão preso
  // Antes de gravar nas empresas: se o app fechar no meio, a saída ainda sabe de onde apagar.
  const todas = [...new Set([...empresas, ...(antes?.uid === uid ? antes.empresas : [])])];
  if (!(await gravarControle({ aparelho: { uid, fid, empresas: todas } }))) throw new Error('Não deu para guardar o aparelho');
  if (antes?.uid === uid && antes.fid !== fid) await Promise.allSettled(antes.empresas.map((e) => noServidor('apagar', e, uid, antes.fid, corte.signal)));
  const gravadas = await Promise.allSettled(empresas.map((e) => noServidor('gravar', e, uid, fid, corte.signal)));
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
  cortar();
  await comPrazo(andando.catch(() => {}), 1000);
  const controle = await lerControle();
  const aparelho = controle?.aparelho;
  if (controle && !aparelho) return;
  // Se não deu para ler, não se sabe de onde apagar; a parte do aparelho ainda dá para fazer.
  if (aparelho && navigator.onLine && auth.currentUser?.uid === aparelho.uid) {
    const { uid, fid, empresas } = aparelho;
    const corte = new AbortController();
    await comPrazo(Promise.allSettled([
      ...empresas.map((e) => noServidor('apagar', e, uid, fid, corte.signal)),
      import('./mensagens').then(({ cancelar }) => cancelar()),
    ]), 2000);
    corte.abort();
  }
  const sw = await oSw().catch(() => undefined);
  await esquecerCadastro(sw);
  await gravarControle({ aparelho: null, vistos: null });
  // Os que já estão na barra trazem nomes e quantidades da conta que saiu.
  await comPrazo((async () => (await sw?.getNotifications())?.forEach((n) => n.close()))(), 2000);
  ouvintes.forEach((f) => f());
}
