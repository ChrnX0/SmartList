// Criar a empresa, convidar, aceitar e remover. O emulador daqui não roda as Cloud Functions: o convite aceito
// continua no banco, como acontece de verdade nos instantes antes de o servidor liberar as listas.
import { expect, test, type Browser, type Page, type Route } from '@playwright/test';
import { collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { entrarComo, irParaConta, semRegras, uidDe, type Pessoa } from './apoio';
import { defeitos, usarLetra } from './medidas';

/** Conta nova a cada teste: a mesma pessoa em dois testes levaria a empresa de um para o outro. */
function pessoa(nome: string): Pessoa {
  const sub = `${nome.toLowerCase()}${crypto.randomUUID().slice(0, 8)}`;
  return { sub, nome, email: `${sub}@teste.com` };
}

const botao = (page: Page, nome: string | RegExp) => page.getByRole('button', { name: nome, exact: true });
/** O app ignora um segundo toque por meio segundo depois que algo aparece debaixo do dedo. */
const respirar = (page: Page) => page.waitForTimeout(550);
const campoNome = (page: Page) => page.getByRole('textbox', { name: 'Nome da empresa' });
const campoEmail = (page: Page) => page.getByRole('textbox', { name: 'E-mail Google da pessoa' });
const pessoas = (page: Page) => page.getByRole('list', { name: 'Pessoas' });
const convidados = (page: Page) => page.getByRole('list', { name: 'Convidados que ainda não entraram' });
const linha = (page: Page, nome: string) => pessoas(page).getByRole('listitem').filter({ hasText: nome });
const convitesNaTela = (page: Page) => page.getByText(/^Quem convidou informou:/);

async function semInternet(page: Page, sem: boolean) {
  await page.context().setOffline(sem);
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(!sem);
}

async function abrir(page: Page, quem: Pessoa) {
  await page.goto('/equipe');
  await entrarComo(page, quem);
}

/** Do início, sem nenhuma lista, até "Equipe e conta". */
const abrirEquipe = (page: Page) => page.locator('#mesa .ao-indice[href="/equipe"]').click({ timeout: 20_000 });

/** Outro celular, já com esta pessoa dentro. */
async function outroAparelho(browser: Browser, quem: Pessoa): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await abrir(page, quem);
  return page;
}

/** Cria a empresa pela tela e devolve o endereço dela no banco. */
async function criarEmpresa(page: Page, nome: string): Promise<string> {
  await campoNome(page).fill(nome);
  await botao(page, 'Criar empresa').click();
  await expect(page.locator('#lateral, #mesa .ao-indice').first()).toBeVisible();
  const uid = await uidDe(page);
  return semRegras(async (b) => (await getDocs(query(collection(b, 'empresas'), where('criadoPor', '==', uid)))).docs[0]!.ref.path);
}

/** Espera cada gravação ter resposta do servidor. Antes disso, "não apareceu recusa" não prova nada. */
const tudoEnviado = (page: Page) => expect.poll(() => page.evaluate(() => Object.entries(localStorage)
  .filter(([chave, op]) => chave.startsWith('smartlist:pendente:') && !JSON.parse(op).recusada).length), { timeout: 20_000 }).toBe(0);

const lerNoServidor = (caminho: string) => semRegras(async (b) => (await getDoc(doc(b, caminho))).data());
const convidarDireto = (e: string, email: string, mais: object = {}) => semRegras((b) => setDoc(doc(b, `${e}/convites/${email}`), {
  email, organizador: false, papeisEspaco: {}, papeisLista: {}, criadoPor: 'olga', nomeEmpresa: 'Sorvetes Teste', convidadoPorNome: 'Olga', ...mais,
}));

interface Cadastro { uid: string; nome: string; email: string; organizador?: boolean }
/** Empresa pronta, montada direto no banco. */
async function montarEmpresa(nome: string, membros: Cadastro[]): Promise<string> {
  const e = `empresas/m${crypto.randomUUID().slice(0, 12)}`;
  await semRegras(async (b) => {
    const lote = writeBatch(b);
    lote.set(doc(b, e), { nome, criadoPor: membros[0]!.uid, criadoEm: serverTimestamp() });
    for (const m of membros) lote.set(doc(b, `${e}/membros/${m.uid}`), { fotoUrl: '', organizador: false, avisos: {}, ...m });
    await lote.commit();
  });
  return e;
}
const olga = { uid: 'olga', nome: 'Olga', email: 'olga@teste.com', organizador: true };

/** Anota se um texto chega a aparecer, mesmo por um instante, desde a abertura da página. */
const vigiarTexto = (page: Page, texto: string) => page.addInitScript((t) => {
  new MutationObserver(() => {
    if (document.body?.textContent?.includes(t)) sessionStorage.setItem('piscou', 'sim');
  }).observe(document, { childList: true, subtree: true, characterData: true });
}, texto);
const piscou = (page: Page) => page.evaluate(() => sessionStorage.getItem('piscou'));

// ---------- O caminho principal ----------

test('Ana cria a empresa e convida; Bia vê quem convidou, aceita e aparece em Pessoas', async ({ page, browser }) => {
  const [ana, bia] = [pessoa('Ana'), pessoa('Bia')];
  await abrir(page, ana);
  const e = await criarEmpresa(page, 'Sorvetes Teste');
  await expect(linha(page, 'Ana')).toContainText('Organizador');

  await campoEmail(page).fill(`  ${bia.email.replace('bia', 'Bia').replace('teste', 'Teste')} `);
  await botao(page, 'Convidar').click();
  await expect(convidados(page)).toContainText(bia.email);
  await expect(botao(page, 'Compartilhar link')).toBeVisible();
  await expect(campoEmail(page)).toHaveValue('');
  await expect.poll(() => lerNoServidor(`${e}/convites/${bia.email}`)).toEqual({
    email: bia.email, organizador: false, papeisEspaco: {}, papeisLista: {}, criadoPor: await uidDe(page),
    nomeEmpresa: 'Sorvetes Teste', convidadoPorNome: 'Ana',
  });

  const daBia = await outroAparelho(browser, bia);
  await expect(daBia.getByText('Quem convidou informou: Ana, de Sorvetes Teste')).toBeVisible();
  await expect(daBia.getByText(`Você entrou com ${bia.email}`)).toBeVisible();
  await botao(daBia, 'Aceitar convite').click();
  await expect(linha(daBia, 'Bia')).toBeVisible();
  await expect(linha(daBia, 'Ana')).toBeVisible();
  // Só o servidor libera as listas, e ele ainda não rodou: o texto não pode prometer.
  await expect(daBia.getByRole('status').filter({ hasText: 'Você entrou em Sorvetes Teste.' })).toContainText('depois que o acesso for liberado');
  await expect(linha(page, 'Bia')).toBeVisible();
  await expect(convidados(page)).toBeHidden(); // já entrou: não é mais só convidada

  // O convite ainda existe no banco, mas quem já é da empresa não o vê de novo.
  expect(await lerNoServidor(`${e}/convites/${bia.email}`)).toBeDefined();
  await expect(convitesNaTela(daBia)).toBeHidden();
  await daBia.reload();
  await expect(linha(daBia, 'Bia')).toBeVisible();
  await expect(convitesNaTela(daBia)).toBeHidden();
  await daBia.context().close();
});

test('Caio, sem convite, vê só "Criar empresa" e a orientação de pedir convite', async ({ page }) => {
  const caio = pessoa('Caio');
  await abrir(page, caio);
  await expect(botao(page, 'Criar empresa')).toBeVisible();
  await expect(page.getByText(`peça um convite para ${caio.email}.`)).toBeVisible(); // é este o e-mail que ele precisa passar
  await expect(convitesNaTela(page)).toBeHidden();
  await expect(page.getByRole('list')).toBeHidden();
  await botao(page, 'Criar empresa').click();
  await expect(page.getByRole('alert').filter({ hasText: 'Digite o nome da empresa.' })).toBeVisible();
  await expect(campoNome(page)).toBeFocused();
});

test('Ana não pode remover a si mesma; remove Bia, que tinha outro convite, e Bia não volta', async ({ page, browser }) => {
  const [ana, bia] = [pessoa('Ana'), pessoa('Bia')];
  await abrir(page, ana);
  const e = await criarEmpresa(page, 'Sorvetes Teste');
  await convidarDireto(e, bia.email);
  const daBia = await outroAparelho(browser, bia);
  await botao(daBia, 'Aceitar convite').click();
  await expect(linha(page, 'Bia')).toBeVisible();
  const uidBia = await uidDe(daBia);
  await convidarDireto(e, bia.email, { organizador: true, papeisLista: { l1: 'editor' } });

  await expect(linha(page, 'Ana').getByRole('button')).toHaveText(['Mudar meu nome']);
  await expect(daBia.getByRole('list', { name: 'Pessoas' }).getByRole('button')).toHaveText(['Mudar meu nome']); // quem não organiza não vê ações

  await botao(page, 'Alterar Bia').click();
  const folha = page.getByRole('dialog', { name: 'Bia' });
  await botao(page, 'Remover da empresa').click();
  await expect(folha).toContainText('Remover Bia?');
  await expect(botao(page, 'Cancelar')).toBeFocused();
  await botao(page, 'Cancelar').click();
  await expect(botao(page, 'Remover da empresa')).toBeFocused();
  expect(await lerNoServidor(`${e}/membros/${uidBia}`)).toBeDefined(); // cancelar não remove
  await respirar(page);
  await botao(page, 'Remover da empresa').click();
  await respirar(page);
  await botao(page, 'Remover').click();
  await expect(folha).toBeHidden();
  await expect(linha(page, 'Bia')).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Pessoas' })).toBeFocused(); // o botão tocado sumiu com a linha

  // Com o app aberto, Bia fica sabendo e volta para o começo, sem convite para aceitar.
  await expect(daBia.getByText('Você não faz mais parte de Sorvetes Teste.')).toBeVisible();
  await expect(botao(daBia, 'Criar empresa')).toBeVisible();
  await daBia.reload();
  await expect(botao(daBia, 'Criar empresa')).toBeVisible();
  await expect(convitesNaTela(daBia)).toBeHidden();
  expect(await lerNoServidor(`${e}/membros/${uidBia}`)).toBeUndefined();
  expect(await lerNoServidor(`${e}/convites/${bia.email}`)).toBeUndefined();
  await daBia.context().close();
});

// ---------- Convidar ----------

test('e-mail inválido e de quem já é membro são recusados com um texto claro', async ({ page }) => {
  const ana = pessoa('Ana');
  await abrir(page, ana);
  const e = await criarEmpresa(page, 'Sorvetes Teste');
  const erro = page.getByRole('alert');
  for (const errado of ['', 'bia', 'bia@teste', 'a/b@teste.com', 'bia@teste.com/x', 'duas pessoas@teste.com']) {
    await campoEmail(page).fill(errado);
    await botao(page, 'Convidar').click();
    await expect(erro.filter({ hasText: 'Digite um e-mail completo' })).toBeVisible();
    await expect(campoEmail(page)).toBeFocused();
    await expect(campoEmail(page)).toHaveAttribute('aria-invalid', 'true');
  }
  await campoEmail(page).fill(ana.email.toUpperCase());
  await expect(erro.filter({ hasText: 'Digite um e-mail' })).toBeHidden();
  await botao(page, 'Convidar').click();
  await expect(erro.filter({ hasText: 'já faz parte da empresa' })).toBeVisible();
  expect(await semRegras(async (b) => (await getDocs(collection(b, `${e}/convites`))).size)).toBe(0);
});

test('convidar de novo não apaga os papéis do convite; dá para torná-lo de organizador', async ({ page }) => {
  await abrir(page, pessoa('Ana'));
  const e = await criarEmpresa(page, 'Sorvetes Teste');
  const zeca = pessoa('Zeca').email;
  await convidarDireto(e, zeca, { papeisLista: { l1: 'editor' }, papeisEspaco: { s1: 'baixa' } });
  await expect(convidados(page)).toContainText(zeca);

  await campoEmail(page).fill(zeca);
  await botao(page, 'Convidar').click();
  await expect(page.getByText(`${zeca} já tinha convite`)).toBeVisible();
  expect(await lerNoServidor(`${e}/convites/${zeca}`)).toMatchObject({ organizador: false, papeisLista: { l1: 'editor' }, papeisEspaco: { s1: 'baixa' } });

  await campoEmail(page).fill(zeca);
  await page.getByRole('checkbox', { name: /Organizador/ }).check();
  await botao(page, 'Convidar').click();
  await respirar(page);
  await botao(page, 'Convidar como organizador').click();
  await expect.poll(() => lerNoServidor(`${e}/convites/${zeca}`)).toMatchObject({ organizador: true, papeisLista: { l1: 'editor' }, papeisEspaco: { s1: 'baixa' } });
  await expect(convidados(page)).toContainText('Organizador');
});

test('sem internet, Ana convida quem outro organizador acabou de convidar: os papéis dele ficam', async ({ page }) => {
  await abrir(page, pessoa('Ana'));
  const e = await criarEmpresa(page, 'Sorvetes Teste');
  const zeca = pessoa('Zeca').email;
  await semInternet(page, true);
  await convidarDireto(e, zeca, { papeisLista: { l1: 'editor' }, papeisEspaco: { s1: 'baixa' } }); // o aparelho da Ana não sabe
  await campoEmail(page).fill(zeca);
  await botao(page, 'Convidar').click();
  await expect(convidados(page)).toContainText(zeca);
  await semInternet(page, false);
  await tudoEnviado(page);
  expect(await lerNoServidor(`${e}/convites/${zeca}`)).toMatchObject({ convidadoPorNome: 'Ana', papeisLista: { l1: 'editor' }, papeisEspaco: { s1: 'baixa' } });
  await expect(page.getByText(/aceita/)).toBeHidden();
});

test('sem internet, Ana convida como comum quem outro organizador convidou como organizador: a dela é recusada com aviso', async ({ page }) => {
  await abrir(page, pessoa('Ana'));
  const e = await criarEmpresa(page, 'Sorvetes Teste');
  const zeca = pessoa('Zeca').email;
  await semInternet(page, true);
  await convidarDireto(e, zeca, { organizador: true, papeisLista: { l1: 'editor' } });
  await campoEmail(page).fill(zeca);
  await botao(page, 'Convidar').click();
  await expect(convidados(page)).toContainText(zeca);
  await expect(botao(page, 'Compartilhar link')).toBeVisible();
  await semInternet(page, false);
  await expect(page.getByText(`1 alteração não foi aceita: Convite para ${zeca}`)).toBeVisible({ timeout: 20_000 });
  expect(await lerNoServidor(`${e}/convites/${zeca}`)).toMatchObject({ organizador: true, convidadoPorNome: 'Olga', papeisLista: { l1: 'editor' } });
  // Ao lado da recusa, nada pode dizer que o convite da Ana deu certo; nem depois de dispensar o aviso.
  await expect(botao(page, 'Compartilhar link')).toBeHidden();
  await botao(page, 'Entendi').click();
  await expect(botao(page, 'Compartilhar link')).toBeHidden();
  // Agora o aparelho conhece o convite da Olga: convidar de novo sem marcar não o rebaixa.
  await expect(convidados(page)).toContainText('Organizador');
  await campoEmail(page).fill(zeca);
  await botao(page, 'Convidar').click();
  await expect(page.getByText(`${zeca} já tinha convite`)).toBeVisible();
  await tudoEnviado(page);
  expect(await lerNoServidor(`${e}/convites/${zeca}`)).toMatchObject({ organizador: true });
});

test('convite e remoção feitos sem internet chegam quando ela volta', async ({ page }) => {
  await abrir(page, pessoa('Ana'));
  const e = await criarEmpresa(page, 'Sorvetes Teste');
  await semRegras((b) => setDoc(doc(b, `${e}/membros/bia`), { uid: 'bia', nome: 'Bia', email: 'bia@teste.com', fotoUrl: '', organizador: false, avisos: {} }));
  await expect(linha(page, 'Bia')).toBeVisible();
  const zeca = pessoa('Zeca').email;
  await semInternet(page, true);
  await campoEmail(page).fill(zeca);
  await botao(page, 'Convidar').click();
  await expect(page.getByText(/vale quando a internet voltar/)).toBeVisible();
  await expect(convidados(page)).toContainText(zeca);
  await botao(page, 'Alterar Bia').click();
  await respirar(page);
  await botao(page, 'Remover da empresa').click();
  await respirar(page);
  await botao(page, 'Remover').click();
  await expect(linha(page, 'Bia')).toBeHidden();
  await expect(page.getByText('Sem conexão · 2 alterações pendentes', { exact: true })).toBeVisible();

  await semInternet(page, false);
  await tudoEnviado(page);
  await expect(page.getByText(/pendentes?$|^Enviando/)).toBeHidden();
  expect(await lerNoServidor(`${e}/convites/${zeca}`)).toMatchObject({ papeisLista: {}, papeisEspaco: {} });
  expect(await lerNoServidor(`${e}/membros/bia`)).toBeUndefined();
  await expect(page.getByText(/aceita/)).toBeHidden();
});

test('compartilhar o link: usa o do aparelho, aceita o cancelamento e, sem ele, copia', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:4173' });
  await page.addInitScript(() => {
    Object.assign(window, { enviados: [] as ShareData[], modo: 'ok' });
    navigator.share = async (dados) => {
      const w = window as unknown as { enviados: ShareData[]; modo: string };
      if (w.modo === 'cancela') throw new DOMException('cancelou', 'AbortError');
      if (w.modo === 'falha') throw new DOMException('não deu', 'NotAllowedError');
      w.enviados.push(dados!);
    };
  });
  const modo = (m: string) => page.evaluate((v) => { (window as unknown as { modo: string }).modo = v; }, m);
  await abrir(page, pessoa('Ana'));
  await criarEmpresa(page, 'Sorvetes Teste');
  const zeca = pessoa('Zeca').email;
  await campoEmail(page).fill(zeca);
  await botao(page, 'Convidar').click();
  const compartilhar = botao(page, 'Compartilhar link');
  const aviso = page.getByRole('status').filter({ hasText: /Link copiado|Copie o link/ });
  await compartilhar.click();
  const enviados = await page.evaluate(() => (window as unknown as { enviados: ShareData[] }).enviados);
  expect(enviados).toHaveLength(1);
  expect(enviados[0]).toMatchObject({ url: 'http://localhost:4173' });
  expect(enviados[0]!.text).toContain(zeca);

  await modo('cancela');
  await compartilhar.click();
  await expect(aviso).toBeHidden();

  await modo('falha');
  await compartilhar.click();
  await expect(aviso).toContainText('Link copiado');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('http://localhost:4173');

  // Nem compartilhar nem copiar: mostra o endereço para a pessoa copiar.
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('negado')); });
  await compartilhar.click();
  await expect(aviso).toContainText('http://localhost:4173');
});

test('Ana torna Bia organizadora com o app dela aberto, e as ações aparecem e somem', async ({ page, browser }) => {
  const [ana, bia] = [pessoa('Ana'), pessoa('Bia')];
  await abrir(page, ana);
  const e = await criarEmpresa(page, 'Sorvetes Teste');
  await convidarDireto(e, bia.email);
  const daBia = await outroAparelho(browser, bia);
  await botao(daBia, 'Aceitar convite').click();
  await expect(linha(daBia, 'Ana')).toBeVisible();
  await expect(campoEmail(daBia)).toBeHidden();

  await botao(page, 'Alterar Bia').click();
  await botao(page, 'Tornar organizador').click();
  await expect(linha(page, 'Bia')).toContainText('Organizador');
  await expect(botao(page, 'Alterar Bia')).toBeFocused();
  await expect(botao(daBia, 'Alterar Ana')).toBeVisible();
  await expect(campoEmail(daBia)).toBeVisible();
  await expect(linha(daBia, 'Bia').getByRole('button')).toHaveText(['Mudar meu nome']);

  await botao(page, 'Alterar Bia').click();
  await botao(page, 'Deixar de ser organizador').click();
  await expect(linha(page, 'Bia')).not.toContainText('Organizador');
  await expect(botao(daBia, 'Alterar Ana')).toBeHidden();
  await expect(campoEmail(daBia)).toBeHidden();
  await daBia.context().close();
});

// ---------- Cancelar convite ----------

const cancelar = (page: Page, email: string) => botao(page, `Cancelar convite de ${email}`);
const folhaCancelar = (page: Page) => page.getByRole('dialog', { name: 'Cancelar convite' });
const jaEntrou = (page: Page, email: string) => page.getByRole('alert').filter({ hasText: `${email} já entrou em Sorvetes Teste.` });
const pendencias = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter((c) => c.startsWith('smartlist:pendente:')).length);
/** Espera a gravação chegar à fila do Firestore, no disco: só então fechar a aba não a perde. */
const naFila = (page: Page) => expect.poll(() => page.evaluate(async () => {
  const nome = (await indexedDB.databases()).find((b) => b.name?.startsWith('firestore/'))!.name!;
  const banco = await new Promise<IDBDatabase>((sim, nao) => {
    const pedido = indexedDB.open(nome);
    pedido.onsuccess = () => sim(pedido.result);
    pedido.onerror = () => nao(pedido.error);
  });
  const quantas = await new Promise<number>((sim) => {
    const pedido = banco.transaction('mutations').objectStore('mutations').count();
    pedido.onsuccess = () => sim(pedido.result);
  });
  banco.close();
  return quantas;
})).toBeGreaterThan(0);

/** Ana organiza a empresa e Bia tem um convite que ainda não aceitou. */
async function anaConvidouBia(page: Page, mais: object = {}) {
  const [ana, bia] = [pessoa('Ana'), pessoa('Bia')];
  await abrir(page, ana);
  const e = await criarEmpresa(page, 'Sorvetes Teste');
  await convidarDireto(e, bia.email, mais);
  await expect(convidados(page)).toContainText(bia.email);
  return { ana, bia, e };
}
/** Bia aceita sem passar pela tela. A conta Google pode trazer o e-mail com maiúsculas. */
const entrarDireto = (e: string, bia: Pessoa) => semRegras((b) => setDoc(doc(b, `${e}/membros/${bia.sub}`), {
  uid: bia.sub, nome: 'Bia', email: bia.email.toUpperCase(), fotoUrl: '', organizador: false, avisos: {},
}));

test('cancelar convite: a confirmação mostra e-mail e papel, desistir não grava, e só o servidor confirma', async ({ page }) => {
  const { bia, e } = await anaConvidouBia(page, { organizador: true });
  await cancelar(page, bia.email).click();
  await expect(folhaCancelar(page)).toContainText(bia.email);
  await expect(folhaCancelar(page)).toContainText(/organizador/);
  await expect(botao(page, 'Manter convite')).toBeFocused();
  await botao(page, 'Manter convite').click();
  await expect(folhaCancelar(page)).toBeHidden();
  await expect(cancelar(page, bia.email)).toBeFocused();
  expect(await pendencias(page)).toBe(0);
  expect(await lerNoServidor(`${e}/convites/${bia.email}`)).toBeDefined();

  await cancelar(page, bia.email).click();
  await botao(page, 'Cancelar convite').click();
  await expect(page.getByText(`O convite de ${bia.email} para Sorvetes Teste foi cancelado.`)).toBeVisible();
  await expect(convidados(page)).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Pessoas' })).toBeFocused(); // o botão tocado sumiu com a linha
  expect(await lerNoServidor(`${e}/convites/${bia.email}`)).toBeUndefined();

  // Olga convida Bia outra vez: o recado não pode continuar dizendo que não há convite.
  await convidarDireto(e, bia.email);
  await expect(convidados(page)).toContainText(bia.email);
  await expect(page.getByText(/foi cancelado/)).toBeHidden();
  await expect(page.getByText(`Há um convite valendo para ${bia.email}`)).toBeVisible();
  await botao(page, 'Entendi').click();
  await expect(page.getByText(/Há um convite valendo/)).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Pessoas' })).toBeFocused();
});

test('cancelar sem internet: não diz que cancelou até o servidor confirmar', async ({ page }) => {
  const { bia, e } = await anaConvidouBia(page);
  await semInternet(page, true);
  await cancelar(page, bia.email).click();
  await expect(folhaCancelar(page)).toContainText(/comum/);
  await botao(page, 'Cancelar convite').click();
  await expect(page.getByText(`O convite de ${bia.email} só deixa de valer quando a internet voltar.`)).toBeVisible();
  await expect(page.getByText('Sem conexão · 1 alteração pendente', { exact: true })).toBeVisible();
  await expect(page.getByText(/foi cancelado/)).toBeHidden();
  expect(await lerNoServidor(`${e}/convites/${bia.email}`)).toBeDefined();

  await semInternet(page, false);
  await expect(page.getByText(`O convite de ${bia.email} para Sorvetes Teste foi cancelado.`)).toBeVisible({ timeout: 20_000 });
  expect(await lerNoServidor(`${e}/convites/${bia.email}`)).toBeUndefined();
  await expect(page.getByText(/aceita/)).toBeHidden();
});

test('Bia aceita antes de o cancelamento chegar: Ana fica sabendo que ela entrou e a remove por ali', async ({ page, browser }) => {
  const { bia, e } = await anaConvidouBia(page);
  const daBia = await outroAparelho(browser, bia);
  await expect(convitesNaTela(daBia)).toBeVisible();
  await semInternet(page, true);
  await cancelar(page, bia.email).click();
  await botao(page, 'Cancelar convite').click();
  await botao(daBia, 'Aceitar convite').click();
  await expect(linha(daBia, 'Bia')).toBeVisible();

  await semInternet(page, false);
  await expect(jaEntrou(page, bia.email)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/foi cancelado/)).toBeHidden();
  expect(await lerNoServidor(`${e}/convites/${bia.email}`)).toBeUndefined(); // apagar deu certo, e mesmo assim ela está dentro

  await botao(page, 'Remover Bia').click();
  await expect(page.getByRole('dialog', { name: 'Bia' })).toContainText('Remover Bia?');
  await expect(botao(page, 'Cancelar')).toBeFocused();
  await respirar(page);
  await botao(page, 'Remover').click();
  await expect(jaEntrou(page, bia.email)).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Pessoas' })).toBeFocused();
  await expect(daBia.getByText('Você não faz mais parte de Sorvetes Teste.')).toBeVisible({ timeout: 20_000 });
  await daBia.context().close();
});

test('Bia aceita com o app da Ana fechado: ao reabrir, Ana fica sabendo, em todas as abas', async ({ page, context }) => {
  const { bia, e } = await anaConvidouBia(page);
  await semInternet(page, true);
  await cancelar(page, bia.email).click();
  await botao(page, 'Cancelar convite').click();
  await naFila(page);
  await page.close();
  await entrarDireto(e, bia);

  await context.setOffline(false);
  const [uma, outra] = [await context.newPage(), await context.newPage()];
  for (const aba of [uma, outra]) await vigiarTexto(aba, 'foi cancelado');
  for (const aba of [uma, outra]) await aba.goto('/equipe');
  for (const aba of [uma, outra]) await expect(jaEntrou(aba, bia.email)).toBeVisible({ timeout: 20_000 });
  expect(await lerNoServidor(`${e}/convites/${bia.email}`)).toBeUndefined();
  await uma.reload(); // o aviso só some com toque
  await expect(jaEntrou(uma, bia.email)).toBeVisible();
  for (const aba of [uma, outra]) expect(await piscou(aba)).toBeNull();
  await botao(uma, 'Entendi').click();
  for (const aba of [uma, outra]) await expect(jaEntrou(aba, bia.email)).toBeHidden();
});

test('a aba que cancelou fecha antes de a internet voltar: a outra aba dá o resultado', async ({ page, context }) => {
  const { bia, e } = await anaConvidouBia(page);
  const outra = await context.newPage();
  await outra.goto('/equipe');
  await expect(convidados(outra)).toContainText(bia.email);
  await semInternet(page, true);
  await cancelar(page, bia.email).click();
  await botao(page, 'Cancelar convite').click();
  await expect(outra.getByText(/só deixa de valer quando a internet voltar/)).toBeVisible();
  await naFila(page);
  await page.close();
  await entrarDireto(e, bia);
  await context.setOffline(false);
  await expect(jaEntrou(outra, bia.email)).toBeVisible({ timeout: 30_000 });
  await expect(outra.getByText(/foi cancelado/)).toBeHidden();
});

test('convidar e cancelar sem internet, fechar e reabrir: nenhuma das duas vira alarme falso', async ({ page, context }) => {
  await abrir(page, pessoa('Ana'));
  const e = await criarEmpresa(page, 'Sorvetes Teste');
  const bia = pessoa('Bia').email;
  await semInternet(page, true);
  await campoEmail(page).fill(bia);
  await botao(page, 'Convidar').click();
  await expect(botao(page, 'Compartilhar link')).toBeVisible();
  await cancelar(page, bia).click();
  await botao(page, 'Cancelar convite').click();
  await expect(botao(page, 'Compartilhar link')).toBeHidden(); // não há mais convite para mandar o link
  await naFila(page);
  await page.close();
  await context.setOffline(false);
  const aba = await context.newPage();
  await aba.goto('/equipe');
  await expect(aba.getByText(`O convite de ${bia} para Sorvetes Teste foi cancelado.`)).toBeVisible({ timeout: 20_000 });
  await tudoEnviado(aba);
  await expect(aba.getByText(/aceita/)).toBeHidden();
  expect(await lerNoServidor(`${e}/convites/${bia}`)).toBeUndefined();
});

/** Ana cancela o convite sem internet, e ele fica esperando para ser enviado. */
async function cancelarSemInternet(page: Page, email: string) {
  await semInternet(page, true);
  await cancelar(page, email).click();
  await botao(page, 'Cancelar convite').click();
  await expect(page.getByText(/só deixa de valer quando a internet voltar/)).toBeVisible();
  await respirar(page);
}
/** A sessão da Ana cai e Caio usa o aparelho: a cópia do Firestore é apagada com tudo o que não foi enviado. */
async function perderFila(page: Page, ana: Pessoa) {
  await page.evaluate(() => window.bancada!.derrubarSessao());
  await expect(botao(page, 'Entrar com Google')).toBeVisible();
  await semInternet(page, false);
  await entrarComo(page, pessoa('Caio'));
  await expect(botao(page, 'Criar empresa')).toBeVisible({ timeout: 20_000 });
  await botao(page, 'Sair').click();
  await expect(botao(page, 'Entrar com Google')).toBeVisible({ timeout: 20_000 });
  await entrarComo(page, ana);
  await irParaConta(page); // quem entra começa no início
  await expect(page.getByRole('heading', { name: 'Sorvetes Teste' })).toBeVisible({ timeout: 20_000 });
}
const perguntaSair = (page: Page) => page.getByRole('dialog').filter({ has: botao(page, 'Continuar aqui') });

test('sair com o aviso "já entrou" na tela: pergunta antes, e quem confirma sai', async ({ page }) => {
  const { bia, e } = await anaConvidouBia(page);
  await cancelarSemInternet(page, bia.email);
  await entrarDireto(e, bia);
  await semInternet(page, false);
  await expect(jaEntrou(page, bia.email)).toBeVisible({ timeout: 20_000 });
  await botao(page, 'Sair').click();
  await expect(perguntaSair(page)).toContainText(`${bia.email} já entrou em Sorvetes Teste.`);
  await botao(page, 'Continuar aqui').click();
  await expect(jaEntrou(page, bia.email)).toBeVisible();
  await respirar(page);
  await botao(page, 'Sair').click();
  await respirar(page);
  await perguntaSair(page).getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(botao(page, 'Entrar com Google')).toBeVisible({ timeout: 20_000 });
});

test('a internet volta com a pergunta de sair aberta: não diz que já pode sair antes de saber se Bia entrou', async ({ page }) => {
  await page.addInitScript(() => {
    new MutationObserver(() => {
      const texto = document.querySelector('dialog[open]')?.textContent ?? '';
      if (texto.includes('já pode sair') && !texto.includes('já entrou')) sessionStorage.setItem('piscou', texto);
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
  const { bia, e } = await anaConvidouBia(page);
  await cancelarSemInternet(page, bia.email);
  await entrarDireto(e, bia);
  await botao(page, 'Sair').click();
  await expect(perguntaSair(page)).toContainText('1 alteração ainda não foi enviada.');
  await semInternet(page, false);
  await expect(perguntaSair(page)).toContainText('já pode sair', { timeout: 20_000 });
  await expect(perguntaSair(page)).toContainText(`${bia.email} já entrou em Sorvetes Teste.`);
  expect(await piscou(page)).toBeNull();
});

test('cancelar e convidar de novo sem internet, e a fila se perde: as duas são avisadas', async ({ page }) => {
  const { ana, bia, e } = await anaConvidouBia(page, { papeisLista: { l1: 'editor' } });
  await cancelarSemInternet(page, bia.email);
  await campoEmail(page).fill(bia.email);
  await botao(page, 'Convidar').click();
  await expect(convidados(page)).toContainText(bia.email);
  await perderFila(page, ana);
  const aviso = page.getByRole('alert').filter({ hasText: '2 alterações podem não ter sido aceitas' });
  await expect(aviso).toContainText(`Cancelar o convite de ${bia.email}; Convite para ${bia.email}`, { timeout: 20_000 });
  expect(await lerNoServidor(`${e}/convites/${bia.email}`)).toMatchObject({ papeisLista: { l1: 'editor' } });
});

test('cancelar e convidar de novo sem internet, fechar e reabrir: vale o convite novo, sem alarme falso', async ({ page, context }) => {
  const { bia, e } = await anaConvidouBia(page, { papeisLista: { l1: 'editor' } });
  await cancelarSemInternet(page, bia.email);
  await campoEmail(page).fill(bia.email);
  await botao(page, 'Convidar').click();
  await expect(convidados(page)).toContainText(bia.email);
  await naFila(page);
  await page.close();
  await context.setOffline(false);
  const aba = await context.newPage();
  await aba.goto('/equipe');
  await expect.poll(async () => (await lerNoServidor(`${e}/convites/${bia.email}`))?.papeisLista, { timeout: 20_000 }).toEqual({});
  await tudoEnviado(aba);
  await expect(aba.getByText(/aceita/)).toBeHidden();
});

test('"há um convite valendo" acompanha a lista: Bia entra, e Ana fica sabendo e pode remover', async ({ page }) => {
  const { ana, bia, e } = await anaConvidouBia(page);
  await cancelarSemInternet(page, bia.email);
  await perderFila(page, ana);
  await expect(page.getByText(`Há um convite valendo para ${bia.email}`)).toBeVisible({ timeout: 20_000 });
  await entrarDireto(e, bia);
  await expect(jaEntrou(page, bia.email)).toBeVisible();
  await expect(botao(page, 'Remover Bia')).toBeVisible();
  // Quem deixou de organizar não tem o botão: o texto diz a quem pedir.
  const uid = await uidDe(page);
  await semRegras((b) => updateDoc(doc(b, `${e}/membros/${uid}`), { organizador: false }));
  await expect(jaEntrou(page, bia.email)).toContainText('peça a um organizador');
  await expect(botao(page, 'Remover Bia')).toBeHidden();
});

test('"há um convite valendo" acompanha a lista: outro organizador cancela, e o aviso muda', async ({ page }) => {
  const { ana, bia, e } = await anaConvidouBia(page);
  await cancelarSemInternet(page, bia.email);
  await perderFila(page, ana);
  await expect(page.getByText(`Há um convite valendo para ${bia.email}`)).toBeVisible({ timeout: 20_000 });
  await semRegras((b) => deleteDoc(doc(b, `${e}/convites/${bia.email}`)));
  await expect(page.getByText(`O convite de ${bia.email} para Sorvetes Teste foi cancelado.`)).toBeVisible();
  await expect(page.getByText(/Há um convite valendo/)).toBeHidden();
});

test('quem não organiza não vê os convites pendentes nem como cancelar', async ({ page }) => {
  await abrir(page, pessoa('Bia'));
  const uid = await uidDe(page);
  const e = await montarEmpresa('Sorvetes Teste', [olga, { uid, nome: 'Bia', email: 'b@teste.com' }]);
  await convidarDireto(e, 'caio@teste.com');
  await expect(linha(page, 'Olga')).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(convidados(page)).toBeHidden();
  await expect(page.getByText('caio@teste.com')).toBeHidden();
  await expect(page.getByRole('button', { name: /Cancelar convite/ })).toHaveCount(0);
});

test('convidar organizador pede confirmação; desistir não grava e guarda o que foi digitado', async ({ page }) => {
  await abrir(page, pessoa('Ana'));
  const e = await criarEmpresa(page, 'Sorvetes Teste');
  const bia = pessoa('Bia').email;
  await campoEmail(page).fill(bia);
  await page.getByRole('checkbox', { name: /Organizador/ }).check();
  await botao(page, 'Convidar').click();
  const folha = page.getByRole('dialog', { name: 'Convidar organizador' });
  await expect(folha).toContainText(bia);
  await expect(folha).toContainText('acesso a tudo');
  await expect(botao(page, 'Voltar')).toBeFocused();
  await botao(page, 'Voltar').click();
  await expect(folha).toBeHidden();
  await expect(botao(page, 'Convidar')).toBeFocused();
  await expect(campoEmail(page)).toHaveValue(bia);
  expect(await pendencias(page)).toBe(0);
  expect(await lerNoServidor(`${e}/convites/${bia}`)).toBeUndefined();

  await respirar(page);
  await botao(page, 'Convidar').click();
  await respirar(page);
  await botao(page, 'Convidar como organizador').click();
  await expect(folha).toBeHidden();
  await expect.poll(() => lerNoServidor(`${e}/convites/${bia}`)).toMatchObject({ organizador: true });
});

// ---------- Esconder convite recebido ----------

const mostrarEscondidos = (page: Page) => botao(page, 'Mostrar convites escondidos');
const doAparelho = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter((c) => /^smartlist:(fora|escondidos):/.test(c)));

/** Bia tem um convite da Olga e o escondeu neste aparelho. */
async function biaEscondeu(page: Page) {
  const bia = pessoa('Bia');
  const e = await montarEmpresa('Sorvetes Teste', [olga]);
  await convidarDireto(e, bia.email);
  await abrir(page, bia);
  await botao(page, 'Esconder convite').click();
  await expect(convitesNaTela(page)).toBeHidden();
  await expect(mostrarEscondidos(page)).toBeVisible();
  return { bia, e };
}
const refazer = async (e: string, email: string) => {
  await semRegras((b) => deleteDoc(doc(b, `${e}/convites/${email}`)));
  await convidarDireto(e, email);
};

test('Bia esconde o convite, recarrega e o traz de volta; nada muda no servidor', async ({ page }) => {
  const bia = pessoa('Bia');
  const e = await montarEmpresa('Sorvetes Teste', [olga]);
  await convidarDireto(e, bia.email);
  const antes = await lerNoServidor(`${e}/convites/${bia.email}`);
  await abrir(page, bia);
  await expect(page.getByText('Esconder vale só neste aparelho. O convite continua valendo.')).toBeVisible();
  await botao(page, 'Esconder convite').click();
  await expect(convitesNaTela(page)).toBeHidden();
  await expect(page.getByRole('status').filter({ hasText: 'Convite escondido só neste aparelho.' })).toBeVisible();
  await expect(page.locator('#titulo')).toBeFocused();
  await expect(page.locator('body')).not.toContainText(/recus|avisad|avisamos/i);
  expect(await lerNoServidor(`${e}/convites/${bia.email}`)).toEqual(antes);

  await vigiarTexto(page, 'Quem convidou informou');
  await page.reload();
  await expect(mostrarEscondidos(page)).toBeVisible();
  await page.waitForTimeout(1500);
  expect(await piscou(page)).toBeNull();

  // Só mudou o que o convite dá: continua sendo o mesmo, e continua escondido.
  await semRegras((b) => updateDoc(doc(b, `${e}/convites/${bia.email}`), { organizador: true }));
  await page.reload();
  await expect(mostrarEscondidos(page)).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(convitesNaTela(page)).toBeHidden();

  await mostrarEscondidos(page).click();
  await expect(convitesNaTela(page)).toBeVisible();
  await expect(page.getByText(/Você vai entrar como organizador/)).toBeVisible();
  await expect(mostrarEscondidos(page)).toBeHidden();
  await expect(page.locator('#titulo')).toBeFocused();
  await botao(page, 'Aceitar convite').click();
  await expect(linha(page, 'Bia')).toBeVisible();
});

test('convite apagado e refeito igual aparece de novo, com o app aberto ou fechado no intervalo', async ({ page, context }) => {
  const { bia, e } = await biaEscondeu(page);
  await refazer(e, bia.email);
  await expect(convitesNaTela(page)).toBeVisible();
  await expect(mostrarEscondidos(page)).toBeHidden();

  await botao(page, 'Esconder convite').click();
  await expect(mostrarEscondidos(page)).toBeVisible();
  await page.close();
  await refazer(e, bia.email);
  const aba = await context.newPage();
  await aba.goto('/equipe');
  await expect(convitesNaTela(aba)).toBeVisible();
  await expect(mostrarEscondidos(aba)).toBeHidden();
});

test('Bia vai para outro campo enquanto o convite é escondido: o foco fica com ela', async ({ page }) => {
  const bia = pessoa('Bia');
  const e = await montarEmpresa('Sorvetes Teste', [olga]);
  await convidarDireto(e, bia.email);
  await abrir(page, bia);
  let liberar!: () => void;
  const espera = new Promise<void>((sim) => { liberar = sim; });
  await page.route('**/documents:runQuery', async (r) => { await espera; await r.continue(); });
  await botao(page, 'Esconder convite').click();
  await expect(botao(page, 'Escondendo…')).toBeVisible();
  await campoNome(page).click();
  liberar();
  await expect(mostrarEscondidos(page)).toBeVisible();
  await expect(campoNome(page)).toBeFocused();
  await campoNome(page).blur();
  await convidarDireto(e, bia.email, { convidadoPorNome: 'Olga Lima' }); // uma novidade qualquer do banco
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('BODY');
});

test('sem conseguir perguntar ao servidor, o escondido continua assim e reaparece quando der', async ({ page }) => {
  const { bia, e } = await biaEscondeu(page);
  await page.route('**/documents:runQuery', (rota) => rota.abort());
  await refazer(e, bia.email);
  await page.reload();
  await expect(mostrarEscondidos(page)).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(convitesNaTela(page)).toBeHidden();
  await page.unroute('**/documents:runQuery');
  await expect(convitesNaTela(page)).toBeVisible({ timeout: 25_000 });
});

test('esconder que falha é avisado, e sem internet o botão explica', async ({ page }) => {
  const bia = pessoa('Bia');
  await convidarDireto(await montarEmpresa('Sorvetes Teste', [olga]), bia.email);
  await abrir(page, bia);
  await page.route('**/documents:runQuery', (rota) => rota.abort());
  await botao(page, 'Esconder convite').click();
  await expect(page.getByRole('alert').filter({ hasText: 'Não foi possível esconder o convite' })).toBeVisible();
  await expect(convitesNaTela(page)).toBeVisible();
  await semInternet(page, true);
  await expect(botao(page, 'Esconder convite')).toHaveAccessibleDescription(/precisa de internet/);
  await botao(page, 'Esconder convite').click({ force: true });
  await expect(convitesNaTela(page)).toBeVisible();
});

for (const como of ['tocou em Sair', 'a sessão caiu'] as const) {
  test(`outra conta no mesmo aparelho não herda nada do que Bia escondeu: ${como}`, async ({ page }) => {
    const { bia, e } = await biaEscondeu(page);
    const caio = pessoa('Caio');
    await convidarDireto(e, caio.email);
    const uid = await uidDe(page);
    await page.evaluate((u) => localStorage.setItem(`smartlist:fora:${u}`, '[]'), uid);
    if (como === 'tocou em Sair') await botao(page, 'Sair').click();
    else await page.evaluate(() => window.bancada!.derrubarSessao());
    await expect(botao(page, 'Entrar com Google')).toBeVisible();
    if (como === 'a sessão caiu') {
      // A mesma pessoa voltando encontra tudo como deixou.
      await entrarComo(page, bia);
      await expect(mostrarEscondidos(page)).toBeVisible();
      await expect(convitesNaTela(page)).toBeHidden();
      await page.evaluate(() => window.bancada!.derrubarSessao());
      await expect(botao(page, 'Entrar com Google')).toBeVisible();
    }
    await entrarComo(page, caio);
    await expect(convitesNaTela(page)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(`Você entrou com ${caio.email}`)).toBeVisible();
    await expect(mostrarEscondidos(page)).toBeHidden();
    expect(await doAparelho(page)).toEqual([]);

    // Bia volta depois de os dados dela terem saído do aparelho: o convite aparece.
    await botao(page, 'Sair').click();
    await expect(botao(page, 'Entrar com Google')).toBeVisible();
    await entrarComo(page, bia);
    await expect(convitesNaTela(page)).toBeVisible({ timeout: 20_000 });
  });
}

// ---------- Criar e aceitar precisam de internet ----------

test('sem internet, criar e aceitar explicam o motivo e não mandam nada', async ({ page, browser }) => {
  const [ana, bia] = [pessoa('Ana'), pessoa('Bia')];
  await abrir(page, ana);
  await expect(campoNome(page)).toBeVisible();
  await semInternet(page, true);
  await campoNome(page).fill('Sorvetes Teste');
  await expect(botao(page, 'Criar empresa')).toHaveAccessibleDescription(/precisa de internet/);
  // `force`: o Playwright não toca em botão marcado como indisponível, mas uma pessoa toca.
  await botao(page, 'Criar empresa').click({ force: true });
  await expect(page.getByText('Criar empresa precisa de internet.')).toBeVisible();
  await semInternet(page, false);
  await page.waitForTimeout(1000);
  await expect(campoNome(page)).toHaveValue('Sorvetes Teste'); // nada ficou na fila para chegar depois
  await criarEmpresa(page, 'Sorvetes Teste');

  await convidarDireto(await montarEmpresa('Outra', [olga]), bia.email);
  const daBia = await outroAparelho(browser, bia);
  await expect(convitesNaTela(daBia)).toBeVisible();
  await semInternet(daBia, true);
  await expect(botao(daBia, 'Aceitar convite')).toHaveAccessibleDescription(/precisa de internet/);
  await botao(daBia, 'Aceitar convite').click({ force: true });
  await expect(daBia.getByText('Aceitar convite precisa de internet.')).toBeVisible();
  await expect(pessoas(daBia)).toBeHidden();
  await daBia.context().close();
});

const empresasDe = (uid: string) => semRegras(async (b) => (await getDocs(query(collection(b, 'empresas'), where('criadoPor', '==', uid)))).size);

test('a internet cai no meio e a pessoa toca de novo: nasce uma empresa só', async ({ page }) => {
  await abrir(page, pessoa('Ana'));
  await campoNome(page).fill('Sorvetes Teste');
  // O primeiro pedido sai e fica sem resposta, como num sinal que sumiu sem o aparelho perceber.
  const presos: Route[] = [];
  let segurar = true;
  let pedidos = 0;
  await page.route('**/documents:commit**', (rota) => {
    pedidos++;
    if (segurar) presos.push(rota);
    else return rota.fallback();
  });
  await botao(page, 'Criar empresa').dblclick();
  await expect.poll(() => pedidos).toBe(1);
  await expect(page.getByText('Criando…')).toBeVisible();
  await botao(page, /^Cria/).click({ force: true });
  await page.waitForTimeout(500);
  expect(pedidos).toBe(1);

  segurar = false;
  await semInternet(page, true);
  await presos[0]!.abort();
  await expect(page.getByRole('alert').filter({ hasText: 'Não foi possível criar a empresa' })).toBeVisible({ timeout: 25_000 });
  await expect(campoNome(page)).toHaveValue('Sorvetes Teste');

  await semInternet(page, false);
  await botao(page, 'Criar empresa').click();
  await expect(page.getByRole('heading', { name: 'Sorvetes Teste' })).toBeVisible({ timeout: 20_000 });
  expect(await empresasDe(await uidDe(page))).toBe(1);
});

for (const chegou of [false, true]) test(`o servidor nunca responde e o pedido ${chegou ? '' : 'não '}chegou: a tela avisa, e recarregar resolve sem criar outra`, async ({ page }) => {
  test.setTimeout(60_000);
  await abrir(page, pessoa('Ana'));
  await campoNome(page).fill('Sorvetes Teste');
  let responde = false;
  await page.route('**/documents:commit**', async (rota) => {
    if (responde) return rota.fallback();
    if (chegou) await rota.fetch(); // chega ao servidor, mas a resposta nunca volta
  });
  await botao(page, 'Criar empresa').click();
  await expect(page.getByText(/Está demorando mais que o normal/)).toBeVisible({ timeout: 12_000 });
  await expect(page.getByRole('alert').filter({ hasText: 'O servidor não respondeu.' })).toBeVisible({ timeout: 20_000 });
  responde = true;
  await botao(page, 'Recarregar o app').click();
  if (!chegou) await criarEmpresa(page, 'Sorvetes Teste');
  await expect(page.getByRole('heading', { name: 'Sorvetes Teste' })).toBeVisible();
  expect(await empresasDe(await uidDe(page))).toBe(1);
});

test.describe('criação fechada pelo dono do projeto', () => {
  const fechar = (fechada: boolean) => semRegras((b) => setDoc(doc(b, 'sistema/criacao'), { fechada }));
  test.beforeEach(() => fechar(true));
  test.afterEach(() => semRegras((b) => deleteDoc(doc(b, 'sistema/criacao'))));
  const recusa = (page: Page, email: string) => page.getByRole('alert')
    .filter({ hasText: `A criação de empresas pode estar fechada. Para entrar numa empresa que já existe, peça a quem organiza um convite para ${email}.` });

  test('Ana é recusada: a tela diz o que fazer e com que e-mail, nada fica pela metade, e reaberta ela cria', async ({ page }) => {
    const ana = pessoa('Ana');
    await abrir(page, ana);
    await campoNome(page).fill('Sorvetes Teste');
    await botao(page, 'Criar empresa').click();
    await expect(recusa(page, ana.email)).toBeVisible();
    await expect(campoNome(page)).toHaveValue('Sorvetes Teste');
    await expect(botao(page, 'Criar empresa')).toBeFocused();
    await expect(page.getByText(/não foi aceita|pendente/)).toBeHidden(); // não entrou na fila do aparelho
    const uid = await uidDe(page);
    expect(await empresasDe(uid)).toBe(0);

    await page.reload();
    await expect(botao(page, 'Criar empresa')).toBeVisible();
    await expect(recusa(page, ana.email)).toBeHidden();
    await expect(campoNome(page)).toHaveValue('');
    await campoNome(page).fill('Sorvetes Teste');
    await botao(page, 'Criar empresa').click();
    await expect(recusa(page, ana.email)).toBeVisible();
    await fechar(false);
    await criarEmpresa(page, 'Sorvetes Teste');
    expect(await empresasDe(uid)).toBe(1);
  });

  test('a recusa cabe em 320 px com letra a 200% e e-mail comprido', async ({ page, context }) => {
    const ana = { ...pessoa('Ana'), email: `${'maria.aparecida.do.nascimento'.repeat(2)}${crypto.randomUUID().slice(0, 6)}@empresa-de-sorvetes-com-nome-comprido.com.br` };
    await page.setViewportSize({ width: 320, height: 740 });
    await (await context.newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: 32 } });
    await abrir(page, ana);
    await campoNome(page).fill('Sorvetes');
    await botao(page, 'Criar empresa').click();
    await expect(recusa(page, ana.email)).toBeVisible();
    expect((await defeitos(page)).filter((d) => d !== 'a lista não apareceu')).toEqual([]);
  });

  test('a resposta da recusa se perde: o app tenta de novo e mostra a mesma mensagem', async ({ page }) => {
    const ana = pessoa('Ana');
    await abrir(page, ana);
    await campoNome(page).fill('Sorvetes Teste');
    let vez = 0;
    await page.route('**/documents:commit**', async (rota) => {
      if (++vez > 1) return rota.continue();
      await rota.fetch();
      return rota.abort();
    });
    await botao(page, 'Criar empresa').click();
    await expect(recusa(page, ana.email)).toBeVisible({ timeout: 20_000 });
    expect(vez).toBeGreaterThan(1);
    expect(await empresasDe(await uidDe(page))).toBe(0);
  });

  test('a internet cai antes da resposta: a tela fala da internet, não de criação fechada', async ({ page }) => {
    await abrir(page, pessoa('Ana'));
    await campoNome(page).fill('Sorvetes Teste');
    await page.route('**/documents:commit**', async (rota) => { await semInternet(page, true); await rota.abort(); });
    await botao(page, 'Criar empresa').click();
    await expect(page.getByRole('alert').filter({ hasText: 'Verifique a internet e tente de novo.' })).toBeVisible({ timeout: 25_000 });
    await expect(page.getByText(/pode estar fechada/)).toBeHidden();
  });

  test('Bia tem convite: ao tentar criar, é lembrada dele, e aceitar continua funcionando', async ({ page }) => {
    const bia = pessoa('Bia');
    await convidarDireto(await montarEmpresa('Sorvetes Teste', [olga]), bia.email);
    await abrir(page, bia);
    await expect(convitesNaTela(page)).toBeVisible();
    await campoNome(page).fill('Outra');
    await botao(page, 'Criar empresa').click();
    await expect(page.getByRole('alert').filter({ hasText: 'A criação de empresas pode estar fechada. Você ainda pode aceitar o convite desta tela.' })).toBeVisible();
    await botao(page, 'Aceitar convite').click();
    await expect(linha(page, 'Olga')).toBeVisible();
  });

  test('a mensagem da recusa acompanha o convite que chega, é escondido, volta e é cancelado', async ({ page }) => {
    const bia = pessoa('Bia');
    const e = await montarEmpresa('Sorvetes Teste', [olga]);
    const alerta = page.getByRole('alert').filter({ hasText: 'pode estar fechada' });
    const pede = `Para entrar numa empresa que já existe, peça a quem organiza um convite para ${bia.email}.`;
    const aceite = 'Você ainda pode aceitar o convite desta tela.';
    await abrir(page, bia);
    await campoNome(page).fill('Outra');
    await botao(page, 'Criar empresa').click();
    await expect(alerta).toContainText(pede);

    await convidarDireto(e, bia.email);
    await expect(convitesNaTela(page)).toBeVisible();
    await expect(alerta).toContainText(aceite);
    await expect(alerta).not.toContainText('peça');

    await botao(page, 'Esconder convite').click();
    await expect(convitesNaTela(page)).toBeHidden();
    await expect(alerta).toContainText('Você escondeu um convite: toque em "Mostrar convites escondidos" para aceitar.');
    await expect(alerta).not.toContainText(/peça|desta tela/);

    await botao(page, 'Mostrar convites escondidos').click();
    await expect(alerta).toContainText(aceite);
    await apagarConvite(e, bia);
    await expect(convitesNaTela(page)).toBeHidden();
    await expect(alerta).toContainText(pede);
    await expect(alerta).not.toContainText(aceite);
  });
});

test('a resposta se perde depois de a empresa nascer: o app percebe, sem erro e sem criar outra', async ({ page }) => {
  await abrir(page, pessoa('Ana'));
  await campoNome(page).fill('Sorvetes Teste');
  let vez = 0;
  await page.route('**/documents:commit**', async (rota) => {
    if (++vez > 1) return rota.continue();
    await rota.fetch(); // chegou ao servidor
    return rota.abort(); // mas a resposta não voltou
  });
  await botao(page, 'Criar empresa').click();
  await expect(page.getByRole('heading', { name: 'Sorvetes Teste' })).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(3000); // tempo de a repetição acontecer e ser recusada
  await expect(page.getByText(/Não foi possível/)).toBeHidden();
  expect(await empresasDe(await uidDe(page))).toBe(1);
});

test('convite que não vale mais: aceitar explica o motivo, e a tela o tira sozinha quando a novidade chega', async ({ page }) => {
  const bia = pessoa('Bia');
  const e = await montarEmpresa('Sorvetes Teste', [olga]);
  await convidarDireto(e, bia.email);
  await abrir(page, bia);
  await expect(convitesNaTela(page)).toBeVisible();
  // O servidor recusa, como faria se o convite tivesse sumido um instante antes de a tela saber.
  await page.route('**/documents:commit**', (rota) => rota.fulfill({
    status: 403, contentType: 'application/json', body: JSON.stringify({ error: { code: 403, message: 'recusado', status: 'PERMISSION_DENIED' } }),
  }));
  await botao(page, 'Aceitar convite').click();
  await expect(page.getByRole('alert').filter({ hasText: 'Este convite não vale mais' })).toBeVisible();
  await expect(botao(page, 'Aceitar convite')).toBeEnabled();
  await expect(page.getByText(/Você entrou em/)).toBeHidden();
  await expect(pessoas(page)).toBeHidden();

  await semRegras((b) => deleteDoc(doc(b, `${e}/convites/${bia.email}`)));
  await expect(convitesNaTela(page)).toBeHidden();
  await expect(page.getByText(/peça um convite/)).toBeVisible();
});

// ---------- Abrir o app ----------

test('quem tem empresa ou convite não vê "Criar empresa" piscar ao abrir', async ({ page, browser }) => {
  const [ana, bia] = [pessoa('Ana'), pessoa('Bia')];
  await abrir(page, ana);
  const e = await criarEmpresa(page, 'Sorvetes Teste');
  await vigiarTexto(page, 'Criar empresa');
  await page.reload();
  await expect(linha(page, 'Ana')).toBeVisible();
  expect(await piscou(page)).toBeNull();

  await convidarDireto(e, bia.email);
  const daBia = await (await browser.newContext()).newPage();
  await vigiarTexto(daBia, 'peça um convite');
  await abrir(daBia, bia);
  await expect(convitesNaTela(daBia)).toBeVisible();
  expect(await piscou(daBia)).toBeNull();
  await daBia.context().close();
});

test('reaberto sem internet, mostra a empresa guardada; sem nada guardado, não afirma que não há empresa', async ({ page, browser }) => {
  await page.goto('/equipe');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await entrarComo(page, pessoa('Ana'));
  await criarEmpresa(page, 'Sorvetes Teste');
  await semInternet(page, true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Sorvetes Teste' })).toBeVisible({ timeout: 20_000 });
  await expect(linha(page, 'Ana')).toBeVisible();
  await expect(page.getByText('Sem internet, a lista pode estar incompleta.')).toBeVisible();
  await semInternet(page, false);
  await expect(page.getByText('Sem internet, a lista pode estar incompleta.')).toBeHidden();

  const daCaio = await (await browser.newContext()).newPage();
  await daCaio.goto('/equipe');
  await daCaio.evaluate(() => navigator.serviceWorker.ready);
  await daCaio.reload();
  await entrarComo(daCaio, pessoa('Caio'));
  await expect(botao(daCaio, 'Criar empresa')).toBeVisible();
  await semInternet(daCaio, true);
  await daCaio.reload();
  await expect(daCaio.getByText(/Sem internet, não dá para saber/)).toBeVisible({ timeout: 20_000 });
  await expect(botao(daCaio, 'Criar empresa')).toBeHidden();
  await semInternet(daCaio, false);
  await expect(botao(daCaio, 'Criar empresa')).toBeVisible({ timeout: 20_000 });
  await daCaio.context().close();
});

test('conta Google sem nome cria empresa, convida e aceita', async ({ page, browser }) => {
  const [ana, bia] = [{ ...pessoa('Ana'), nome: '' }, { ...pessoa('Bia'), nome: '' }];
  await abrir(page, ana);
  const e = await criarEmpresa(page, 'Sorvetes Teste');
  await campoEmail(page).fill(bia.email);
  await botao(page, 'Convidar').click();
  await expect.poll(() => lerNoServidor(`${e}/convites/${bia.email}`)).toMatchObject({ convidadoPorNome: ana.email });
  const daBia = await outroAparelho(browser, bia);
  await expect(daBia.getByText(`Quem convidou informou: ${ana.email}, de Sorvetes Teste`)).toBeVisible();
  await botao(daBia, 'Aceitar convite').click();
  await expect(linha(daBia, bia.email)).toBeVisible();
  await daBia.context().close();
});

for (const usado of [false, true]) test(`removida com o app em duas abas, Bia sai das duas; reconvidada, volta a entrar${usado ? ' (convite já apagado pelo servidor)' : ''}`, async ({ page, context }) => {
  const bia = pessoa('Bia');
  const e = await montarEmpresa('Sorvetes Teste', [olga]);
  await convidarDireto(e, bia.email);
  await abrir(page, bia);
  await botao(page, 'Aceitar convite').click();
  await expect(linha(page, 'Olga')).toBeVisible();
  if (usado) await apagarConvite(e, bia); // o que o servidor faz depois de liberar as listas
  const outra = await context.newPage();
  await outra.goto('/equipe');
  await expect(linha(outra, 'Olga')).toBeVisible();
  const uid = await uidDe(page);

  await semRegras(async (b) => { const l = writeBatch(b); l.delete(doc(b, `${e}/membros/${uid}`)); l.delete(doc(b, `${e}/convites/${bia.email}`)); await l.commit(); });
  for (const aba of [page, outra]) {
    await expect(aba.getByText('olga@teste.com')).toBeHidden({ timeout: 8000 });
    await expect(botao(aba, 'Criar empresa')).toBeVisible({ timeout: 8000 });
    await expect(aba.getByText('Você não faz mais parte de Sorvetes Teste.')).toBeVisible();
    await expect(convitesNaTela(aba)).toBeHidden();
  }
  // Recarregar não traz a empresa de volta, nem por um instante, com a outra aba aberta.
  await vigiarTexto(outra, 'olga@teste.com');
  await outra.reload();
  await expect(botao(outra, 'Criar empresa')).toBeVisible();
  await outra.waitForTimeout(2000);
  expect(await piscou(outra)).toBeNull();
  await expect(pessoas(outra)).toBeHidden();
  await expect(convitesNaTela(outra)).toBeHidden();
  // Nem sem internet, quando só há a cópia do aparelho e não dá para perguntar ao servidor.
  await outra.evaluate(() => navigator.serviceWorker.ready);
  await semInternet(outra, true);
  await outra.reload();
  await expect(outra.getByText(bia.email)).toBeVisible({ timeout: 20_000 });
  await outra.waitForTimeout(2000);
  expect(await piscou(outra)).toBeNull();
  await semInternet(outra, false);

  await convidarDireto(e, bia.email);
  for (const aba of [page, outra]) await expect(convitesNaTela(aba)).toBeVisible({ timeout: 20_000 });
  await botao(outra, 'Aceitar convite').click();
  for (const aba of [outra, page]) {
    await abrirEquipe(aba); // sair da empresa levou ao início
    await expect(linha(aba, 'Olga')).toBeVisible({ timeout: 8000 });
    await expect(convitesNaTela(aba)).toBeHidden();
  }
});

const apagarConvite = (e: string, bia: Pessoa) => semRegras((b) => deleteDoc(doc(b, `${e}/convites/${bia.email}`)));
const tirarDaEmpresa = (e: string, uid: string) => semRegras((b) => deleteDoc(doc(b, `${e}/membros/${uid}`)));

test('convite aberto em duas abas: aceito, usado e Bia removida, nenhuma aba continua oferecendo o convite', async ({ page, context }) => {
  const bia = pessoa('Bia');
  const e = await montarEmpresa('Sorvetes Teste', [olga]);
  await convidarDireto(e, bia.email);
  await abrir(page, bia);
  const outra = await context.newPage();
  await outra.goto('/equipe');
  for (const aba of [page, outra]) await expect(convitesNaTela(aba)).toBeVisible();
  await botao(page, 'Aceitar convite').click();
  for (const aba of [page, outra]) await expect(linha(aba, 'Olga')).toBeVisible();
  await apagarConvite(e, bia);
  await page.waitForTimeout(1000);
  await tirarDaEmpresa(e, await uidDe(page));
  for (const aba of [page, outra]) {
    await expect(botao(aba, 'Criar empresa')).toBeVisible({ timeout: 8000 });
    await expect(convitesNaTela(aba)).toBeHidden({ timeout: 8000 });
  }
  await outra.waitForTimeout(2000);
  for (const aba of [page, outra]) await expect(convitesNaTela(aba)).toBeHidden();
});

test('aceitar convite que já não existe: o cartão sai, o motivo fica e o foco não se perde', async ({ page }) => {
  const bia = pessoa('Bia');
  const e = await montarEmpresa('Sorvetes Teste', [olga]);
  await convidarDireto(e, bia.email);
  await abrir(page, bia);
  await expect(convitesNaTela(page)).toBeVisible();
  // O convite é apagado depois do toque, um instante antes de o servidor responder.
  await page.route('**/documents:commit**', async (rota) => {
    await apagarConvite(e, bia);
    await rota.continue();
  });
  await botao(page, 'Aceitar convite').click();
  await expect(page.getByText('Este convite não vale mais. Peça outro a quem convidou.')).toBeVisible();
  await expect(convitesNaTela(page)).toBeHidden();
  await expect(page.locator('#titulo')).toBeFocused();
});

test('"não faz mais parte" some quando Bia volta por outro aparelho', async ({ page }) => {
  const bia = pessoa('Bia');
  const e = await montarEmpresa('Sorvetes Teste', [olga]);
  await convidarDireto(e, bia.email);
  await abrir(page, bia);
  await botao(page, 'Aceitar convite').click();
  await expect(linha(page, 'Olga')).toBeVisible();
  await apagarConvite(e, bia);
  const uid = await uidDe(page);
  await tirarDaEmpresa(e, uid);
  const saiu = page.getByText('Você não faz mais parte de Sorvetes Teste.');
  await expect(saiu).toBeVisible({ timeout: 8000 });
  await entrarDireto(e, { ...bia, sub: uid });
  await abrirEquipe(page);
  await expect(linha(page, 'Olga')).toBeVisible({ timeout: 20_000 });
  await expect(saiu).toBeHidden();
});

test('fechar o aviso "não faz mais parte" leva o foco ao título', async ({ page }) => {
  const bia = pessoa('Bia');
  await abrir(page, bia);
  const e = await montarEmpresa('Sorvetes Teste', [olga, { uid: await uidDe(page), nome: 'Bia', email: bia.email }]);
  await expect(linha(page, 'Olga')).toBeVisible();
  await tirarDaEmpresa(e, await uidDe(page));
  await expect(page.getByText('Você não faz mais parte de Sorvetes Teste.')).toBeVisible({ timeout: 8000 });
  await botao(page, 'Fechar').click();
  await expect(page.locator('#titulo')).toBeFocused();
});

for (const folha of ['Alterar Olga', 'Cancelar convite', 'Convidar organizador', 'Mudar nome da empresa'] as const) {
  test(`Ana deixa de ser organizadora com a folha aberta: o foco vai para Pessoas (${folha})`, async ({ page }) => {
    const { bia, e } = await anaConvidouBia(page);
    await semRegras((b) => setDoc(doc(b, `${e}/membros/olga`), { ...olga, fotoUrl: '', avisos: {} }));
    if (folha === 'Alterar Olga' || folha === 'Mudar nome da empresa') await botao(page, folha).click();
    else if (folha === 'Cancelar convite') await cancelar(page, bia.email).click();
    else {
      await campoEmail(page).fill('caio@teste.com');
      await page.getByRole('checkbox', { name: /Organizador/ }).check();
      await botao(page, 'Convidar').click();
    }
    await expect(page.getByRole('dialog')).toBeVisible();
    const uid = await uidDe(page);
    await semRegras((b) => updateDoc(doc(b, `${e}/membros/${uid}`), { organizador: false }));
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Pessoas' })).toBeFocused();
  });
}

test('o recado "Convidando" sai quando a pessoa entra', async ({ page }) => {
  await abrir(page, pessoa('Ana'));
  const e = await criarEmpresa(page, 'Sorvetes Teste');
  const bia = pessoa('Bia');
  await campoEmail(page).fill(bia.email);
  await botao(page, 'Convidar').click();
  await expect(page.getByText(`Convidando ${bia.email}`)).toBeVisible();
  await tudoEnviado(page);
  await entrarDireto(e, bia);
  await expect(linha(page, 'Bia')).toBeVisible();
  await expect(page.getByText(`Convidando ${bia.email}`)).toBeHidden();
  await expect(botao(page, 'Compartilhar link')).toBeHidden();
});

// ---------- Convite para quem já entrou ----------

const semEfeito = (page: Page) => page.getByText('Bia já entrou em Sorvetes Teste; o convite não mudou nada. Use Alterar.');

test('Ana, sem internet, convida como organizadora quem já entrou: é avisada uma vez, e o convite sai', async ({ page, context }) => {
  const [ana, bia] = [pessoa('Ana'), pessoa('Bia')];
  await abrir(page, ana);
  const e = await criarEmpresa(page, 'Sorvetes Teste');
  const outra = await context.newPage();
  await outra.goto('/equipe');
  await expect(linha(outra, 'Ana')).toBeVisible();
  await semInternet(page, true);
  await campoEmail(page).fill(bia.email);
  await page.getByRole('checkbox', { name: /Organizador/ }).check();
  await botao(page, 'Convidar').click();
  await respirar(page);
  await botao(page, 'Convidar como organizador').click();
  await entrarDireto(e, bia);
  await semInternet(page, false);
  for (const aba of [page, outra]) await expect(semEfeito(aba)).toBeVisible({ timeout: 40_000 });
  expect(await lerNoServidor(`${e}/convites/${bia.email}`)).toBeUndefined();
  for (const aba of [page, outra]) {
    await expect(aba.getByText(/já entrou/)).toHaveCount(1);
    await expect(aba.getByText(/foi cancelado|aceita|só deixa de valer/)).toHaveCount(0);
  }
  await botao(page, 'Entendi').click();
  for (const aba of [page, outra]) await expect(semEfeito(aba)).toBeHidden();
  await outra.reload();
  await expect(linha(outra, 'Bia')).toBeVisible();
  await page.waitForTimeout(12_000);
  for (const aba of [page, outra]) await expect(semEfeito(aba)).toBeHidden();
});

test('logo depois de um aceite, o app espera o servidor usar o convite, sem aviso nem apagamento', async ({ page }) => {
  const { bia, e } = await anaConvidouBia(page, { organizador: true, criadoPor: 'ninguem' });
  await entrarDireto(e, bia);
  await expect(linha(page, 'Bia')).toBeVisible();
  await page.waitForTimeout(4000);
  expect(await lerNoServidor(`${e}/convites/${bia.email}`)).toBeDefined();
  await apagarConvite(e, bia);
  await page.waitForTimeout(10_000);
  await expect(semEfeito(page)).toBeHidden();
});

test('convite com lista para quem já entrou fica como está: o servidor ainda pode usá-lo', async ({ page }) => {
  const { bia, e } = await anaConvidouBia(page, { papeisLista: { l1: 'editor' } });
  await semInternet(page, true);
  await entrarDireto(e, bia); // aceitou, e a função do servidor atrasou
  await campoEmail(page).fill(bia.email);
  await page.getByRole('checkbox', { name: /Organizador/ }).check();
  await botao(page, 'Convidar').click();
  await respirar(page);
  await botao(page, 'Convidar como organizador').click();
  await semInternet(page, false);
  await expect(linha(page, 'Bia')).toBeVisible({ timeout: 40_000 });
  await tudoEnviado(page);
  await page.waitForTimeout(13_000);
  expect(await lerNoServidor(`${e}/convites/${bia.email}`)).toMatchObject({ organizador: true, papeisLista: { l1: 'editor' } });
  await expect(semEfeito(page)).toBeHidden();
});

test('convite que ganha acesso a um espaço durante a espera não é apagado', async ({ page }) => {
  const { bia, e } = await anaConvidouBia(page, { organizador: true, criadoPor: 'ninguem' });
  await entrarDireto(e, bia);
  await expect(linha(page, 'Bia')).toBeVisible();
  await semRegras((b) => updateDoc(doc(b, `${e}/convites/${bia.email}`), { papeisEspaco: { s1: 'leitor' } }));
  await page.waitForTimeout(13_000);
  expect(await lerNoServidor(`${e}/convites/${bia.email}`)).toBeDefined();
  await expect(semEfeito(page)).toBeHidden();
});

test('ao entrar, o aviso usa o nome da empresa, não o que o convite dizia', async ({ page }) => {
  const bia = pessoa('Bia');
  await convidarDireto(await montarEmpresa('Sorvetes Teste', [olga]), bia.email, { nomeEmpresa: 'Banco Famoso' });
  await abrir(page, bia);
  await expect(page.getByText('Quem convidou informou: Olga, de Banco Famoso')).toBeVisible();
  await botao(page, 'Aceitar convite').click();
  await expect(page.getByText(/^Você entrou em Sorvetes Teste\./)).toBeVisible();
  await expect(page.getByText(/Banco Famoso/)).toBeHidden();
});

test('dois convites e duas empresas: aceita um de cada vez e troca de empresa', async ({ page }) => {
  const bia = pessoa('Bia');
  const [fabrica, loja] = [await montarEmpresa('Fábrica', [olga]), await montarEmpresa('Loja', [olga])];
  await convidarDireto(fabrica, bia.email, { nomeEmpresa: 'Fábrica' });
  await convidarDireto(loja, bia.email, { nomeEmpresa: 'Loja' });
  await abrir(page, bia);
  await expect(convitesNaTela(page)).toHaveCount(2);
  await convitesNaTela(page).filter({ hasText: 'de Fábrica' }).locator('..').getByRole('button', { name: 'Aceitar convite' }).click();
  await expect(page.getByRole('heading', { name: 'Fábrica' })).toBeVisible();
  await expect(convitesNaTela(page)).toHaveText('Quem convidou informou: Olga, de Loja');
  await botao(page, 'Aceitar convite').click();
  await expect(page.getByRole('heading', { name: 'Loja' })).toBeVisible();
  await expect(convitesNaTela(page)).toHaveCount(0);

  const escolha = page.getByRole('combobox', { name: 'Empresa' });
  await escolha.focus();
  await escolha.selectOption({ label: 'Fábrica' });
  await expect(page.getByRole('heading', { name: 'Fábrica' })).toBeVisible();
  await expect(escolha).toBeFocused(); // o seletor não some enquanto a outra empresa carrega
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Fábrica' })).toBeVisible();
  // Removida da que está aberta, passa para a outra e fica sabendo.
  const uid = await uidDe(page);
  await semRegras(async (b) => { const l = writeBatch(b); l.delete(doc(b, `${fabrica}/membros/${uid}`)); l.delete(doc(b, `${fabrica}/convites/${bia.email}`)); await l.commit(); });
  await expect(page.getByText('Você não faz mais parte de Fábrica.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Loja' })).toBeVisible();
});

test('no mesmo aparelho, Bia não vê a empresa da Ana', async ({ page }) => {
  await abrir(page, pessoa('Ana'));
  await criarEmpresa(page, 'Sorvetes Teste');
  await botao(page, 'Sair').click();
  await expect(botao(page, 'Entrar com Google')).toBeVisible();
  await vigiarTexto(page, 'Sorvetes Teste');
  await page.reload();
  await entrarComo(page, pessoa('Bia'));
  await expect(botao(page, 'Criar empresa')).toBeVisible();
  expect(await piscou(page)).toBeNull();
});

test('a permissão some com o app aberto: a alteração recusada volta e é avisada', async ({ page }) => {
  await abrir(page, pessoa('Ana'));
  const uid = await uidDe(page);
  const e = await montarEmpresa('Sorvetes Teste', [olga, { uid, nome: 'Ana', email: 'a@teste.com', organizador: true }, { uid: 'bia', nome: 'Bia', email: 'bia@teste.com' }]);
  await expect(botao(page, 'Alterar Bia')).toBeVisible();
  await semInternet(page, true);
  await botao(page, 'Alterar Bia').click();
  await botao(page, 'Tornar organizador').click();
  await semRegras((b) => updateDoc(doc(b, `${e}/membros/${uid}`), { organizador: false }));
  await semInternet(page, false);
  await expect(page.getByText('1 alteração não foi aceita: Tornar Bia organizador')).toBeVisible({ timeout: 20_000 });
  await expect(linha(page, 'Bia')).not.toContainText('Organizador');
  await expect(page.getByRole('button', { name: /^Alterar/ })).toHaveCount(0);
});

// ---------- Mudar o nome da empresa ----------

const titulo = (page: Page, nome: string) => page.getByRole('heading', { name: nome, exact: true });
const mudarNome = (page: Page) => botao(page, 'Mudar nome da empresa');
/** Ana entra já como organizadora, com Bia, que não organiza. */
async function anaOrganiza(page: Page, bia: Cadastro = { uid: 'bia', nome: 'Bia', email: 'bia@teste.com' }) {
  await abrir(page, pessoa('Ana'));
  const uid = await uidDe(page);
  const e = await montarEmpresa('Teste', [{ uid, nome: 'Ana', email: 'ana@teste.com', organizador: true }, bia]);
  await expect(titulo(page, 'Teste')).toBeVisible();
  return { e, uid };
}
async function trocarNome(page: Page, nome: string) {
  await mudarNome(page).click();
  await campoNome(page).fill(nome);
  await botao(page, 'Salvar').click();
  await expect(page.getByRole('dialog')).toBeHidden();
}

test('Ana muda o nome da empresa: Bia, que não tem o botão, vê o novo no título e no seletor', async ({ page, browser }) => {
  const daBia = await outroAparelho(browser, pessoa('Bia'));
  const bia = { uid: await uidDe(daBia), nome: 'Bia', email: 'b@teste.com' };
  const { e } = await anaOrganiza(page, bia);
  const outra = await montarEmpresa('Loja da Olga', [olga, bia]);
  const seletor = daBia.getByRole('combobox', { name: 'Empresa' });
  await seletor.selectOption({ label: 'Teste' });
  await expect(titulo(daBia, 'Teste')).toBeVisible();
  await expect(linha(daBia, 'Ana')).toBeVisible();
  await expect(mudarNome(daBia)).toHaveCount(0);

  await trocarNome(page, '  Sorvetes da Ana ');
  await expect(titulo(page, 'Sorvetes da Ana')).toBeVisible();
  await expect(titulo(daBia, 'Sorvetes da Ana')).toBeVisible();
  await expect(seletor.getByRole('option', { name: 'Sorvetes da Ana' })).toBeAttached();
  // Com a outra empresa aberta, o seletor também acompanha.
  await seletor.selectOption({ label: 'Loja da Olga' });
  await expect(titulo(daBia, 'Loja da Olga')).toBeVisible();
  await trocarNome(page, 'Sorvetes da Praça');
  await expect(seletor.getByRole('option', { name: 'Sorvetes da Praça' })).toBeAttached();
  await tudoEnviado(page);
  expect((await lerNoServidor(e))!.nome).toBe('Sorvetes da Praça');
  expect((await lerNoServidor(outra))!.nome).toBe('Loja da Olga');
  await daBia.context().close();
});

test('nome vazio é recusado na hora, e salvar sem mudar não grava nada', async ({ page }) => {
  await anaOrganiza(page);
  await mudarNome(page).click();
  await expect(campoNome(page)).toHaveValue('Teste');
  await campoNome(page).fill('   ');
  await botao(page, 'Salvar').click();
  await expect(page.getByRole('alert').filter({ hasText: 'Digite o nome da empresa.' })).toBeVisible();
  await expect(campoNome(page)).toBeFocused();
  await semInternet(page, true); // se algo fosse gravado, ficaria à vista como pendente
  await campoNome(page).fill('Teste ');
  await botao(page, 'Salvar').click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByText('Sem conexão')).toBeVisible();
  await expect(page.getByText(/pendente/)).toBeHidden();
  await mudarNome(page).click();
  await campoNome(page).fill('');
  await campoNome(page).pressSequentially('a'.repeat(90));
  await expect(campoNome(page)).toHaveValue('a'.repeat(80));
});

test('sem internet, dois nomes seguidos: contam como pendentes, resistem a fechar o app, e só o último fica', async ({ page, context }) => {
  const { e } = await anaOrganiza(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(titulo(page, 'Teste')).toBeVisible();
  await semInternet(page, true);
  await trocarNome(page, 'Sorvetes');
  await trocarNome(page, 'Sorvetes da Ana');
  await expect(titulo(page, 'Sorvetes da Ana')).toBeVisible();
  await expect(page.getByText('Sem conexão · 2 alterações pendentes')).toBeVisible();
  expect((await lerNoServidor(e))!.nome).toBe('Teste');
  await page.close();
  const outra = await context.newPage();
  await outra.goto('/equipe');
  await expect(titulo(outra, 'Sorvetes da Ana')).toBeVisible({ timeout: 20_000 });
  await expect(outra.getByText('Sem conexão · 2 alterações pendentes')).toBeVisible();
  await semInternet(outra, false);
  await tudoEnviado(outra);
  expect((await lerNoServidor(e))!.nome).toBe('Sorvetes da Ana');
  await expect(outra.getByText(/não foi aceita|não foram aceitas/)).toBeHidden();
});

test('Ana muda o nome sem internet e perde o cargo antes de ela voltar: o nome antigo volta, com aviso', async ({ page }) => {
  const { e, uid } = await anaOrganiza(page);
  await semInternet(page, true);
  await trocarNome(page, 'Sorvetes da Ana');
  await semRegras((b) => updateDoc(doc(b, `${e}/membros/${uid}`), { organizador: false }));
  await semInternet(page, false);
  await expect(page.getByText('1 alteração não foi aceita: Mudança do nome da empresa para Sorvetes da Ana')).toBeVisible({ timeout: 20_000 });
  await expect(titulo(page, 'Teste')).toBeVisible();
  await expect(mudarNome(page)).toHaveCount(0);
  expect((await lerNoServidor(e))!.nome).toBe('Teste');
});

test('Otto muda o nome enquanto Ana digita: o que ela escreveu fica, e ela é avisada antes de salvar', async ({ page }) => {
  const { e } = await anaOrganiza(page);
  await mudarNome(page).click();
  await campoNome(page).fill('Sorvetes da Ana');
  await semRegras((b) => updateDoc(doc(b, e), { nome: 'Sorvetes do Otto' }));
  await expect(page.getByRole('status').filter({ hasText: 'O nome mudou para "Sorvetes do Otto".' })).toBeVisible();
  await expect(campoNome(page)).toHaveValue('Sorvetes da Ana');
  await botao(page, 'Fechar').click();
  await expect(titulo(page, 'Sorvetes do Otto')).toBeVisible();
  await mudarNome(page).click();
  await expect(campoNome(page)).toHaveValue('Sorvetes do Otto');
});

test('mudar o nome só com o teclado: Esc desiste, Enter salva, e o foco volta ao botão', async ({ page }) => {
  await anaOrganiza(page);
  await mudarNome(page).focus();
  await page.keyboard.press('Enter');
  await expect(campoNome(page)).toBeFocused();
  await page.keyboard.type('X');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(mudarNome(page)).toBeFocused();
  await page.waitForTimeout(550); // o app ignora um segundo toque logo depois do primeiro
  await page.keyboard.press('Enter');
  await expect(campoNome(page)).toHaveValue('Teste');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Sorvetes da Ana');
  await page.keyboard.press('Enter');
  await expect(titulo(page, 'Sorvetes da Ana')).toBeVisible();
  await expect(mudarNome(page)).toBeFocused();
});

for (const largura of [320, 1280]) {
  test(`toque duplo em "Mudar nome", "Alterar" ou "Cancelar convite" abre a folha e ela fica aberta (${largura} px)`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 800 });
    const { e } = await anaOrganiza(page);
    await convidarDireto(e, 'caio@teste.com');
    const janela = page.getByRole('dialog');
    for (const nome of ['Mudar meu nome', 'Mudar nome da empresa', 'Alterar Bia', 'Cancelar convite de caio@teste.com']) {
      await botao(page, nome).dblclick();
      await expect(janela, nome).toBeVisible();
      await page.waitForTimeout(600); // passado o meio segundo, o toque no fundo volta a fechar
      await expect(janela, nome).toBeVisible();
      await page.mouse.click(5, 5);
      await expect(janela, nome).toBeHidden();
      await page.waitForTimeout(600);
    }
  });
}

for (const largura of [320, 1280]) {
  test(`toque duplo em "Remover da empresa" ou "Convidar" organizador só abre a pergunta (${largura} px)`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 800 });
    const { e } = await anaOrganiza(page);
    const janela = page.getByRole('dialog');
    await botao(page, 'Alterar Bia').click();
    await page.waitForTimeout(600);
    await botao(page, 'Remover da empresa').dblclick();
    await expect(janela.getByText(/^Remover Bia\?/)).toBeVisible();
    await page.waitForTimeout(600);
    await botao(page, 'Cancelar').dblclick();
    await expect(botao(page, 'Tornar organizador')).toBeVisible();
    await page.waitForTimeout(600);
    await botao(page, 'Fechar').click();
    await page.waitForTimeout(600);
    await campoEmail(page).fill('caio@teste.com');
    await page.getByRole('checkbox', { name: /^Organizador/ }).check();
    await botao(page, 'Convidar').dblclick();
    await expect(janela.getByText('Convidar caio@teste.com como organizador?')).toBeVisible();
    await page.waitForTimeout(600);
    await expect(janela).toBeVisible();
    await tudoEnviado(page);
    expect(await lerNoServidor(`${e}/membros/bia`)).toMatchObject({ organizador: false });
    expect(await lerNoServidor(`${e}/convites/caio@teste.com`)).toBeFalsy();
  });
}

test('convite que já saiu continua com o nome antigo; um novo leva o atual, e quem entra vê o nome de verdade', async ({ page, browser }) => {
  const { e } = await anaOrganiza(page);
  const [caio, davi] = [pessoa('Caio'), pessoa('Davi')];
  const convidar = async (email: string) => { await campoEmail(page).fill(email); await botao(page, 'Convidar').click(); };
  await convidar(caio.email);
  await respirar(page); // "Salvar" aparece onde estava "Convidar"
  await trocarNome(page, 'Sorvetes da Ana');
  await convidar(davi.email);
  await tudoEnviado(page);
  expect((await lerNoServidor(`${e}/convites/${davi.email}`))!.nomeEmpresa).toBe('Sorvetes da Ana');
  const doCaio = await outroAparelho(browser, caio);
  await expect(convitesNaTela(doCaio)).toHaveText('Quem convidou informou: Ana, de Teste');
  await botao(doCaio, 'Aceitar convite').click();
  await expect(titulo(doCaio, 'Sorvetes da Ana')).toBeVisible();
  await expect(doCaio.getByText(/^Você entrou em Sorvetes da Ana\./)).toBeVisible();
  await doCaio.context().close();
});

// ---------- Medidas ----------

const COMPRIDO = 'Maria Aparecida do Nascimento Albuquerque-Vasconcelos';
const EMPRESA = 'Distribuidora Interestadual de Sorvetes Artesanais Supercalifragilisticos';
for (const letra of ['do aparelho', 'larga'] as const) for (const [largura, fonte] of [[360, 16], [320, 16], [320, 32]] as const) {
  test(`tudo cabe com nomes compridos: letra ${letra}, ${largura}px, tamanho ${fonte}px`, async ({ page, context }) => {
    const eu = { ...pessoa('Maria'), nome: COMPRIDO, email: `${'maria.aparecida.do.nascimento'.repeat(2)}${crypto.randomUUID().slice(0, 6)}@empresa-de-sorvetes-com-nome-comprido.com.br` };
    const e = await montarEmpresa(EMPRESA, [olga, { uid: 'bia', nome: COMPRIDO.replaceAll(' ', ''), email: eu.email.replace('maria', 'joana'), organizador: true }]);
    await convidarDireto(e, eu.email, { organizador: true, nomeEmpresa: EMPRESA, convidadoPorNome: COMPRIDO.replaceAll(' ', '') });
    await page.setViewportSize({ width: largura, height: 740 });
    // Igual a mudar o tamanho da letra nas configurações do navegador.
    await (await context.newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: fonte } });
    await page.goto('/equipe');
    await usarLetra(page, letra);
    const medir = async (menos = '') => expect((await defeitos(page)).filter((d) => d !== 'a lista não apareceu' && d !== menos)).toEqual([]);

    await entrarComo(page, eu);
    await expect(convitesNaTela(page)).toBeVisible();
    await medir();
    await botao(page, 'Esconder convite').click();
    await expect(mostrarEscondidos(page)).toBeVisible();
    await medir();
    await mostrarEscondidos(page).click();
    await expect(convitesNaTela(page)).toBeVisible();
    await botao(page, 'Criar empresa').click();
    await expect(page.getByText('Digite o nome da empresa.')).toBeVisible();
    await medir();
    await botao(page, 'Aceitar convite').click();
    await expect(pessoas(page).getByRole('listitem')).toHaveCount(3);
    await medir();

    await botao(page, 'Convidar').click();
    await expect(page.getByText('Digite um e-mail completo')).toBeVisible();
    await medir();
    await campoEmail(page).fill(`outra.${eu.email}`);
    await botao(page, 'Convidar').click();
    await expect(convidados(page)).toBeVisible();
    await medir();
    await campoEmail(page).fill(`mais.${eu.email}`);
    await page.getByRole('checkbox', { name: /Organizador/ }).check();
    await botao(page, 'Convidar').click();
    await expect(botao(page, 'Convidar como organizador')).toBeVisible();
    await medir('cortado: INPUT ""'); // o e-mail digitado, atrás da folha, rola dentro do campo como em qualquer outro
    await respirar(page);
    await botao(page, 'Convidar como organizador').click();
    await expect(convidados(page).getByRole('listitem')).toHaveCount(2);
    await respirar(page);
    await cancelar(page, `outra.${eu.email}`).click();
    await expect(botao(page, 'Manter convite')).toBeVisible();
    await medir();
    // Entrou um instante antes: o aviso traz o botão com o nome comprido.
    await semRegras((b) => setDoc(doc(b, `${e}/membros/outra`), { uid: 'outra', nome: `X${COMPRIDO.replaceAll(' ', '')}`, email: `outra.${eu.email}`, fotoUrl: '', organizador: false, avisos: {} }));
    await expect(folhaCancelar(page)).toBeHidden(); // já é da casa: não há mais o que cancelar
    await respirar(page);
    await cancelar(page, `mais.${eu.email}`).click();
    await respirar(page);
    await botao(page, 'Cancelar convite').click();
    await expect(page.getByText(/foi cancelado/)).toBeVisible();
    await medir();
    await semRegras((b) => setDoc(doc(b, `${e}/membros/mais`), { uid: 'mais', nome: `Y${COMPRIDO.replaceAll(' ', '')}`, email: `mais.${eu.email}`, fotoUrl: '', organizador: false, avisos: {} }));
    await expect(page.getByRole('button', { name: /^Remover Y/ })).toBeVisible();
    await medir();
    // O servidor tinha dito "cancelado"; a pergunta de sair vale pelo que está na tela agora.
    await botao(page, 'Sair').click();
    await expect(perguntaSair(page)).toContainText(`mais.${eu.email} já entrou`);
    await medir();
    await respirar(page);
    await botao(page, 'Continuar aqui').click();
    await respirar(page);
    await botao(page, 'Entendi').click();
    await respirar(page);
    await page.getByRole('button', { name: /^Alterar Maria/ }).click();
    await expect(botao(page, 'Remover da empresa')).toBeVisible();
    await medir();
    await respirar(page);
    await botao(page, 'Remover da empresa').click();
    await expect(botao(page, 'Cancelar')).toBeVisible();
    await medir();
    await respirar(page);
    await botao(page, 'Cancelar').click();
    await page.keyboard.press('Escape');

    await botao(page, 'Mudar nome da empresa').click();
    await campoNome(page).fill(EMPRESA.replaceAll(' ', ''));
    await semRegras((b) => updateDoc(doc(b, e), { nome: `${EMPRESA} 3` }));
    await expect(page.getByText(/^O nome mudou para/)).toBeVisible();
    await medir('cortado: INPUT ""'); // o nome comprido rola dentro do campo
    await respirar(page); // o aviso que acabou de surgir empurrou o botão
    await botao(page, 'Salvar').click();
    await expect(page.getByRole('heading', { name: EMPRESA.replaceAll(' ', '') })).toBeVisible();
    await medir();

    await respirar(page);
    await botao(page, 'Mudar meu nome').click();
    await page.getByRole('textbox', { name: 'Seu nome' }).fill('');
    await respirar(page);
    await botao(page, 'Salvar').click();
    await expect(page.getByText('Digite o nome que a equipe vê.')).toBeVisible();
    await medir();
    await page.keyboard.press('Escape');

    await montarEmpresa(`${EMPRESA} 2`, [olga, { uid: await uidDe(page), nome: COMPRIDO, email: eu.email }]);
    await expect(page.getByRole('combobox', { name: 'Empresa' })).toBeVisible();
    await medir();
  });
}

test('o convite some do grupo de todas as empresas quando a pessoa é removida', async ({ page }) => {
  // Confere no servidor que não sobrou convite por onde a pessoa removida pudesse voltar, nem em outra grafia do e-mail.
  await abrir(page, pessoa('Ana'));
  const e = await criarEmpresa(page, 'Sorvetes Teste');
  const bia = pessoa('Bia').email;
  await semRegras((b) => setDoc(doc(b, `${e}/membros/bia`), { uid: 'bia', nome: 'Bia', email: bia.toUpperCase(), fotoUrl: '', organizador: false, avisos: {} }));
  await convidarDireto(e, bia);
  await expect(linha(page, 'Bia')).toBeVisible();
  await expect(convidados(page)).toBeHidden();
  await botao(page, 'Alterar Bia').click();
  await respirar(page);
  await botao(page, 'Remover da empresa').click();
  await respirar(page);
  await botao(page, 'Remover').click();
  await expect.poll(() => lerNoServidor(`${e}/membros/bia`)).toBeUndefined();
  expect(await semRegras(async (b) => (await getDocs(query(collectionGroup(b, 'convites'), where('email', '==', bia)))).size)).toBe(0);
});
