// Espaços, listas e campos no navegador. O emulador daqui não roda as Cloud Functions: o que o servidor faria
// (tirar uma referência, liberar leitura) é gravado direto no banco pelo teste.
import { expect, test, type Page } from '@playwright/test';
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc, writeBatch, type DocumentData } from 'firebase/firestore';
import { entrarComo, semRegras, uidDe, type Pessoa } from './apoio';


/** Conta nova a cada teste: a mesma pessoa em dois testes levaria a empresa de um para o outro. */
function pessoa(nome: string): Pessoa {
  const sub = `${nome.toLowerCase()}${crypto.randomUUID().slice(0, 8)}`;
  return { sub, nome, email: `${sub}@teste.com` };
}
const botao = (page: Page, nome: string | RegExp) => page.getByRole('button', { name: nome, exact: true });
const elo = (page: Page, nome: string | RegExp) => page.getByRole('link', { name: nome, exact: true });
const titulo = (page: Page, nome: string) => page.getByRole('heading', { name: nome, exact: true });
const campos = (page: Page) => page.getByRole('list', { name: 'Campos', exact: true });
const nomeLista = (page: Page) => page.getByRole('textbox', { name: 'Nome da lista' });
const MODELOS = ['Pedido de loja', 'Compras', 'Manutenção', 'Pedido de cliente'];

async function semInternet(page: Page, sem: boolean) {
  await page.context().setOffline(sem);
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(!sem);
}
async function abrir(page: Page, quem: Pessoa) {
  await page.goto('/');
  await entrarComo(page, quem);
  return uidDe(page);
}
const tudoEnviado = (page: Page) => expect.poll(() => page.evaluate(() => Object.entries(localStorage)
  .filter(([chave, op]) => chave.startsWith('smartlist:pendente:') && !JSON.parse(op).recusada).length), { timeout: 20_000 }).toBe(0);
const ler = (caminho: string) => semRegras(async (b) => (await getDoc(doc(b, caminho))).data());
const mudar = (caminho: string, dados: DocumentData) => semRegras((b) => updateDoc(doc(b, caminho), dados));

const membro = (uid: string, nome: string, organizador = false) => ({ uid, nome, email: `${uid.toLowerCase()}@teste.com`, fotoUrl: '', organizador, avisos: {} });
const TEXTO = { id: 'produto', nome: 'Produto', tipo: 'texto' };
const PEDIDO = [TEXTO, { id: 'tipo', nome: 'Tipo', tipo: 'escolha', opcoes: [] }, { id: 'subtipo', nome: 'Subtipo', tipo: 'escolha', opcoes: [] },
  { id: 'quantidade', nome: 'Quantidade', tipo: 'quantidade' }];
const lista = (uids: string[], mais: DocumentData = {}) => ({
  nome: 'Pedido da semana', espacoId: 's1', campos: PEDIDO, agrupamento: [{ campoId: 'tipo' }, { campoId: 'subtipo' }], temQuantidade: true,
  unidades: ['unidade', 'caixa A'], papeis: Object.fromEntries(uids.map((u) => [u, 'editor'])), papeisEspaco: {}, leitores: uids, leitoresRef: [],
  referencias: [], estruturaPor: 'olga', duplicadaDe: null, arquivada: false, concluidaEm: null, criadoPor: 'olga', criadoEm: serverTimestamp(), ...mais,
});
const espaco = (nome: string, mais: DocumentData = {}) => ({ nome, ordem: 1, papeis: {}, criadores: [], arquivado: false, ...mais });

/** Empresa montada direto no banco. `docs`: o que mais houver, com o caminho a partir da empresa. */
async function montar(membros: ReturnType<typeof membro>[], docs: Record<string, DocumentData> = {}, nome = 'Sorvetes Teste'): Promise<string> {
  const e = `empresas/m${crypto.randomUUID().slice(0, 12)}`;
  await semRegras(async (b) => {
    const lote = writeBatch(b);
    lote.set(doc(b, e), { nome, criadoPor: 'olga', criadoEm: serverTimestamp() });
    for (const m of [membro('olga', 'Olga', true), ...membros]) lote.set(doc(b, `${e}/membros/${m.uid}`), m);
    for (const [caminho, dados] of Object.entries(docs)) lote.set(doc(b, `${e}/${caminho}`), dados);
    await lote.commit();
  });
  return e;
}

/** Anota se um texto chega a aparecer, mesmo por um instante. */
const vigiarTexto = (page: Page, texto: string) => page.evaluate((t) => {
  sessionStorage.removeItem('piscou');
  new MutationObserver(() => { if (document.body.textContent!.includes(t)) sessionStorage.setItem('piscou', 'sim'); })
    .observe(document, { childList: true, subtree: true, characterData: true });
}, texto);
const piscou = (page: Page) => page.evaluate(() => sessionStorage.getItem('piscou'));

// ---------- Início e criação ----------

test('empresa nova mostra os 4 modelos; "Pedido de loja" abre a lista pronta, e voltar mostra a lista no início', async ({ page }) => {
  await page.goto('/');
  await entrarComo(page, pessoa('Ana'));
  await page.getByRole('textbox', { name: 'Nome da empresa' }).fill('Sorvetes Teste');
  await botao(page, 'Criar empresa').click();
  const modelos = page.getByRole('list', { name: 'Crie a primeira lista' });
  for (const m of MODELOS) await expect(modelos.getByRole('link', { name: m })).toBeVisible();

  // Um toque no modelo e a confirmação do nome.
  await modelos.getByRole('link', { name: 'Pedido de loja' }).click();
  await expect(titulo(page, 'Nova lista')).toBeFocused();
  await expect(nomeLista(page)).toHaveValue('Pedido de loja');
  await botao(page, 'Criar lista').click();

  await expect(titulo(page, 'Pedido de loja')).toBeFocused();
  for (const c of ['Produto', 'Tipo', 'Subtipo', 'Quantidade']) await expect(campos(page).getByRole('listitem').filter({ hasText: c }).first()).toBeVisible();
  await expect(page.getByText('Os itens ainda não estão disponíveis no app.')).toBeVisible();
  await expect(page.getByText('Agrupada por Tipo e Subtipo')).toBeVisible();

  await page.goBack(); // o "voltar" do Android
  await expect(titulo(page, 'Sorvetes Teste')).toBeVisible();
  await expect(titulo(page, 'Geral')).toBeVisible(); // o espaço foi criado junto
  await expect(elo(page, 'Pedido de loja')).toBeFocused();
  await expect(modelos).toBeHidden();
  await tudoEnviado(page);
  await expect(page.getByText(/não foi aceita/)).toBeHidden();
});

test('organizadora cria espaço e lista dentro dele; nome vazio é recusado e o foco vai ao campo', async ({ page }) => {
  const uid = await abrir(page, pessoa('Ana'));
  const e = await montar([membro(uid, 'Ana', true)], { 'espacos/s1': espaco('Fábrica') });
  await botao(page, 'Criar espaço').click();
  const nome = page.getByRole('textbox', { name: 'Nome do espaço' });
  await expect(nome).toBeFocused();
  await botao(page, 'Criar').click();
  await expect(page.getByText('Digite o nome do espaço.')).toBeVisible();
  await expect(nome).toBeFocused();
  await nome.fill('Loja A');
  await nome.press('Enter');
  await expect(titulo(page, 'Loja A')).toBeVisible();

  await elo(page, 'Criar lista em Loja A').click();
  await page.getByRole('list', { name: 'Escolha um modelo' }).getByRole('button', { name: 'Lista vazia' }).click();
  await nomeLista(page).fill('   ');
  await botao(page, 'Criar lista').click();
  await expect(page.getByText('Digite o nome da lista.')).toBeVisible();
  await expect(nomeLista(page)).toBeFocused();
  await nomeLista(page).fill('  Recados ');
  await botao(page, 'Criar lista').click();
  await expect(titulo(page, 'Recados')).toBeVisible();
  await tudoEnviado(page);
  const id = page.url().split('/').at(-1);
  const gravada = await ler(`${e}/listas/${id}`);
  expect(gravada).toMatchObject({ nome: 'Recados', leitores: [uid] });
  expect(await ler(`${e}/espacos/${gravada!.espacoId}`)).toMatchObject({ nome: 'Loja A', ordem: 2 });
});

test('quem não tem acesso não vê a lista nem o espaço sem listas; com acesso, os dois aparecem', async ({ page }) => {
  const uid = await abrir(page, pessoa('Bia'));
  const e = await montar([membro(uid, 'Bia')], {
    'espacos/s1': espaco('Fábrica'), 'espacos/s2': espaco('Compras', { ordem: 2 }), 'listas/l1': lista([]), 'listas/l2': lista([], { nome: 'Insumos', espacoId: 's2' }),
  });
  await expect(page.getByText('Nenhuma lista foi liberada para você ainda.')).toBeVisible();
  for (const nome of ['Fábrica', 'Compras', 'Pedido da semana', 'Insumos']) await expect(page.getByText(nome, { exact: true })).toBeHidden();
  await expect(botao(page, 'Criar espaço')).toBeHidden();
  await expect(page.getByRole('link', { name: /^Criar lista/ })).toHaveCount(0);
  await mudar(`${e}/listas/l1`, { papeis: { [uid]: 'leitor' }, leitores: [uid] });
  await expect(titulo(page, 'Fábrica')).toBeVisible();
  await expect(elo(page, 'Pedido da semana')).toBeVisible();
  await expect(titulo(page, 'Compras')).toBeHidden();
});

test('quem pode criar vê só o espaço liberado; arquivado, o espaço esconde "criar lista" e continua com as listas', async ({ page }) => {
  const uid = await abrir(page, pessoa('Caio'));
  const e = await montar([membro(uid, 'Caio')], { 'espacos/s1': espaco('Loja A', { criadores: [uid] }), 'espacos/s2': espaco('Fábrica', { ordem: 2 }) });
  await elo(page, 'Criar lista em Loja A').click();
  await page.getByRole('button', { name: 'Compras' }).click();
  await botao(page, 'Criar lista').click();
  await expect(titulo(page, 'Compras')).toBeVisible();
  await tudoEnviado(page);
  await expect(page.getByText(/não foi aceita/)).toBeHidden();
  await botao(page, 'Voltar').click();
  await expect(titulo(page, 'Fábrica')).toBeHidden();
  await mudar(`${e}/espacos/s1`, { arquivado: true });
  await expect(page.getByText('Arquivado', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Criar lista/ })).toHaveCount(0);
  await expect(elo(page, 'Compras')).toBeVisible();
});

test('lista criada sem internet continua depois de recarregar e é aceita quando a internet volta', async ({ page }) => {
  const uid = await abrir(page, pessoa('Ana'));
  const e = await montar([membro(uid, 'Ana', true)]);
  await expect(elo(page, /^Pedido de loja/)).toBeVisible();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload(); // agora o app abre pela cópia guardada
  await expect(elo(page, /^Pedido de loja/)).toBeVisible();
  await semInternet(page, true);
  await elo(page, /^Pedido de loja/).click();
  await nomeLista(page).fill('Pedido Loja A');
  await botao(page, 'Criar lista').click();
  await expect(titulo(page, 'Pedido Loja A')).toBeVisible();
  await page.reload();
  await expect(titulo(page, 'Pedido Loja A')).toBeVisible();
  await botao(page, 'Voltar').click(); // aberta direto pelo endereço, volta ao início do mesmo jeito
  await expect(elo(page, 'Pedido Loja A')).toBeVisible();
  await semInternet(page, false);
  await tudoEnviado(page);
  await expect(page.getByText(/não foi aceita/)).toBeHidden();
  const id = (await elo(page, 'Pedido Loja A').getAttribute('href'))!.split('/').at(-1);
  await expect.poll(() => ler(`${e}/listas/${id}`)).toMatchObject({ nome: 'Pedido Loja A' });
});

// ---------- Perder o acesso, trocar de empresa e de conta ----------

test('perde o acesso com a lista aberta: o conteúdo sai e a tela explica; o servidor recusar a criação também é dito', async ({ page }) => {
  const uid = await abrir(page, pessoa('Bia'));
  const e = await montar([membro(uid, 'Bia')], { 'espacos/s1': espaco('Fábrica', { criadores: [uid] }), 'listas/l1': lista([uid]) });
  await elo(page, 'Pedido da semana').click();
  await expect(campos(page)).toBeVisible();
  await mudar(`${e}/listas/l1`, { papeis: {}, leitores: [] });
  await expect(page.getByText('Você não tem mais acesso a esta lista.')).toBeVisible();
  await expect(campos(page)).toBeHidden();
  await expect(page.getByText('Pedido da semana')).toBeHidden();
  await botao(page, 'Voltar').click();
  await expect(page.locator('#titulo')).toBeFocused(); // a lista de onde ela veio não está mais lá

  await elo(page, 'Criar lista em Fábrica').click();
  await page.getByRole('button', { name: 'Compras' }).click();
  await semInternet(page, true);
  await botao(page, 'Criar lista').click();
  await expect(titulo(page, 'Compras')).toBeVisible();
  await mudar(`${e}/espacos/s1`, { criadores: [] });
  await semInternet(page, false);
  await expect(page.getByText('1 alteração não foi aceita: Criação da lista Compras')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Esta lista não foi criada.')).toBeVisible();
});

test('trocar de empresa sai da lista aberta e não mostra nada da outra', async ({ page }) => {
  const uid = await abrir(page, pessoa('Ana'));
  const eu = membro(uid, 'Ana', true);
  await montar([eu], { 'espacos/s1': espaco('Fábrica'), 'listas/l1': lista([]) }, 'Sorvetes Um');
  await montar([eu], { 'espacos/s1': espaco('Cozinha'), 'listas/l1': lista([], { nome: 'Receitas' }) }, 'Sorvetes Dois');
  const empresa = page.getByRole('combobox', { name: 'Empresa' });
  await empresa.selectOption({ label: 'Sorvetes Um' });
  await expect(elo(page, 'Pedido da semana')).toBeVisible();
  await empresa.selectOption({ label: 'Sorvetes Dois' });
  await expect(titulo(page, 'Sorvetes Dois')).toBeVisible();
  await vigiarTexto(page, 'Pedido da semana');
  await expect(elo(page, 'Receitas')).toBeVisible();
  await expect(titulo(page, 'Fábrica')).toBeHidden();
  expect(await piscou(page)).toBeNull();
});

test('no mesmo aparelho, Bia não vê as listas da Ana nem volta à tela em que ela estava', async ({ page }) => {
  const uid = await abrir(page, pessoa('Ana'));
  await montar([membro(uid, 'Ana', true)], { 'espacos/s1': espaco('Fábrica'), 'listas/l1': lista([]) });
  await elo(page, 'Pedido da semana').click();
  await expect(campos(page)).toBeVisible();
  await page.goBack();
  await botao(page, 'Sair').click();
  await expect(botao(page, 'Entrar com Google')).toBeVisible();
  await vigiarTexto(page, 'Pedido da semana');
  await entrarComo(page, pessoa('Bia'));
  await expect(botao(page, 'Criar empresa')).toBeVisible();
  expect(await piscou(page)).toBeNull();
});

test('duas abas: Bia é removida e volta; as listas saem das duas e voltam sem recarregar', async ({ page, context }) => {
  test.setTimeout(90_000);
  const bia = pessoa('Bia');
  const uid = await abrir(page, bia);
  const e = await montar([membro(uid, 'Bia')], { 'espacos/s1': espaco('Fábrica'), 'listas/l1': lista([uid]) });
  const outra = await context.newPage();
  await outra.goto('/');
  for (const aba of [page, outra]) await expect(elo(aba, 'Pedido da semana')).toBeVisible();
  await semRegras(async (b) => { await deleteDoc(doc(b, `${e}/membros/${uid}`)); await updateDoc(doc(b, `${e}/listas/l1`), { papeis: {}, leitores: [] }); });
  for (const aba of [page, outra]) await expect(elo(aba, 'Pedido da semana')).toBeHidden({ timeout: 15_000 });
  await semRegras(async (b) => {
    await updateDoc(doc(b, `${e}/listas/l1`), { papeis: { [uid]: 'editor' }, leitores: [uid] });
    await setDoc(doc(b, `${e}/membros/${uid}`), membro(uid, 'Bia'));
  });
  for (const aba of [page, outra]) await expect(elo(aba, 'Pedido da semana')).toBeVisible({ timeout: 40_000 });
  // Muda o nome: as duas continuam recebendo novidade, não só a cópia guardada.
  await mudar(`${e}/listas/l1`, { nome: 'Pedido novo' });
  for (const aba of [page, outra]) await expect(elo(aba, 'Pedido novo')).toBeVisible({ timeout: 40_000 });
});
