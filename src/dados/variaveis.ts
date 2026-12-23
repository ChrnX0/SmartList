// O que identifica o projeto no Firebase. Fica à parte porque o service worker também precisa, e ele não usa o resto.
const env = import.meta.env;

export const variaveis = {
  VITE_FIREBASE_API_KEY: env.VITE_FIREBASE_API_KEY,
  VITE_FIREBASE_AUTH_DOMAIN: env.VITE_FIREBASE_AUTH_DOMAIN,
  VITE_FIREBASE_PROJECT_ID: env.VITE_FIREBASE_PROJECT_ID,
  VITE_FIREBASE_APP_ID: env.VITE_FIREBASE_APP_ID,
};

/** Nomes das variáveis que faltam; com alguma faltando, o app só mostra o aviso. */
export const configFaltando = Object.entries(variaveis)
  .filter(([, valor]) => !valor)
  .map(([nome]) => nome);

/** A chave pública dos avisos no celular. */
export const CHAVE_VAPID = env.VITE_VAPID_KEY || '';
const REMETENTE = env.VITE_FIREBASE_MESSAGING_SENDER_ID || '';
/** Sem estas duas o app funciona inteiro; só não oferece os avisos no celular. */
export const avisosConfigurados = configFaltando.length === 0 && !!CHAVE_VAPID && !!REMETENTE;

// O texto de reserva evita que o Firebase quebre a tela antes de o aviso aparecer.
const ou = (valor: string | undefined) => valor || 'sem-configuracao';

export const opcoesFirebase = {
  apiKey: ou(variaveis.VITE_FIREBASE_API_KEY),
  authDomain: ou(variaveis.VITE_FIREBASE_AUTH_DOMAIN),
  projectId: ou(variaveis.VITE_FIREBASE_PROJECT_ID),
  appId: ou(variaveis.VITE_FIREBASE_APP_ID),
  ...(REMETENTE && { messagingSenderId: REMETENTE }),
};
