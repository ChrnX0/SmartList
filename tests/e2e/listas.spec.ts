// Espaços, listas e campos no navegador. O emulador daqui não roda as Cloud Functions: o que o servidor faria
// (tirar uma referência, liberar leitura) é gravado direto no banco pelo teste.
import { expect, test, type Page } from '@playwright/test';
import { deleteDoc, doc, setDoc, updateDoc, type DocumentData } from 'firebase/firestore';
import type { Campo } from '../../src/dominio/tipos';
import {
  abrir, abrirMenu, botao, camposDe, elo, entrarComo, espaco, itemDe, ler, lista, membro, montar, mudar, PEDIDO, pessoa, semInternet, semRegras, TEXTO, titulo, tudoEnviado,
} from './apoio';
import { defeitos, usarLetra } from './medidas';

const campos = (page: Page) => page.getByRole('list', { name: 'Campos', exact: true });
const nomeLista = (page: Page) => page.getByRole('textbox', { name: 'Nome da lista' });
const morango = (page: Page) => page.getByRole('listitem', { name: 'Morango' });
const MORANGO = { 'listas/l1/itens/i1': itemDe('olga', { produto: 'Morango' }) };
const MODELOS = ['Pedido de loja', 'Compras', 'Manutenção', 'Pedido de cliente'];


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
  await expect(page.getByText(/^Esta lista ainda não tem itens\. Toque em Novo item/)).toBeVisible();
  await abrirMenu(page);
  await elo(page, 'Editar campos').click();
  for (const c of ['Produto', 'Tipo', 'Subtipo', 'Quantidade']) await expect(campos(page).getByRole('listitem').filter({ hasText: c }).first()).toBeVisible();
  expect(await nomesDosGrupos(page)).toEqual(['Tipo', 'Subtipo']);

  await page.goBack(); // o "voltar" do Android
  await expect(titulo(page, 'Pedido de loja')).toBeVisible();
  await page.goBack();
  await expect(titulo(page, 'Sorvetes Teste')).toBeVisible();
  await expect(titulo(page, 'Geral')).toBeVisible(); // o espaço foi criado junto
  await expect(elo(page, 'Pedido de loja')).toBeFocused();
  await expect(modelos).toBeHidden();
  await tudoEnviado(page);
  await expect(page.getByText(/não foi aceita/)).toBeHidden();
});

test('"Criar espaço" espera os espaços chegarem: antes disso, o novo repetiria a ordem de outro', async ({ page }) => {
  const uid = await abrir(page, pessoa('Ana'));
  await page.evaluate(() => {
    sessionStorage.removeItem('juntos');
    new MutationObserver(() => {
      const texto = document.body.textContent!;
      if (texto.includes('Carregando as listas') && texto.includes('Criar espaço')) sessionStorage.setItem('juntos', 'sim');
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
  await montar([membro(uid, 'Ana', true)], { 'espacos/s1': espaco('Fábrica') });
  await expect(botao(page, 'Criar espaço')).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('juntos'))).toBeNull();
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
  await nome.fill('\u200B'); // um caractere que ninguém vê também não é nome
  await expect(page.getByText('Digite o nome do espaço.')).toBeHidden();
  await botao(page, 'Criar').click();
  await expect(page.getByText('Digite o nome do espaço.')).toBeVisible();
  await nome.fill('Loja A');
  await nome.press('Enter');
  await expect(titulo(page, 'Loja A')).toBeVisible();

  await elo(page, 'Criar lista em Loja A').click();
  await page.getByRole('list', { name: 'Escolha um modelo' }).getByRole('button', { name: 'Lista vazia' }).click();
  await nomeLista(page).fill(' \u200B ');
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
  // Quem só lê vê os itens, mas não muda nada, nem indo direto ao endereço.
  await semRegras((b) => setDoc(doc(b, `${e}/listas/l1/itens/i1`), itemDe('olga', { produto: 'Morango' })));
  await elo(page, 'Pedido da semana').click();
  await expect(morango(page)).toBeVisible();
  await expect(botao(page, 'Novo item')).toBeHidden();
  await abrirMenu(page);
  await expect(elo(page, 'Editar campos')).toBeHidden();
  await page.goto('/lista/l1/campos');
  await expect(page.getByText('Só quem organiza a empresa muda os campos.')).toBeVisible();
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
  const e = await montar([membro(uid, 'Bia')], { 'espacos/s1': espaco('Fábrica', { criadores: [uid] }), 'listas/l1': lista([uid]), ...MORANGO });
  await elo(page, 'Pedido da semana').click();
  await expect(morango(page)).toBeVisible();
  await mudar(`${e}/listas/l1`, { papeis: {}, leitores: [] });
  await expect(page.getByText('Você não tem mais acesso a esta lista.')).toBeVisible();
  await expect(morango(page)).toBeHidden();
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
  const dois = await montar([eu], { 'espacos/s1': espaco('Cozinha'), 'listas/l1': lista([], { nome: 'Receitas' }), ...MORANGO }, 'Sorvetes Dois');
  const empresa = page.getByRole('combobox', { name: 'Empresa' });
  await empresa.selectOption({ label: 'Sorvetes Um' });
  await expect(elo(page, 'Pedido da semana')).toBeVisible();
  await empresa.selectOption({ label: 'Sorvetes Dois' });
  await expect(titulo(page, 'Sorvetes Dois')).toBeVisible();
  await vigiarTexto(page, 'Pedido da semana');
  await expect(elo(page, 'Receitas')).toBeVisible();
  await expect(titulo(page, 'Fábrica')).toBeHidden();
  expect(await piscou(page)).toBeNull();

  // Com a lista aberta: sai da empresa por outro aparelho, e a outra abre no início.
  await elo(page, 'Receitas').click();
  await expect(morango(page)).toBeVisible();
  await semRegras((b) => deleteDoc(doc(b, `${dois}/membros/${uid}`)));
  await expect(elo(page, 'Pedido da semana')).toBeVisible({ timeout: 15_000 });
  expect(new URL(page.url()).pathname).toBe('/');
});

/** As buscas de itens da lista l1, pelo que o app manda ao servidor: quantas já pediu e quais continuam ligadas. */
function escutasDeItens(page: Page) {
  const vistas = { pedidas: 0, ligadas: new Set<number>() };
  page.on('request', (r) => {
    if (!r.url().includes('/Listen/channel')) return;
    for (const [nome, valor] of new URLSearchParams(r.postData() ?? '')) {
      if (!nome.endsWith('___data__')) continue;
      const { addTarget, removeTarget } = JSON.parse(valor);
      if (removeTarget) vistas.ligadas.delete(removeTarget);
      if (!addTarget?.query?.parent.endsWith('/listas/l1') || addTarget.query.structuredQuery.from[0].collectionId !== 'itens') continue;
      vistas.pedidas++;
      vistas.ligadas.add(addTarget.targetId);
    }
  });
  return vistas;
}

test('sair da lista e voltar aproveita as buscas; trocar de empresa logo depois de sair as desliga', async ({ page }) => {
  const escutas = escutasDeItens(page);
  const uid = await abrir(page, pessoa('Ana'));
  const eu = membro(uid, 'Ana', true);
  await montar([eu], { 'espacos/s1': espaco('Cozinha') }, 'Sorvetes Dois');
  await montar([eu], { 'espacos/s1': espaco('Fábrica'), 'listas/l1': lista([]), ...MORANGO }, 'Sorvetes Um');
  const empresa = page.getByRole('combobox', { name: 'Empresa' });
  await empresa.selectOption({ label: 'Sorvetes Um' });
  for (let vez = 0; vez < 3; vez++) {
    await elo(page, 'Pedido da semana').click();
    await expect(morango(page)).toBeVisible();
    await expect.poll(() => escutas.ligadas.size).toBe(2);
    await page.goBack();
    await expect(elo(page, 'Pedido da semana')).toBeVisible();
  }
  expect(escutas.pedidas).toBe(2);
  await empresa.selectOption({ label: 'Sorvetes Dois' });
  await expect.poll(() => escutas.ligadas.size).toBe(0);
});

for (const [como, perder] of [
  ['a sessão acaba', (page: Page) => page.evaluate(() => window.bancada!.derrubarSessao())],
  ['a pessoa perde o acesso', async (page: Page, e: string) => {
    await mudar(`${e}/listas/l1`, { papeis: {}, leitores: [] });
    await expect(elo(page, 'Pedido da semana')).toBeHidden();
    // O emulador só confere de novo quem já está ouvindo quando a ligação volta.
    const recusada = page.waitForEvent('console', (m) => m.type() === 'error' && m.text().startsWith('FirebaseError'));
    await semInternet(page, true);
    await semInternet(page, false);
    await recusada;
  }],
] as const) {
  test(`${como} logo depois de sair da lista: as buscas dela não insistem`, async ({ page }) => {
    const escutas = escutasDeItens(page);
    const uid = await abrir(page, pessoa('Bia'));
    const e = await montar([membro(uid, 'Bia')], { 'espacos/s1': espaco('Fábrica'), 'listas/l1': lista([uid]), ...MORANGO });
    await elo(page, 'Pedido da semana').click();
    await expect(morango(page)).toBeVisible();
    await expect.poll(() => escutas.pedidas).toBe(2);
    await page.goBack();
    await expect(elo(page, 'Pedido da semana')).toBeVisible();
    await perder(page, e);
    await expect(elo(page, 'Pedido da semana')).toBeHidden();
    await page.waitForTimeout(2000); // o que já estava a caminho
    const antes = escutas.pedidas;
    await page.waitForTimeout(12_000); // uma busca recusada e ainda viva perguntaria de novo em 10 segundos
    expect(escutas.pedidas).toBe(antes);
  });
}

test('no mesmo aparelho, Bia não vê as listas da Ana nem volta à tela em que ela estava', async ({ page }) => {
  const uid = await abrir(page, pessoa('Ana'));
  await montar([membro(uid, 'Ana', true)], { 'espacos/s1': espaco('Fábrica'), 'listas/l1': lista([]), ...MORANGO });
  await elo(page, 'Pedido da semana').click();
  await expect(morango(page)).toBeVisible();
  // A sessão acaba com a lista aberta, como quando a conta é desativada.
  await page.evaluate(() => window.bancada!.derrubarSessao());
  await expect(botao(page, 'Entrar com Google')).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/'); // já antes de alguém entrar: o endereço era o da lista da Ana
  await vigiarTexto(page, 'Pedido da semana');
  await entrarComo(page, pessoa('Bia'));
  await expect(botao(page, 'Criar empresa')).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/');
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

// ---------- Editor de campos ----------

const alterar = (page: Page, nome: string) => botao(page, `Alterar ${nome}`);
const nomesDosCampos = (page: Page) => campos(page).getByRole('listitem').evaluateAll((ls) => ls.map((l) => l.querySelector('span')!.firstChild!.textContent));
const removidos = (page: Page) => page.getByRole('list', { name: 'Campos removidos' });
const grupos = (page: Page) => page.getByRole('list', { name: 'Grupos' });
const nomesDosGrupos = (page: Page) => grupos(page).getByRole('listitem').evaluateAll((ls) => ls.map((l) => l.querySelector('span')!.textContent));
/** Do pedido para o editor de campos, para conferir o que foi salvo. */
async function verCampos(page: Page) {
  await abrirMenu(page);
  await elo(page, 'Editar campos').click();
  await expect(titulo(page, 'Campos de Pedido da semana')).toBeVisible();
}
const alerta = (page: Page, texto: string) => page.getByRole('alert').filter({ hasText: texto });

/** Ana organiza e está no editor de "Pedido da semana". */
async function abrirEditor(page: Page, docs: Record<string, DocumentData> = {}, mais: DocumentData = {}) {
  const uid = await abrir(page, pessoa('Ana'));
  const e = await montar([membro(uid, 'Ana', true)], { 'espacos/s1': espaco('Fábrica'), 'listas/l1': lista([uid], mais), ...docs });
  await elo(page, 'Pedido da semana').click();
  await abrirMenu(page);
  await elo(page, 'Editar campos').click();
  await expect(titulo(page, 'Campos de Pedido da semana')).toBeFocused();
  return { e, uid };
}

test('campo removido some da lista e volta em "Campos removidos" com os dados', async ({ page }) => {
  const { e } = await abrirEditor(page);
  const item = { valores: { produto: 'Morango', tipo: 'Picolé' }, pedida: 1000 };
  await semRegras((b) => setDoc(doc(b, `${e}/listas/l1/itens/i1`), item));
  await alterar(page, 'Tipo').click();
  await botao(page, 'Remover campo').click();
  await expect(removidos(page)).toContainText('Tipo');
  await expect(page.locator('#titulo')).toBeFocused();
  await botao(page, 'Salvar campos').click();
  await expect(titulo(page, 'Pedido da semana')).toBeVisible();
  await tudoEnviado(page);

  await verCampos(page);
  await expect(campos(page).getByRole('listitem')).toHaveCount(3);
  expect(await nomesDosGrupos(page)).toEqual(['Subtipo']);
  await botao(page, 'Trazer Tipo de volta').click();
  await expect(removidos(page)).toBeHidden();
  await botao(page, 'Salvar campos').click();
  await verCampos(page);
  await expect(campos(page).getByRole('listitem')).toHaveCount(4);
  await tudoEnviado(page);
  // O mesmo `id`: é por ele que o valor do item continua valendo.
  expect(await camposDe(`${e}/listas/l1`)).toEqual(PEDIDO);
  expect(await ler(`${e}/listas/l1/itens/i1`)).toEqual(item);
});

test('subir e descer campos e grupos pelo teclado, sem perder o foco', async ({ page }) => {
  const { e } = await abrirEditor(page);
  await botao(page, 'Descer Produto').focus();
  await page.keyboard.press('Enter');
  expect(await nomesDosCampos(page)).toEqual(['Tipo', 'Produto', 'Subtipo', 'Quantidade']);
  await expect(botao(page, 'Descer Produto')).toBeFocused();
  await expect(page.getByRole('status').filter({ hasText: 'Produto: lugar 2 de 4' })).toBeVisible();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter'); // já é o último: não faz nada
  expect(await nomesDosCampos(page)).toEqual(['Tipo', 'Subtipo', 'Quantidade', 'Produto']);
  await expect(botao(page, 'Descer Produto')).toBeFocused();
  await botao(page, 'Subir grupo Subtipo').click();
  await botao(page, 'Tirar grupo Tipo').click();
  await botao(page, 'Novo grupo').click();
  await botao(page, 'Produto').click();
  await expect(grupos(page).getByRole('listitem')).toHaveCount(2);
  await botao(page, 'Salvar campos').click();
  await verCampos(page);
  expect(await nomesDosGrupos(page)).toEqual(['Subtipo', 'Produto']);
  await tudoEnviado(page);
  const gravada = await ler(`${e}/listas/l1`);
  expect((await camposDe(`${e}/listas/l1`)).map((c) => c.id)).toEqual(['tipo', 'subtipo', 'quantidade', 'produto']);
  expect(gravada!.agrupamento).toEqual([{ campoId: 'subtipo' }, { campoId: 'produto' }]);
});

test('segundo campo de quantidade é recusado; nome, opções e unidades mudam, o tipo não', async ({ page }) => {
  const { e } = await abrirEditor(page);
  await botao(page, 'Novo campo').click();
  await botao(page, 'Incluir campo').click();
  await expect(alerta(page, 'Digite o nome do campo.')).toBeVisible();
  await page.getByRole('textbox', { name: 'Nome do campo' }).fill('Caixas');
  await page.getByRole('combobox', { name: 'Tipo' }).selectOption('Quantidade');
  await botao(page, 'Incluir campo').click();
  await expect(alerta(page, 'A lista já tem um campo de quantidade')).toBeVisible();
  await page.getByRole('combobox', { name: 'Tipo' }).selectOption('Data');
  await botao(page, 'Incluir campo').click();
  await expect(campos(page)).toContainText('Caixas');
  await alterar(page, 'Tipo').click();
  await expect(page.getByRole('combobox', { name: 'Tipo' })).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Nome do campo' }).fill('Linha');
  await page.getByRole('textbox', { name: 'Opções, uma em cada linha' }).fill('Picolé\n\n Massa \nPicolé');
  await botao(page, 'Pronto').click();
  await botao(page, 'Alterar unidades').click();
  await page.getByRole('textbox', { name: 'Unidades, uma em cada linha' }).fill('caixa\nkg');
  await botao(page, 'Pronto').click();
  await botao(page, 'Salvar campos').click();
  await verCampos(page);
  await expect(page.getByText('caixa e kg', { exact: true })).toBeVisible();
  await tudoEnviado(page);
  const gravados = await camposDe(`${e}/listas/l1`);
  expect(gravados[1]).toEqual({ id: 'tipo', nome: 'Linha', tipo: 'escolha', opcoes: ['Picolé', 'Massa'], ordem: 1 });
  expect(gravados[4]).toMatchObject({ nome: 'Caixas', tipo: 'data' });
});

test('lista sem quantidade nem grupos não mostra um bloco vazio', async ({ page }) => {
  const uid = await abrir(page, pessoa('Bia'));
  await montar([membro(uid, 'Bia')], { 'espacos/s1': espaco('Fábrica'), 'listas/l1': lista([uid], { campos: [TEXTO], agrupamento: [], temQuantidade: false }), ...MORANGO });
  await elo(page, 'Pedido da semana').click();
  await expect(page.getByRole('checkbox', { name: 'Concluir Morango' })).toBeVisible();
  expect(await page.locator('main div:not([role], [aria-live])').evaluateAll((ds) => ds.filter((d) => !d.textContent && !d.querySelector('button') && !d.closest('[inert]') && d.getClientRects().length > 0).map((d) => d.outerHTML))).toEqual([]);
});

const PRODUTOS = lista([], { nome: 'Produtos', temQuantidade: false, unidades: [], agrupamento: [],
  campos: [{ id: 'sabor', nome: 'Sabor', tipo: 'texto', ordem: 0 }, { id: 't', nome: 'Tipo', tipo: 'escolha', opcoes: [], ordem: 1 }, { id: 'st', nome: 'Subtipo', tipo: 'escolha', opcoes: [], ordem: 2 }] });

test('"Puxar produtos de outra lista" troca Produto por referência e agrupa por Tipo e Subtipo da lista escolhida', async ({ page }) => {
  const { e } = await abrirEditor(page, { 'listas/l2': PRODUTOS });
  await botao(page, 'Puxar produtos de outra lista').click();
  await botao(page, 'Produtos').click();
  await expect(campos(page)).toContainText('Itens da lista Produtos');
  await expect(grupos(page)).toContainText('Tipo, de Produtos');
  await expect(removidos(page).getByRole('listitem')).toHaveCount(3);
  await expect(botao(page, 'Puxar produtos de outra lista')).toBeHidden();
  await botao(page, 'Salvar campos').click();
  await verCampos(page);
  expect(await nomesDosGrupos(page)).toEqual(['Tipo, de Produtos', 'Subtipo, de Produtos']);
  await tudoEnviado(page);
  const gravada = (await ler(`${e}/listas/l1`))!;
  const novo = gravada.campos.find((c: { tipo: string }) => c.tipo === 'referencia');
  expect(novo).toMatchObject({ nome: 'Produto', listaRef: 'l2' });
  expect(gravada).toMatchObject({ referencias: ['l2'], agrupamento: [{ campoId: novo.id, campoRefId: 't' }, { campoId: novo.id, campoRefId: 'st' }] });
});

test('duas organizadoras editam ao mesmo tempo: o campo da outra aparece e nenhum se perde', async ({ page }) => {
  const { e } = await abrirEditor(page);
  await alterar(page, 'Produto').click();
  await page.getByRole('textbox', { name: 'Nome do campo' }).fill('Sabor');
  await botao(page, 'Pronto').click();
  await mudar(`${e}/listas/l1`, { campos: [...PEDIDO, { id: 'daOlga', nome: 'Prazo', tipo: 'data', ordem: 4 }], estruturaPor: 'olga' });
  await expect(campos(page)).toContainText('Prazo');
  await semInternet(page, true);
  await botao(page, 'Salvar campos').click();
  await expect(titulo(page, 'Pedido da semana')).toBeVisible();
  // Outra novidade da Olga, que este aparelho só vai ver depois de gravar.
  await mudar(`${e}/listas/l1`, { campos: [...PEDIDO, { id: 'daOlga', nome: 'Prazo', tipo: 'data', ordem: 4 }, { id: 'daOlga2', nome: 'Entrega', tipo: 'texto', ordem: 5 }] });
  await semInternet(page, false);
  await tudoEnviado(page);
  await verCampos(page);
  await expect(campos(page)).toContainText('Entrega');
  expect(await nomesDosCampos(page)).toEqual(expect.arrayContaining(['Sabor', 'Tipo', 'Subtipo', 'Quantidade', 'Prazo', 'Entrega']));
  await expect(campos(page).getByRole('listitem')).toHaveCount(6);
});

test('folha aberta e sem internet: a mudança da outra organizadora em outra coisa fica', async ({ page }) => {
  const { e } = await abrirEditor(page);
  const comTipo = (mais: Partial<Campo>) => ({ campos: PEDIDO.map((c) => (c.id === 'tipo' ? { ...c, ...mais } : c)) });
  await alterar(page, 'Tipo').click();
  await mudar(`${e}/listas/l1`, comTipo({ opcoes: ['Picolé', 'Massa'] }));
  await expect(page.getByRole('textbox', { name: 'Opções, uma em cada linha' })).toHaveValue('Picolé\nMassa');
  await page.getByRole('textbox', { name: 'Nome do campo' }).fill('Linha');
  await botao(page, 'Pronto').click();
  await semInternet(page, true);
  await botao(page, 'Salvar campos').click();
  await expect(titulo(page, 'Pedido da semana')).toBeVisible();
  // Este aparelho não vê: Olga renomeia outro campo e cria mais um.
  const { campos: agora } = comTipo({ opcoes: ['Picolé', 'Massa'] });
  await mudar(`${e}/listas/l1`, { campos: [...agora.map((c) => (c.id === 'quantidade' ? { ...c, nome: 'Qtd' } : c)), { id: 'daOlga', nome: 'Prazo', tipo: 'texto', ordem: 4 }] });
  await semInternet(page, false);
  await tudoEnviado(page);
  await verCampos(page);
  await expect.poll(() => nomesDosCampos(page)).toEqual(['Produto', 'Linha', 'Subtipo', 'Qtd', 'Prazo']);
  expect((await camposDe(`${e}/listas/l1`))[1]).toMatchObject({ nome: 'Linha', opcoes: ['Picolé', 'Massa'] });
});

test('app fechado com campos na fila: a mudança da outra em outro campo não vira aviso', async ({ page, context }) => {
  test.setTimeout(60_000);
  const { e } = await abrirEditor(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await alterar(page, 'Produto').click();
  await page.getByRole('textbox', { name: 'Nome do campo' }).fill('Sabor');
  await botao(page, 'Pronto').click();
  await semInternet(page, true);
  await botao(page, 'Salvar campos').click();
  await expect(titulo(page, 'Pedido da semana')).toBeVisible();
  await page.close();
  await mudar(`${e}/listas/l1`, { campos: [...PEDIDO, { id: 'daOlga', nome: 'Prazo', tipo: 'data', ordem: 4 }] });
  await context.setOffline(false);
  const nova = await context.newPage();
  await nova.goto('/');
  await tudoEnviado(nova);
  await expect(elo(nova, 'Pedido da semana')).toBeVisible();
  await expect(nova.getByText(/aceita/)).toBeHidden();
  expect((await camposDe(`${e}/listas/l1`)).map((c) => c.nome)).toEqual(expect.arrayContaining(['Sabor', 'Prazo']));
});

test('sair com mudanças pergunta antes, também no "voltar" do celular', async ({ page }) => {
  await abrirEditor(page);
  await botao(page, 'Descer Produto').click();
  await page.goBack();
  await expect(page.getByRole('dialog', { name: 'Sair sem salvar?' })).toBeVisible();
  await botao(page, 'Continuar editando').click();
  await expect(titulo(page, 'Campos de Pedido da semana')).toBeVisible();
  expect((await nomesDosCampos(page))[0]).toBe('Tipo');
  await botao(page, 'Voltar').click();
  await botao(page, 'Sair sem salvar').click();
  await expect(titulo(page, 'Pedido da semana')).toBeVisible();
  await verCampos(page);
  expect((await nomesDosCampos(page))[0]).toBe('Produto');
  await botao(page, 'Voltar').click();
  await expect(titulo(page, 'Pedido da semana')).toBeVisible();
  await page.goBack();
  await expect(titulo(page, 'Fábrica')).toBeVisible();
});

test('quem perde o papel de organizador com o editor aberto deixa de editar', async ({ page }) => {
  const { e, uid } = await abrirEditor(page);
  await mudar(`${e}/membros/${uid}`, { organizador: false });
  await expect(page.getByText('Só quem organiza a empresa muda os campos.')).toBeVisible();
  await expect(botao(page, 'Salvar campos')).toBeHidden();
});

// ---------- Referência suspensa ou apagada ----------

const REF: Campo = { id: 'r', nome: 'Produto', tipo: 'referencia', listaRef: 'l2', listaRefNome: 'Produtos', ordem: 1 };

/** Um pedido que puxa Morango, do grupo Picolé, da lista Produtos. */
const PUXADO = { 'listas/l1/itens/i1': itemDe('olga', { r: 'p1' }, 6), 'listas/l2/itens/p1': itemDe('olga', { sabor: 'Morango', t: 'Picolé' }) };

test('referência suspensa: o item aparece sem nome, a tela diz "Sem acesso à lista Produtos", e tudo volta sozinho', async ({ page }) => {
  const uid = await abrir(page, pessoa('Bia'));
  const e = await montar([membro(uid, 'Bia')], {
    'espacos/s1': espaco('Fábrica'), 'listas/l1': lista([uid], { campos: [REF], agrupamento: [{ campoId: 'r', campoRefId: 't' }], referencias: [] }), 'listas/l2': PRODUTOS, ...PUXADO,
  });
  await elo(page, 'Pedido da semana').click();
  await expect(page.getByText(/^Sem acesso à lista Produtos\. Quem ligou este campo a ela perdeu o acesso\./)).toBeVisible();
  await expect(page.getByRole('listitem', { name: 'Sem nome' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Sem Produto/ })).toBeVisible();
  await expect(page.getByText(/Morango|Picolé|p1/)).toHaveCount(0);
  // O servidor devolve a leitura.
  await semRegras(async (b) => {
    await updateDoc(doc(b, `${e}/listas/l2`), { leitoresRef: [uid] });
    await updateDoc(doc(b, `${e}/listas/l1`), { referencias: ['l2'] });
  });
  await expect(morango(page)).toBeVisible({ timeout: 40_000 });
  await expect(page.getByRole('heading', { name: /^Picolé/ })).toBeVisible();
  await expect(page.getByText(/Sem acesso à lista Produtos/)).toBeHidden();
  await expect(page.getByText('Sem nome')).toBeHidden();
});

test('quem perde a lista puxada não volta a ver a cópia dela quando o app pergunta de novo', async ({ page }) => {
  const uid = await abrir(page, pessoa('Bia'));
  const e = await montar([membro(uid, 'Bia')], {
    'espacos/s1': espaco('Fábrica'), 'listas/l2': { ...PRODUTOS, leitoresRef: [uid] },
    'listas/l1': lista([uid], { campos: [REF], agrupamento: [{ campoId: 'r', campoRefId: 't' }], referencias: ['l2'] }), ...PUXADO,
  });
  await elo(page, 'Pedido da semana').click();
  await expect(morango(page)).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Picolé/ })).toBeVisible();
  await semRegras(async (b) => { await updateDoc(doc(b, `${e}/listas/l2`), { leitoresRef: [] }); await updateDoc(doc(b, `${e}/listas/l1`), { referencias: [] }); });
  await expect(page.getByText(/^Sem acesso à lista Produtos/)).toBeVisible();
  await expect(morango(page)).toBeHidden();
  await vigiarTexto(page, 'Morango');
  await page.waitForTimeout(12_000); // a primeira pergunta de novo vem depois de 10 segundos
  expect(await piscou(page)).toBeNull();
});

test('no editor: a suspensa é explicada; a que o servidor apagou só volta como campo novo, com id novo', async ({ page }) => {
  const { listaRef: _, ...semLista } = REF;
  const { e } = await abrirEditor(page, { 'listas/l2': PRODUTOS }, {
    campos: [TEXTO, REF, { ...semLista, id: 'apagada', nome: 'Sabor', removido: true, ordem: 2 }], agrupamento: [], referencias: [], temQuantidade: false,
  });
  await expect(campos(page)).toContainText('Sem acesso à lista Produtos');
  await expect(page.getByText(/Os dados voltam sozinhos quando o acesso voltar/)).toBeVisible();
  await expect(removidos(page)).toContainText('A ligação com a lista Produtos foi desfeita. Para puxar de novo, crie um campo novo.');
  await expect(botao(page, 'Trazer Sabor de volta')).toHaveCount(0);
  await botao(page, 'Novo campo').click();
  await page.getByRole('textbox', { name: 'Nome do campo' }).fill('Sabor');
  await page.getByRole('combobox', { name: 'Tipo' }).selectOption('Itens de outra lista');
  await expect(page.getByRole('combobox', { name: 'Lista de onde vêm os itens' })).toBeVisible();
  await botao(page, 'Incluir campo').click();
  await botao(page, 'Salvar campos').click();
  await tudoEnviado(page);
  const gravados = await camposDe(`${e}/listas/l1`);
  expect(gravados[2]).toEqual({ ...semLista, id: 'apagada', nome: 'Sabor', removido: true, ordem: 2 });
  expect(gravados[3]).toMatchObject({ nome: 'Sabor', listaRef: 'l2' });
  expect(['r', 'apagada']).not.toContain(gravados[3]!.id);
});

// ---------- Medidas ----------

const COMPRIDO = 'Distribuidora Interestadual de Sorvetes Artesanais Supercalifragilisticoespialido';
for (const letra of ['do aparelho', 'larga'] as const) for (const [largura, fonte] of [[360, 16], [320, 16], [320, 32]] as const) {
  test(`tudo cabe com nomes compridos: letra ${letra}, ${largura}px, tamanho ${fonte}px`, async ({ page, context }) => {
    await page.setViewportSize({ width: largura, height: 740 });
    await (await context.newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: fonte } });
    const uid = await abrir(page, pessoa('Ana'));
    await usarLetra(page, letra);
    const medir = async (menos = '') => expect((await defeitos(page)).filter((d) => d !== 'a lista não apareceu' && d !== menos)).toEqual([]);
    const e = await montar([membro(uid, 'Ana', true)]);
    await expect(page.getByRole('list', { name: 'Crie a primeira lista' })).toBeVisible();
    await medir();
    await elo(page, /^Pedido de loja/).click();
    await medir('cortado: INPUT ""'); // nome digitado maior que o campo rola dentro dele, como em qualquer outro
    await botao(page, 'Escolher outro modelo').click();
    await medir();
    await botao(page, 'Voltar').click();
    const nomes = PEDIDO.map((c, i) => ({ ...c, nome: i === 0 ? 'Produto' : `${COMPRIDO.slice(0, 70)} ${i}` }));
    await semRegras(async (b) => {
      await setDoc(doc(b, `${e}/espacos/s1`), espaco(COMPRIDO, { arquivado: true }));
      await setDoc(doc(b, `${e}/espacos/s2`), espaco(COMPRIDO.replaceAll(' ', ''), { ordem: 2 }));
      await setDoc(doc(b, `${e}/listas/l1`), lista([], { nome: COMPRIDO, campos: [...nomes, { ...REF, nome: 'Item', listaRefNome: COMPRIDO, ordem: 4 }, { ...REF, id: 'x', listaRef: null, removido: true, ordem: 5 }], unidades: [COMPRIDO, 'kg'] }));
      await setDoc(doc(b, `${e}/listas/l1/itens/i1`), itemDe('olga', { produto: COMPRIDO, tipo: COMPRIDO.replaceAll(' ', '') }, 1250, 3, { unidade: COMPRIDO }));
      await setDoc(doc(b, `${e}/listas/l2`), { ...PRODUTOS, nome: COMPRIDO.replaceAll(' ', ''), espacoId: 's2' });
    });
    await expect(elo(page, COMPRIDO)).toBeVisible();
    await medir();
    await botao(page, 'Criar espaço').click();
    await botao(page, 'Criar').click();
    await medir();
    await page.keyboard.press('Escape');
    await elo(page, COMPRIDO).click();
    await expect(page.getByRole('listitem', { name: COMPRIDO })).toBeVisible();
    await medir();
    await abrirMenu(page);
    await elo(page, 'Editar campos').click();
    await expect(campos(page)).toBeVisible();
    await medir();
    for (const abre of ['Alterar Produto', 'Novo campo', 'Novo grupo', 'Alterar unidades', 'Puxar produtos de outra lista']) {
      await botao(page, abre).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await medir();
      await page.keyboard.press('Escape');
      await expect(botao(page, abre)).toBeFocused();
    }
    await botao(page, 'Descer Produto').click();
    await botao(page, 'Voltar').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await medir();
  });
}
