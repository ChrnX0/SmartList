import { GoogleAuthProvider, onAuthStateChanged, signInWithCredential, signInWithPopup, signOut, type User } from 'firebase/auth';
import { terminate } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { auth, db } from './firebase';
import { comPrazo, limparCopia, limpezaPendente, marcarLimpeza } from './limpeza';
import { contarPendentes, esquecerPessoa } from './pendentes';

/** `sobras`: não deu para apagar os dados de quem saiu; ninguém entra até conseguir. */
export type Sessao = { estado: 'carregando' | 'fora' | 'dentro' | 'sobras'; usuario: User | null };

export function useSessao(): Sessao {
  const [sessao, setSessao] = useState<Sessao>({ estado: 'carregando', usuario: null });
  useEffect(() => {
    let ativo = true;
    let parar = () => {};
    void terminarSaida().then((limpo) => {
      if (!ativo) return;
      if (!limpo) return setSessao({ estado: 'sobras', usuario: null });
      parar = onAuthStateChanged(auth, (usuario) => {
        // Durante a saída a tela fica vazia até recarregar, para ninguém entrar no meio da limpeza.
        const fora = saindo ? 'carregando' : 'fora';
        setSessao({ estado: usuario ? 'dentro' : fora, usuario });
      });
    });
    return () => { ativo = false; parar(); };
  }, []);
  return sessao;
}

// ---------- Sair ----------

let saindo = false;
let saida: Promise<boolean> | undefined;

/** Se o app fechou no meio de uma saída, termina antes de abrir para outra pessoa. */
function terminarSaida(): Promise<boolean> {
  return (saida ??= (async () => {
    const uid = limpezaPendente();
    if (uid === null) return true;
    if (!(await comPrazo(signOut(auth)))) return false;
    esquecerPessoa(uid);
    const limpo = await limparCopia();
    if (limpo) marcarLimpeza(null);
    return limpo;
  })());
}

// Aviso para as outras abas: elas também mostram os dados de quem saiu e precisam recarregar.
const CHAVE_SAIU = 'smartlist:saiu';
// Volta para o início, e não para o endereço atual, que pode ser o de uma lista de quem saiu.
const recomecar = () => window.location.replace('/');
window.addEventListener('storage', (evento) => {
  if (evento.key === CHAVE_SAIU && evento.newValue) recomecar();
});

/** Sai do app, a não ser que haja alteração não enviada: aí devolve 'ha-pendentes' e nada acontece. */
export async function sair(): Promise<'saiu' | 'ha-pendentes'> {
  if (contarPendentes() > 0) return 'ha-pendentes';
  await sairMesmoAssim();
  return 'saiu';
}

/** Sai e apaga a cópia do aparelho, inclusive o que não foi enviado. No fim, a página recarrega. */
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
  try {
    localStorage.setItem(CHAVE_SAIU, String(Date.now()));
  } catch { /* as outras abas ainda percebem a saída pela conta */ }
  await comPrazo(terminate(db)); // o banco precisa estar parado para ser apagado
  // Se não conseguir, a marca fica e a próxima abertura tenta de novo antes de deixar alguém entrar.
  if (await limparCopia()) marcarLimpeza(null);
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
