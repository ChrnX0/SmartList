import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import {
  CACHE_SIZE_UNLIMITED,
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import { opcoesFirebase } from './variaveis';

export { configFaltando } from './variaveis';

export const app = initializeApp(opcoesFirebase);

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
