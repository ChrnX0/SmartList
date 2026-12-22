import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

declare const self: ServiceWorkerGlobalScope;

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

// Qualquer endereço do app abre o index.html guardado, mesmo sem internet.
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html')));

// Enviado pelo botão "Atualizar".
self.addEventListener('message', (evento) => {
  if (evento.data?.type === 'SKIP_WAITING') self.skipWaiting();
});
