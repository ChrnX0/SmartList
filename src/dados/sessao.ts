import { GoogleAuthProvider, onAuthStateChanged, signInWithCredential, signInWithPopup, signOut, type User } from 'firebase/auth';
import { terminate, waitForPendingWrites } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { desligarAparelho } from './aparelho';
import { esquecerCancelamentos, haCancelamentosPorVer } from './cancelamentos';
import { copiaEmDia, copiaPronta, esperarCopia } from './copia-pendentes';
import type { Controle } from './controle';
import { desligarEspera } from './espera';
import { auth, db } from './firebase';
import {
  apagarChavesAntigas, avisarOutrasAbas, CHAVE_RECOMECAR, comPrazo, gravarControle, lerControle, limparCopia, saindoNestaAba, seNinguemSai, umaPorVez,
} from './limpeza';
import { contarPendentes, esquecerPessoa, haRecusas } from './pendentes';

/**
 * `saindo`: apagando os dados de quem tocou em Sair. `limpando`: apagando os de quem usou o aparelho antes.
 * `sobras`: não deu para apagar. `falhou`: não deu para registrar de quem é a cópia. Nos dois, ninguém usa o app até conseguir.
 */
export type Sessao =
  | { estado: 'carregando' | 'fora' | 'saindo' | 'limpando' | 'sobras' | 'falhou'; usuario: null }
  | { estado: 'dentro'; usuario: User };

export function useSessao(): Sessao {
  const [sessao, setSessao] = useState<Sessao>({ estado: 'carregando', usuario: null });
  useEffect(() => {
    let ativo = true;
    let parar = () => {};
    let mudancas = 0;
    const mostrar = (nova: Sessao) => { if (ativo) setSessao(nova); };
    const semUsuario = (estado: Exclude<Sessao['estado'], 'dentro'>) => mostrar({ estado, usuario: null });
    // Com a contagem completa antes de alguém aparecer dentro, o número não muda na frente da pessoa.
    void Promise.all([terminarSaida(() => semUsuario('saindo')), esperarCopia(1000)]).then(([fim]) => {
      if (!ativo) return;
      if (fim !== 'pronto') return semUsuario(fim);
      parar = onAuthStateChanged(auth, async (usuario) => {
        const esta = ++mudancas;
        desligarEspera(); // as buscas da lista que ficou para trás são da conta anterior
        // Durante a saída não mostra a tela de entrar, para ninguém entrar no meio da limpeza.
        if (!usuario) {
          semUsuario(saindo ? 'saindo' : 'fora');
          // A sessão acabou sem o botão Sair: sem ninguém dentro, os avisos daquela conta não devem mais aparecer.
          if (!saindo) await desligarAparelho();
          return;
        }
        semUsuario('carregando');
        const resultado = await prepararPara(usuario.uid, () => semUsuario('limpando'));
        if (esta !== mudancas) return; // a conta mudou de novo enquanto preparava
        if (resultado === 'pronto') return mostrar({ estado: 'dentro', usuario });
        if (resultado !== 'recarregando') semUsuario(resultado);
      });
    });
    return () => { ativo = false; parar(); };
  }, []);
  return sessao;
}

// ---------- Apagar os dados de quem usou antes ----------

let saindo = false;
let saida: ReturnType<typeof terminarSaida> | undefined;

// Volta para o início, e não para o endereço atual, que pode ser o de uma lista de quem saiu.
const recomecar = () => window.location.replace('/');
window.addEventListener('storage', (evento) => {
  if (evento.key === CHAVE_RECOMECAR && evento.newValue) recomecar();
});

/** Se o app fechou no meio de uma saída, termina antes de abrir para outra pessoa. */
function terminarSaida(aoComecar: () => void): Promise<'pronto' | 'sobras' | 'falhou'> {
  return (saida ??= (async () => {
    apagarChavesAntigas();
    const antes = await lerControle();
    if (!antes) return 'falhou';
    if (antes.saindo === null) return 'pronto';
    aoComecar();
    const limpo = await umaPorVez(async () => {
      const uid = (await lerControle())?.saindo;
      if (uid === null) return true; // outra aba terminou enquanto esta esperava a vez
      if (uid === undefined) return false;
      await comPrazo(auth.authStateReady()); // só a própria pessoa consegue apagar o cadastro do aparelho
      await desligarAparelho();
      if (!(await comPrazo(signOut(auth)))) return false;
      esquecerPessoa(uid);
      esquecerCancelamentos(uid);
      await copiaEmDia(1000);
      return concluirSaida();
    }).catch(() => false);
    return limpo ? 'pronto' : 'sobras';
  })());
}

// Se não conseguir, a marca `saindo` fica, e a próxima abertura tenta de novo antes de deixar alguém entrar.
const concluirSaida = async () => (await limparCopia()) && gravarControle({ dono: null, saindo: null });

/**
 * Deixa a cópia do aparelho pronta para quem entrou. O dono novo está no disco antes de o app aparecer:
 * nada desta pessoa pode entrar numa cópia que ainda consta como de outra.
 */
async function prepararPara(uid: string, aoLimpar: () => void): Promise<'pronto' | 'recarregando' | 'sobras' | 'falhou'> {
  const antes = await lerControle();
  const jaEra = antes?.dono === uid;
  if (jaEra && antes.saindo === null) return 'pronto';
  /** Uma saída que não terminou deixou a marca. Se ela ficasse, a próxima abertura tiraria da conta quem entrou agora. */
  const semMarca = () => seNinguemSai(() => gravarControle({ saindo: null }));
  const resultado = await umaPorVez(async () => {
    const agora = await lerControle();
    const feito = await preparar(agora);
    if (feito === 'pronto' && agora?.saindo != null) await semMarca().catch(console.error);
    return feito;
  }).catch(() => (jaEra ? 'pronto' as const : 'sobras' as const));
  if (resultado !== 'pronto' || !encerrado) return resultado;
  recomecar(); // o Firestore desta página foi encerrado; só uma nova carga o traz de volta
  return 'recarregando';

  async function preparar(agora: Controle | null): Promise<'pronto' | 'sobras' | 'falhou'> {
    if (!agora) return 'falhou';
    if (agora.dono === uid) {
      // Outra aba preparou enquanto esta esperava. Se apagou uma cópia, o Firestore daqui foi encerrado junto.
      encerrado = !!antes?.dono && !jaEra;
      return 'pronto';
    }
    await desligarAparelho(); // se estava ligado, era para outra pessoa
    if (agora.dono === null) return (await gravarControle({ dono: uid })) ? 'pronto' : 'falhou';
    // A sessão anterior acabou sem o botão Sair e a cópia ficou. Os registros do que aquela pessoa não enviou
    // continuam em pendentes.ts: a fila some junto com a cópia, e ela precisa ser avisada quando voltar.
    aoLimpar();
    await comPrazo(terminate(db));
    encerrado = true;
    if (!(await limparCopia())) return 'sobras';
    if (!(await gravarControle({ dono: uid }))) return 'falhou';
    avisarOutrasAbas();
    return 'pronto';
  }
}
let encerrado = false;

// ---------- Sair ----------

/**
 * Espera o Firestore enviar tudo o que está na fila dele e a contagem estar completa. Sem internet, só termina se a fila
 * estiver vazia. Sem a contagem completa, "não há mais nada" poderia esconder uma recusa.
 */
export const filaEnviada = () => Promise.all([waitForPendingWrites(db), copiaPronta()]);

/**
 * Sai do app, a não ser que a pessoa precise saber de algo antes; aí nada acontece e devolve o motivo:
 * 'ha-pendentes', alteração não enviada; 'ha-recusas', recusa ou resultado de convite cancelado que ela ainda não viu;
 * 'talvez-pendentes', o Firestore tem algo a enviar que não está na contagem.
 * `haAviso`: a tela mostra um aviso que só ela sabe, tirado da lista de pessoas.
 */
export async function sair(haAviso = false): Promise<'saiu' | 'ha-pendentes' | 'talvez-pendentes' | 'ha-recusas'> {
  if (contarPendentes() > 0) return 'ha-pendentes';
  // A contagem pode não saber de tudo: o app acabou de abrir, ou o aparelho não deixou guardar o registro.
  // Por isso pergunta também ao Firestore.
  const enviou = await comPrazo(filaEnviada(), 2000);
  if (contarPendentes() > 0) return 'ha-pendentes';
  if (!enviou) return 'talvez-pendentes';
  if (haAviso || haRecusas() || haCancelamentosPorVer()) return 'ha-recusas';
  await sairMesmoAssim();
  return 'saiu';
}

/**
 * Sai e apaga a cópia do aparelho, inclusive o que não foi enviado e as recusas. No fim, a página recarrega.
 * Só chamar depois de mostrar à pessoa o que ela perde.
 */
export const sairMesmoAssim = (): Promise<void> => saindoNestaAba(async () => {
  const uid = auth.currentUser?.uid ?? '';
  saindo = true;
  // Se não der para marcar, segue: o dono continua registrado e a cópia some quando outra pessoa entrar.
  // A marca também faz o service worker parar de mostrar avisos desta pessoa na mesma hora.
  await gravarControle({ saindo: uid });
  await desligarAparelho(); // antes do signOut: depois dele não dá mais para apagar o cadastro
  try {
    await signOut(auth);
  } catch (erro) {
    saindo = false;
    await gravarControle({ saindo: null });
    throw erro;
  }
  esquecerPessoa(uid);
  esquecerCancelamentos(uid);
  avisarOutrasAbas();
  await umaPorVez(async () => {
    // O banco precisa estar parado para ser apagado; e os registros desta pessoa, apagados antes de recarregar.
    await Promise.all([comPrazo(terminate(db)), copiaEmDia(1000)]);
    await concluirSaida();
  }).catch(console.error); // a marca ficou: a próxima abertura termina
  recomecar();
});

export async function entrar(): Promise<void> {
  await signInWithPopup(auth, new GoogleAuthProvider());
}

declare global {
  interface Window {
    /** Só existe na versão do emulador. */
    entrarComo?: (pessoa: { sub: string; email: string; nome: string }) => Promise<void>;
  }
}

// Atalho dos testes: o emulador aceita um "token" sem assinatura. Some da versão de publicar.
if (import.meta.env.MODE === 'emulador' && import.meta.env.VITE_EMULADOR === '1') {
  window.entrarComo = async ({ sub, email, nome }) => {
    const token = JSON.stringify({ sub, email, name: nome, email_verified: true });
    await signInWithCredential(auth, GoogleAuthProvider.credential(token));
  };
}
