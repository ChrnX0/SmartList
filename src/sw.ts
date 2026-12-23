import { initializeApp } from 'firebase/app';
import { getMessaging, onBackgroundMessage } from 'firebase/messaging/sw';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { gravarControle, lerControle } from './dados/controle';
import { avisosConfigurados, opcoesFirebase } from './dados/variaveis';
import { avisoRepetido, chaveDoAviso, juntarAvisos, podeMostrar, type AvisoNaBarra, type DadosAviso } from './dominio/avisos';

declare const self: ServiceWorkerGlobalScope;

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

// Qualquer endereço do app abre o index.html guardado, mesmo sem internet.
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html')));

// Enviado pelo botão "Atualizar".
self.addEventListener('message', (evento) => {
  if (evento.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

// ---------- Avisos no celular ----------

const ehDaPessoaAtual = async (para: string) => podeMostrar(await lerControle(), para);

async function abrir({ para, empresaId, listaId }: AvisoNaBarra) {
  const pode = await ehDaPessoaAtual(para);
  const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const janela = janelas.find((j) => j.visibilityState === 'visible') ?? janelas[0];
  if (!janela) return void await self.clients.openWindow(pode ? `/lista/${encodeURIComponent(listaId)}?empresa=${encodeURIComponent(empresaId)}` : '/');
  await janela.focus().catch(() => {});
  // Sem recarregar: a página troca de tela sozinha, e não troca se a pessoa estiver no meio de algo. Ver App.tsx.
  if (pode) janela.postMessage({ tipo: 'abrir-lista', empresaId, listaId });
}

// Antes de getMessaging, que registra o dele: o primeiro registrado decide.
self.addEventListener('notificationclick', (evento) => {
  const dados = evento.notification.data as AvisoNaBarra | null;
  if (!dados?.listaId) return;
  evento.stopImmediatePropagation();
  evento.notification.close();
  evento.waitUntil(abrir(dados));
});

async function mostrar(aviso: DadosAviso) {
  const controle = await lerControle();
  if (!(await ehDaPessoaAtual(aviso.para)) || avisoRepetido(controle?.vistos ?? null, aviso)) return;
  const tag = `lista ${aviso.listaId}`;
  const [antes] = await self.registration.getNotifications({ tag });
  const { titulo, corpo, dados } = juntarAvisos((antes?.data as AvisoNaBarra | undefined) ?? null, aviso);
  // A mesma `tag` troca o aviso que já está lá, sem tocar de novo: vinte baixas seguidas não são vinte alarmes.
  await self.registration.showNotification(titulo, { body: corpo, tag, data: dados, icon: '/icones/icone-192.png', lang: 'pt-BR' });
  await gravarControle({ vistos: [...(controle?.vistos ?? []), chaveDoAviso(aviso)].slice(-50) });
  // A pessoa pode ter saído enquanto isto rodava, e quem fecha os avisos já ter passado.
  if (!(await ehDaPessoaAtual(aviso.para))) for (const n of await self.registration.getNotifications({ tag })) n.close();
}

if (avisosConfigurados) {
  // Um por vez: dois ao mesmo tempo não veriam um ao outro, e a conta sairia errada.
  let fila = Promise.resolve();
  try {
    // Só chega aqui com o app fora da tela. Com ele na tela, o Firebase entrega à página, e a lista já se atualiza sozinha.
    onBackgroundMessage(getMessaging(initializeApp(opcoesFirebase)), ({ data }) => {
      if (!data?.para || !data.listaId || !data.histId) return;
      fila = fila.then(() => mostrar(data as unknown as DadosAviso)).catch(console.error);
      return fila;
    });
  } catch (erro) { console.error(erro); } // sem avisos, mas o app continua abrindo sem internet
}
