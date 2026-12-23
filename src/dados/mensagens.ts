// A parte do Firebase que recebe avisos. Só entra por import(): quem não liga os avisos nem a executa.
import { getMessaging, onRegistered, register, unregister } from 'firebase/messaging';
import { app } from './firebase';
import { CHAVE_VAPID } from './variaveis';

/**
 * Cadastra este aparelho no Google e devolve o código dele. Precisa de internet e da permissão já dada.
 * `aoMudar`: o código pode ser trocado mais tarde, com o app aberto.
 */
export function registrar(sw: ServiceWorkerRegistration, aoMudar: (fid: string) => void): Promise<string> {
  const mensagens = getMessaging(app);
  return new Promise((sim, nao) => {
    let primeiro = true;
    onRegistered(mensagens, (fid) => {
      if (!primeiro) return aoMudar(fid);
      primeiro = false;
      sim(fid);
    });
    register(mensagens, { vapidKey: CHAVE_VAPID, serviceWorkerRegistration: sw }).catch(nao);
  });
}

/** Desfaz o cadastro no Google. */
export const cancelar = (): Promise<void> => unregister(getMessaging(app));
