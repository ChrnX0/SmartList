import { GoogleAuthProvider, onAuthStateChanged, signInWithCredential, signInWithPopup, type User } from 'firebase/auth';
import { useEffect, useState } from 'react';
import { auth } from './firebase';

export type Sessao = { estado: 'carregando' | 'fora' | 'dentro'; usuario: User | null };

export function useSessao(): Sessao {
  const [sessao, setSessao] = useState<Sessao>({ estado: 'carregando', usuario: null });
  useEffect(
    () => onAuthStateChanged(auth, (usuario) => setSessao({ estado: usuario ? 'dentro' : 'fora', usuario })),
    [],
  );
  return sessao;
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
