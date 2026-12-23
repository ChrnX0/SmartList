// Avisos no celular. O Google, a inscrição do navegador e a pergunta da permissão são imitados: nada sai desta máquina.
// O service worker, o aviso na tela do aparelho, a entrega do push (pelo depurador do Chromium) e o banco são de verdade.
import { expect, test, type BrowserContext, type CDPSession, type Page } from '@playwright/test';
import { collection, getDocs } from 'firebase/firestore';
import { abrir, botao, elo, entrarComo, espaco, itemDe, ler, lista, membro, montar, pessoa, semInternet, semRegras, titulo, uidDe } from './apoio';
import { defeitos, usarLetra } from './medidas';

// O Chromium inteiro, e não a versão enxuta que o Playwright usa sem tela: ela nega os avisos sempre.
test.use({ channel: 'chromium' });

interface Google { pedidos: string[]; falhar: boolean }
/** Os endereços do Google que o Firebase usa. Qualquer outro é recusado. */
async function imitarGoogle(context: BrowserContext): Promise<Google> {
  const g: Google = { pedidos: [], falhar: false };
  await context.route(/^https:\/\/[^/]*(google|gstatic|firebase)[^/]*\//, (r) => r.abort());
  await context.route('https://firebaseinstallations.googleapis.com/**', (r) => {
    const { fid } = r.request().postDataJSON() as { fid: string };
    return r.fulfill({ json: { fid, refreshToken: 'imitado', authToken: { token: 'imitado', expiresIn: '604800s' } } });
  });
  await context.route('https://fcmregistrations.googleapis.com/**', async (r) => {
    const pedido = r.request();
    g.pedidos.push(pedido.method());
    if (g.falhar) return r.fulfill({ status: 500, json: { error: { code: 500, message: 'imitado', status: 'INTERNAL' } } });
    if (pedido.method() === 'DELETE') return r.fulfill({ json: {} });
    // O corpo traz a inscrição; o código do aparelho vai no cadastro do Firebase, e a resposta o repete.
    const fid = await fidDoPedido(pedido.postData() ?? '', context);
    return r.fulfill({ json: { name: `projects/demo-smartlist/registrations/${fid}` } });
  });
  return g;
}
const fidDoPedido = async (corpo: string, context: BrowserContext): Promise<string> => {
  const achado = /"fid":"([^"]+)"/.exec(corpo)?.[1];
  if (achado) return achado;
  return context.pages()[0]!.evaluate(() => new Promise<string>((sim, nao) => {
    const p = indexedDB.open('firebase-installations-database');
    p.onerror = () => nao(p.error);
    p.onsuccess = () => {
      const tudo = p.result.transaction('firebase-installations-store').objectStore('firebase-installations-store').getAll();
      tudo.onsuccess = () => { p.result.close(); sim((tudo.result[0] as { fid: string }).fid); };
    };
  }));
};

/** `resposta`: o que a pessoa responde quando o celular pergunta. O estado fica no localStorage, para sobreviver ao recarregar. */
async function preparar(context: BrowserContext, resposta: 'granted' | 'denied' = 'granted') {
  // O aviso só aparece de verdade com a permissão do navegador; quem decide o que o app enxerga é a imitação abaixo.
  await context.grantPermissions(['notifications'], { origin: 'http://localhost:4173' });
  await context.addInitScript((aoPerguntar) => {
    const guardar = (chave: string, valor: string) => localStorage.setItem(`teste:${chave}`, valor);
    const lerDe = (chave: string) => localStorage.getItem(`teste:${chave}`);
    Object.defineProperty(Notification, 'permission', { get: () => lerDe('permissao') ?? 'default' });
    Notification.requestPermission = async () => {
      guardar('perguntas', String(Number(lerDe('perguntas') ?? 0) + 1));
      if (Notification.permission === 'default') guardar('permissao', aoPerguntar);
      return Notification.permission;
    };
    const inscricao = {
      endpoint: 'https://imitado.invalid/1', getKey: () => new Uint8Array([1, 2, 3]).buffer,
      unsubscribe: async () => { guardar('inscrito', 'não'); return true; },
    };
    PushManager.prototype.getSubscription = async () => (lerDe('inscrito') === 'sim' ? inscricao as unknown as PushSubscription : null);
    PushManager.prototype.subscribe = async () => { guardar('inscrito', 'sim'); return inscricao as unknown as PushSubscription; };
  }, resposta);
  return imitarGoogle(context);
}
const doTeste = (page: Page, chave: string) => page.evaluate((c) => localStorage.getItem(`teste:${c}`), chave);
const aparelhos = (e: string, uid: string) => semRegras(async (b) => (await getDocs(collection(b, `${e}/membros/${uid}/aparelhos`))).docs.map((d) => d.id));

/** Entrega pushes ao service worker, como o navegador faria. */
async function correio(page: Page): Promise<{ entregar: (aviso: Record<string, string>) => Promise<void>; cdp: CDPSession }> {
  const cdp = await page.context().newCDPSession(page);
  const registro = new Promise<string>((sim) => cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
    const r = registrations.find((x) => x.scopeURL.startsWith('http://localhost:4173'));
    if (r) sim(r.registrationId);
  }));
  await cdp.send('ServiceWorker.enable');
  const registrationId = await registro;
  let n = 0;
  return { cdp, entregar: async (aviso) => {
    const dados = { titulo: 'Pedido da semana', corpo: 'Bia deu baixa de 2 em Morango', histId: `h${++n}`, ...aviso };
    await cdp.send('ServiceWorker.deliverPushMessage', { origin: 'http://localhost:4173', registrationId, data: JSON.stringify({ from: '0', fcmMessageId: crypto.randomUUID(), data: dados }) });
  } };
}
const oSw = async (context: BrowserContext) => context.serviceWorkers()[0] ?? context.waitForEvent('serviceworker');
// O que os testes usam de dentro do service worker; os tipos completos dele não convivem com os da página.
interface EventoDeToque extends Event { waitUntil: (p: Promise<unknown>) => void }
declare const NotificationEvent: new (tipo: string, dados: { notification: Notification }) => EventoDeToque;
declare const self: { registration: ServiceWorkerRegistration; clients: { openWindow: (url: string) => Promise<null> }; dispatchEvent: (e: Event) => boolean };
const naBarra = async (context: BrowserContext) => (await oSw(context)).evaluate(async () =>
  (await self.registration.getNotifications()).map((n) => `${n.title} | ${n.body}`).sort());
/** O toque no aviso. O navegador só deixa abrir janela com um toque de verdade, então `openWindow` é imitado e devolve o endereço. */
const tocarNoAviso = async (context: BrowserContext) => (await oSw(context)).evaluate(async () => {
  const [aviso] = await self.registration.getNotifications();
  const abertas: string[] = [];
  self.clients.openWindow = async (url) => { abertas.push(url); return null; };
  const evento = new NotificationEvent('notificationclick', { notification: aviso! });
  const esperas: Promise<unknown>[] = [];
  evento.waitUntil = (p) => void esperas.push(p);
  self.dispatchEvent(evento);
  await Promise.all(esperas);
  return abertas;
});
/** Tira o app da tela sem encerrar a sessão, para o push não ir para a página. */
const esconder = (page: Page) => page.goto('about:blank');
/** Dá tempo de um aviso aparecer, para provar que ele não apareceu: um segundo, para outra pessoa que está dentro, chega depois. */
const quieto = async (context: BrowserContext) => { await new Promise((r) => setTimeout(r, 1000)); return naBarra(context); };

async function comPedido(page: Page, organizador = false) {
  const uid = await abrir(page, pessoa('Ana'));
  const docs = { 'espacos/s1': espaco('Loja A'), 'listas/l1': lista([uid]), 'listas/l2': lista([uid], { nome: 'Compras' }), 'listas/l1/itens/i1': itemDe(uid, { produto: 'Morango' }, 6) };
  const e = await montar([membro(uid, 'Ana', organizador)], docs);
  await elo(page, 'Pedido da semana').click();
  await expect(page.getByRole('button', { name: /^Morango: falta/ })).toBeVisible();
  return { uid, e, empresaId: e.split('/')[1]! };
}
const recado = (page: Page) => page.getByRole('main').getByRole('status').filter({ hasText: /avis|notifica/i });
async function ligar(page: Page) {
  await botao(page, 'Receber avisos').click();
  await expect(recado(page)).toContainText('Avisos ligados');
  await page.waitForTimeout(600); // o app ignora um segundo toque logo em seguida no mesmo lugar
}

test('abrir o app não pergunta nem baixa o módulo; o toque pergunta e liga em todas as empresas', async ({ page, context }) => {
  const google = await preparar(context);
  const baixados: string[] = [];
  page.on('request', (r) => { if (/mensagens-/.test(r.url())) baixados.push(r.url()); });
  const { uid, e } = await comPedido(page);
  const outra = await montar([membro(uid, 'Ana')], {}, 'Outra Empresa');
  await expect(botao(page, 'Receber avisos')).toBeVisible();
  await page.goto('/');
  await expect(page.getByLabel('Empresa')).toBeVisible(); // as duas chegaram
  await page.goto('/lista/l1');
  await expect(recado(page)).toContainText('toque em Permitir');
  expect(await doTeste(page, 'perguntas')).toBeNull();
  expect(baixados).toEqual([]);
  expect(google.pedidos).toEqual([]);

  await ligar(page);
  expect(await doTeste(page, 'perguntas')).toBe('1');
  const [fid, ...mais] = await aparelhos(e, uid);
  expect(fid).toMatch(/^[\w-]{22}$/);
  expect(mais).toEqual([]);
  expect(await aparelhos(outra, uid)).toEqual([fid]);

  // Desligar só esta lista: o aparelho continua ligado, e a outra lista também.
  await botao(page, 'Parar avisos desta lista').click();
  await expect(recado(page)).toHaveText('Os avisos desta lista estão desligados.');
  await expect.poll(async () => (await ler(`${e}/membros/${uid}`))!.avisos).toEqual({ l1: false });
  await page.goto('/lista/l2');
  await expect(recado(page)).toContainText('Avisos ligados');

  // Entrou em mais uma empresa: na próxima abertura, o aparelho é ligado lá também, sem perguntar.
  const nova = await montar([membro(uid, 'Ana')], {}, 'Terceira');
  await page.goto('/');
  await expect.poll(() => aparelhos(nova, uid), { timeout: 15_000 }).toEqual([fid]);
  expect(await doTeste(page, 'perguntas')).toBe('1');
});

test('o aviso aparece, os da mesma lista se juntam, o repetido não conta, e o toque abre a lista na empresa certa', async ({ page, context }) => {
  await preparar(context);
  const { uid, empresaId } = await comPedido(page);
  await ligar(page);
  const outra = (await montar([membro(uid, 'Ana')], { 'espacos/s1': espaco('Loja B'), 'listas/l9': lista([uid], { nome: 'Pedido B' }) }, 'Outra Empresa')).split('/')[1]!;
  const { entregar } = await correio(page);

  await entregar({ para: uid, empresaId, listaId: 'l1' });
  expect(await quieto(context), 'com o app na tela, nada').toEqual([]);

  await esconder(page);
  await entregar({ para: uid, empresaId, listaId: 'l1', histId: 'a' });
  await expect.poll(() => naBarra(context)).toEqual(['Pedido da semana | Bia deu baixa de 2 em Morango']);
  await entregar({ para: uid, empresaId, listaId: 'l1', histId: 'a' });
  await Promise.all([entregar({ para: uid, empresaId, listaId: 'l1', histId: 'b' }), entregar({ para: uid, empresaId, listaId: 'l1', histId: 'c', corpo: 'Bia incluiu Uva' })]);
  await expect.poll(() => naBarra(context)).toEqual([expect.stringMatching(/^3 novidades em Pedido da semana \| /)]);
  expect(await tocarNoAviso(context)).toEqual([`/lista/l1?empresa=${empresaId}`]);
  expect(await naBarra(context)).toEqual([]);

  // Com o app fechado, o endereço traz a empresa: abre a certa e some do endereço.
  await entregar({ para: uid, empresaId: outra, listaId: 'l9', titulo: 'Pedido B' });
  await expect.poll(() => naBarra(context)).toHaveLength(1);
  const [endereco] = await tocarNoAviso(context);
  await page.goto(endereco!);
  await expect(titulo(page, 'Pedido B')).toBeVisible();
  await expect(page).toHaveURL('/lista/l9');
});

test('toque com o app aberto: troca de lista e de empresa sem recarregar, e espera se a pessoa está no meio de algo', async ({ page, context }) => {
  await preparar(context);
  const { uid, empresaId } = await comPedido(page);
  await ligar(page);
  const outra = (await montar([membro(uid, 'Ana')], { 'espacos/s1': espaco('Loja B'), 'listas/l9': lista([uid], { nome: 'Pedido B' }) }, 'Outra Empresa')).split('/')[1]!;
  await page.evaluate(() => { (window as unknown as { marca: boolean }).marca = true; });
  const avisar = async (daEmpresa: string, listaId: string) => (await oSw(context)).evaluate(async (data) => {
    await self.registration.showNotification('x', { tag: 'x', data });
  }, { para: uid, empresaId: daEmpresa, listaId, ids: ['h'] });

  await avisar(empresaId, 'l2');
  expect(await tocarNoAviso(context)).toEqual([]);
  await expect(titulo(page, 'Compras')).toBeVisible();

  await avisar(outra, 'l9');
  await tocarNoAviso(context);
  await expect(titulo(page, 'Pedido B')).toBeVisible();
  await expect(page).toHaveURL('/lista/l9');

  // No meio de um item: nada se perde; o pé da tela oferece abrir depois.
  await botao(page, 'Novo item').click();
  await page.getByLabel('Produto').fill('Coco');
  await avisar(empresaId, 'l1');
  await tocarNoAviso(context);
  await expect(page.getByText('O aviso que você tocou é de outra lista.')).toBeAttached();
  await expect(page.getByLabel('Produto')).toHaveValue('Coco');
  await botao(page, 'Fechar').first().click();
  await botao(page, 'Descartar').click();
  await botao(page, 'Abrir').click();
  await expect(titulo(page, 'Pedido da semana')).toBeVisible();
  await expect(page.getByText('O aviso que você tocou é de outra lista.')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { marca?: boolean }).marca)).toBe(true);
});

for (const modo of ['Sair', 'Sair sem internet', 'sessão que acabou sozinha'] as const) {
  test(`${modo}: o aparelho para de mostrar os avisos da conta, e a próxima pessoa só vê os dela`, async ({ page, context }) => {
    const google = await preparar(context);
    const { uid: ana, e, empresaId } = await comPedido(page);
    await ligar(page);
    const { entregar } = await correio(page);
    await (await oSw(context)).evaluate(() => self.registration.showNotification('Pedido da semana', { body: 'Aviso que ficou na barra', tag: 'lista l1' }));
    expect(await naBarra(context)).toHaveLength(1);

    if (modo === 'Sair sem internet') await semInternet(page, true);
    if (modo === 'sessão que acabou sozinha') await page.evaluate(() => window.bancada!.derrubarSessao());
    else {
      await botao(page, 'Voltar').click();
      await botao(page, 'Sair').click();
    }
    await expect(botao(page, /Entrar com/)).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => naBarra(context)).toEqual([]);
    expect(await doTeste(page, 'inscrito')).toBe('não');
    if (modo === 'Sair') {
      expect(await aparelhos(e, ana)).toEqual([]);
      expect(google.pedidos.at(-1)).toBe('DELETE');
    }

    // Ninguém dentro.
    await esconder(page);
    await entregar({ para: ana, empresaId, listaId: 'l1' });
    expect(await quieto(context)).toEqual([]);

    // Bia entra no mesmo celular.
    if (modo === 'Sair sem internet') await context.setOffline(false);
    await page.goto('/');
    const bia = pessoa('Bia');
    await entrarComo(page, bia);
    await expect(botao(page, 'Sair')).toBeVisible({ timeout: 15_000 });
    const uidBia = await uidDe(page);
    await montar([membro(uidBia, 'Bia')], { 'espacos/s1': espaco('Loja B'), 'listas/l1': lista([uidBia], { nome: 'Pedido de Bia' }) });
    await elo(page, 'Pedido de Bia').click();
    await expect(botao(page, 'Receber avisos')).toBeVisible(); // o que Ana ligou não vale para ela
    await ligar(page);
    await esconder(page);
    await entregar({ para: ana, empresaId, listaId: 'l1' });
    await entregar({ para: uidBia, empresaId, listaId: 'l1', titulo: 'De Bia' });
    await expect.poll(() => naBarra(context)).toEqual(['De Bia | Bia deu baixa de 2 em Morango']);
  });
}

test('negado, falha do Google e sem internet: cada um diz o que fazer, e o resto do app segue', async ({ page, context }) => {
  const google = await preparar(context);
  const { uid, e } = await comPedido(page);
  google.falhar = true;
  await botao(page, 'Receber avisos').click();
  await expect(recado(page)).toHaveText('Não foi possível ligar os avisos. Tente de novo.', { timeout: 20_000 });
  expect(await aparelhos(e, uid)).toEqual([]);
  google.falhar = false;
  await page.waitForTimeout(600); // ver "ligar"

  await semInternet(page, true);
  await expect(recado(page)).toContainText('Sem internet, não dá para ligar os avisos.');
  await expect(botao(page, 'Receber avisos')).toHaveAttribute('aria-disabled', 'true');
  await semInternet(page, false);
  await ligar(page);

  // Bloqueou nas configurações do celular: ao voltar ao app, ele percebe e desfaz o cadastro.
  await page.evaluate(() => { localStorage.setItem('teste:permissao', 'denied'); document.dispatchEvent(new Event('visibilitychange')); });
  await expect(recado(page)).toContainText('bloqueadas neste aparelho');
  await expect.poll(() => aparelhos(e, uid)).toEqual([]);
  await expect(page.getByRole('button', { name: /^Morango: falta/ })).toBeVisible();
});

test('quem nega vê como liberar, e o foco fica no botão', async ({ page, context }) => {
  await preparar(context, 'denied');
  const { uid, e } = await comPedido(page);
  await botao(page, 'Receber avisos').focus();
  await page.keyboard.press('Enter');
  await expect(recado(page)).toContainText('Informações do app');
  await expect(botao(page, 'Já liberei')).toBeFocused();
  expect(await aparelhos(e, uid)).toEqual([]);
});

for (const [largura, fonte] of [[360, 16], [320, 16], [320, 32]] as const) {
  test(`os recados cabem: ${largura}px, tamanho ${fonte}px`, async ({ page, context }) => {
    await page.setViewportSize({ width: largura, height: 740 });
    await (await context.newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: fonte } });
    await preparar(context);
    await comPedido(page);
    await usarLetra(page, 'larga');
    await expect(botao(page, 'Receber avisos')).toBeVisible();
    expect(await defeitos(page)).toEqual([]);
    await ligar(page);
    expect(await defeitos(page)).toEqual([]);
    await page.evaluate(() => { localStorage.setItem('teste:permissao', 'denied'); document.dispatchEvent(new Event('visibilitychange')); });
    await expect(botao(page, 'Já liberei')).toBeVisible();
    expect(await defeitos(page)).toEqual([]);
  });
}
