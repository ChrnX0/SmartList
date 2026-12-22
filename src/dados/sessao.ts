import { GoogleAuthProvider, onAuthStateChanged, signInWithCredential, signInWithPopup, signOut, type User } from 'firebase/auth';
import { terminate, waitForPendingWrites } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { auth, db } from './firebase';
import {
  avisarOutrasAbas, CHAVE_RECOMECAR, comPrazo, donoDaCopia, limparCopia, limpezaPendente, marcarLimpeza, registrarDono, umaPorVez,
} from './limpeza';
import { contarPendentes, esquecerPessoa, haRecusas } from './pendentes';

/**
 * `saindo`: apagando os dados de quem tocou em Sair. `limpando`: apagando os de quem usou o aparelho antes.
 * `sobras`: não deu para apagar; ninguém usa o app até conseguir.
 */
export type Sessao =
  | { estado: 'carregando' | 'fora' | 'saindo' | 'limpando' | 'sobras'; usuario: null }
  | { estado: 'dentro'; usuario: User };

export function useSessao(): Sessao {
  const [sessao, setSessao] = useState<Sessao>(() => ({ estado: limpezaPendente() === null ? 'carregando' : 'saindo', usuario: null }));
  useEffect(() => {
    let ativo = true;
    let parar = () => {};
    const mostrar = (nova: Sessao) => { if (ativo) setSessao(nova); };
    void terminarSaida().then((limpo) => {
      if (!ativo) return;
      if (!limpo) return mostrar({ estado: 'sobras', usuario: null });
      parar = onAuthStateChanged(auth, (usuario) => {
        // Durante a saída não mostra a tela de entrar, para ninguém entrar no meio da limpeza.
        if (!usuario) return mostrar({ estado: saindo ? 'saindo' : 'fora', usuario: null });
        const dono = donoDaCopia();
        if (dono === null || dono === usuario.uid) {
          registrarDono(usuario.uid);
          return mostrar({ estado: 'dentro', usuario });
        }
        // A sessão anterior acabou sem o botão Sair e a cópia ficou: some antes de esta pessoa ver o app.
        mostrar({ estado: 'limpando', usuario: null });
        void trocarDono(usuario.uid).then((limpou) => { if (!limpou) mostrar({ estado: 'sobras', usuario: null }); });
      });
    });
    return () => { ativo = false; parar(); };
  }, []);
  return sessao;
}

// ---------- Apagar os dados de quem usou antes ----------

let saindo = false;
let saida: Promise<boolean> | undefined;

// Volta para o início, e não para o endereço atual, que pode ser o de uma lista de quem saiu.
const recomecar = () => window.location.replace('/');
window.addEventListener('storage', (evento) => {
  if (evento.key === CHAVE_RECOMECAR && evento.newValue) recomecar();
});

/** Se o app fechou no meio de uma saída, termina antes de abrir para outra pessoa. */
function terminarSaida(): Promise<boolean> {
  if (limpezaPendente() === null) return Promise.resolve(true);
  return (saida ??= umaPorVez(async () => {
    const uid = limpezaPendente();
    if (uid === null) return true; // outra aba terminou enquanto esta esperava a vez
    if (!(await comPrazo(signOut(auth)))) return false;
    esquecerPessoa(uid);
    return concluirSaida();
  }));
}

async function concluirSaida(): Promise<boolean> {
  // Se não conseguir, a marca fica, e a próxima abertura tenta de novo antes de deixar alguém entrar.
  if (!(await limparCopia())) return false;
  registrarDono(null);
  marcarLimpeza(null);
  return true;
}

/**
 * Apaga a cópia da pessoa anterior e recarrega. Os registros do que ela não enviou ficam em pendentes.ts:
 * a fila de envio some junto com a cópia, e ela precisa ser avisada quando voltar.
 */
async function trocarDono(uid: string): Promise<boolean> {
  const limpo = await umaPorVez(async () => {
    if (donoDaCopia() === uid) return true; // outra aba já limpou
    await comPrazo(terminate(db));
    if (!(await limparCopia())) return false;
    registrarDono(uid);
    avisarOutrasAbas();
    return true;
  });
  if (limpo) recomecar(); // o Firestore desta página foi encerrado
  return limpo;
}

// ---------- Sair ----------

/** Espera o Firestore enviar tudo o que está na fila dele. Sem internet, só termina se a fila estiver vazia. */
export const filaEnviada = () => waitForPendingWrites(db);

/**
 * Sai do app, a não ser que a pessoa precise saber de algo antes; aí nada acontece e devolve o motivo:
 * 'ha-pendentes', alteração não enviada; 'ha-recusas', recusa que ela ainda não dispensou;
 * 'talvez-pendentes', o Firestore tem algo a enviar que não está na contagem.
 */
export async function sair(): Promise<'saiu' | 'ha-pendentes' | 'talvez-pendentes' | 'ha-recusas'> {
  if (contarPendentes() > 0) return 'ha-pendentes';
  // A contagem vive no localStorage, que o navegador grava no disco com atraso: numa queda ela pode se perder
  // e a baixa continuar na fila. Por isso pergunta também ao Firestore.
  const enviou = await comPrazo(filaEnviada(), 2000);
  if (contarPendentes() > 0) return 'ha-pendentes';
  if (!enviou) return 'talvez-pendentes';
  if (haRecusas()) return 'ha-recusas';
  await sairMesmoAssim();
  return 'saiu';
}

/**
 * Sai e apaga a cópia do aparelho, inclusive o que não foi enviado e as recusas. No fim, a página recarrega.
 * Só chamar depois de mostrar à pessoa o que ela perde.
 */
export async function sairMesmoAssim(): Promise<void> {
  const uid = auth.currentUser?.uid ?? '';
  saindo = true;
  marcarLimpeza(uid);
  try {
    await signOut(auth);
  } catch (erro) {
    saindo = false;
    marcarLimpeza(null);
    throw erro;
  }
  esquecerPessoa(uid);
  avisarOutrasAbas();
  await umaPorVez(async () => {
    await comPrazo(terminate(db)); // o banco precisa estar parado para ser apagado
    if (limpezaPendente() !== null) await concluirSaida();
  });
  recomecar();
}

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
