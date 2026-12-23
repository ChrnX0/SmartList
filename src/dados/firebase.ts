import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import {
  CACHE_SIZE_UNLIMITED,
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';

const env = import.meta.env;

const variaveis = {
  VITE_FIREBASE_API_KEY: env.VITE_FIREBASE_API_KEY,
  VITE_FIREBASE_AUTH_DOMAIN: env.VITE_FIREBASE_AUTH_DOMAIN,
  VITE_FIREBASE_PROJECT_ID: env.VITE_FIREBASE_PROJECT_ID,
  VITE_FIREBASE_APP_ID: env.VITE_FIREBASE_APP_ID,
};

/** Nomes das variáveis que faltam; com alguma faltando, o app só mostra o aviso. */
export const configFaltando = Object.entries(variaveis)
  .filter(([, valor]) => !valor)
  .map(([nome]) => nome);

// O texto de reserva evita que o Firebase quebre a tela antes de o aviso aparecer.
const ou = (valor: string | undefined) => valor || 'sem-configuracao';

export const app = initializeApp({
  apiKey: ou(variaveis.VITE_FIREBASE_API_KEY),
  authDomain: ou(variaveis.VITE_FIREBASE_AUTH_DOMAIN),
  projectId: ou(variaveis.VITE_FIREBASE_PROJECT_ID),
  appId: ou(variaveis.VITE_FIREBASE_APP_ID),
});

export const auth = getAuth(app);

// Guarda uma cópia no aparelho, sem limite, para as listas abrirem sem internet.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager(),
    cacheSizeBytes: CACHE_SIZE_UNLIMITED,
  }),
});

/** Onde o Firestore atende pedidos feitos sem o SDK (ver escondidos.ts). */
export let enderecoFirestore = 'https://firestore.googleapis.com';

// As duas condições juntas: uma variável esquecida na publicação não liga o app a um banco de mentira.
if (import.meta.env.MODE === 'emulador' && import.meta.env.VITE_EMULADOR === '1') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  enderecoFirestore = 'http://127.0.0.1:8080';
}
