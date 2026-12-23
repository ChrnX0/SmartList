interface ImportMetaEnv {
  readonly VITE_EMULADOR?: string;
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  readonly VITE_VAPID_KEY?: string;
}
// Para o service worker, que não usa os tipos do Vite.
interface ImportMeta { readonly env: ImportMetaEnv }
