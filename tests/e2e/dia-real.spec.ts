// Um dia de trabalho, do cadastro ao pedido seguinte, só pelas telas e com uma janela por pessoa.
// O servidor também é o de verdade: ver servidor.ts.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { abrir, abrirMenu, botao, elo, fecharFolha, incluirEFechar, ler, pessoa, semInternet, semRegras, titulo, tudoEnviado } from './apoio';
import { ligarServidor } from './servidor';

const folha = (page: Page) => page.getByRole('dialog');
const linha = (page: Page, nome: string) => page.getByRole('listitem', { name: nome, exact: true });
const caixa = (page: Page, nome: string) => page.getByRole('textbox', { name: nome, exact: true });
/** As telas ignoram, por meio segundo, um segundo toque no mesmo ponto. */
const respirar = (page: Page) => page.waitForTimeout(550);
/** Depois de uma baixa que conclui, a linha sai e as outras sobem. */
const assentar = (page: Page) => page.waitForTimeout(1000);
const PEDIDO = 'Pedido · Loja A';

async function celular(browser: Browser, nome: string) {
  const quem = { ...pessoa(nome === 'Fábrica' ? 'fabrica' : nome), nome }; // e-mail não tem acento
  const page = await (await browser.newContext()).newPage();
  return { page, uid: await abrir(page, quem), email: quem.email };
}

async function criarLista(page: Page, espaco: string, modelo: string, nome: string) {
  await elo(page, `Criar lista em ${espaco}`).click();
  await page.getByRole('list', { name: 'Escolha um modelo' }).getByRole('button', { name: modelo }).click();
  await caixa(page, 'Nome da lista').fill(nome);
  await botao(page, 'Criar lista').click();
  await expect(titulo(page, nome)).toBeVisible();
}

async function criarEspaco(page: Page, nome: string) {
  await botao(page, 'Criar espaço').click();
  await caixa(page, 'Nome do espaço').fill(nome);
  await botao(page, 'Criar').click();
  await expect(titulo(page, nome)).toBeVisible();
}

async function darPapel(page: Page, nome: string, papel: string) {
  await botao(page, `Alterar acesso de ${nome}`).click();
  await respirar(page);
  await folha(page).getByRole('radio', { name: new RegExp(`^${papel}`) }).check();
  await botao(page, 'Salvar').click();
  await expect(page.getByRole('list', { name: 'Quem tem acesso' }).getByRole('listitem').filter({ hasText: nome })).toContainText(papel);
  await respirar(page);
}

async function baixarParte(page: Page, sabor: string, quanto: string) {
  await botao(page, new RegExp(`^${sabor}(, [^:]+)?: falta.*Dar baixa em parte`)).click();
  await caixa(page, 'Quanto está saindo agora?').fill(quanto);
  await botao(page, `Dar baixa de ${quanto}`).click();
  await expect(folha(page)).toBeHidden();
}

test.use({ actionTimeout: 15_000 });

test('um dia real: do cadastro ao pedido seguinte', async ({ page: ana, browser }) => {
  test.setTimeout(150_000);

  // ---------- Ana cria a empresa e convida ----------
  const uidAna = await abrir(ana, pessoa('Ana'));
  await caixa(ana, 'Nome da empresa').fill('Sorvetes Teste');
  await botao(ana, 'Criar empresa').click();
  await expect(titulo(ana, 'Sorvetes Teste')).toBeVisible();
  const e = await semRegras(async (b) => (await getDocs(query(collection(b, 'empresas'), where('criadoPor', '==', uidAna)))).docs[0]!.ref.path);
  const servidor = await ligarServidor(e);
  const [loja, fabrica, duda] = [await celular(browser, 'Loja'), await celular(browser, 'Fábrica'), await celular(browser, 'Duda')];
  for (const { page, email } of [loja, fabrica, duda]) {
    await caixa(ana, 'E-mail Google da pessoa').fill(email);
    await botao(ana, 'Convidar').click();
    await botao(page, 'Aceitar convite').click();
    await expect(page.getByText('Nenhuma lista foi liberada para você ainda.')).toBeVisible();
  }

  // ---------- Produtos e o pedido que puxa dela ----------
  await criarEspaco(ana, 'Fábrica');
  await criarEspaco(ana, 'Loja A');
  await criarLista(ana, 'Fábrica', 'Lista vazia', 'Produtos');
  await botao(ana, 'Novo item').click();
  for (const sabor of ['Morango', 'Uva', 'Coco']) {
    await caixa(ana, 'Nome').fill(sabor);
    await botao(ana, 'Incluir item').click(); // a folha continua aberta para o próximo
    await expect(folha(ana).getByRole('status')).toContainText(sabor);
    await expect(caixa(ana, 'Nome')).toBeFocused();
    await respirar(ana);
  }
  await fecharFolha(ana);
  for (const sabor of ['Morango', 'Uva', 'Coco']) await expect(linha(ana, sabor)).toBeVisible();
  await botao(ana, 'Voltar').click();
  await criarLista(ana, 'Loja A', 'Pedido de loja', PEDIDO);
  await abrirMenu(ana);
  await elo(ana, 'Editar campos').click();
  await botao(ana, 'Puxar produtos de outra lista').click();
  await botao(ana, 'Produtos').click();
  await botao(ana, 'Salvar campos').click();
  await expect(titulo(ana, PEDIDO)).toBeVisible();

  // ---------- Quem vê o quê ----------
  await abrirMenu(ana);
  await elo(ana, 'Compartilhar').click();
  await darPapel(ana, 'Loja', 'Editor');
  await darPapel(ana, 'Fábrica', 'Só dá baixa');
  await tudoEnviado(ana);
  await elo(loja.page, PEDIDO).click();
  await expect(titulo(loja.page, PEDIDO)).toBeVisible();

  // ---------- A loja pede 3 sabores sem internet ----------
  // O nome dos sabores só chega porque o servidor liberou a leitura de Produtos.
  await botao(loja.page, 'Novo item').click();
  await expect(loja.page.getByRole('combobox', { name: 'Produto' }).getByRole('option', { name: 'Morango' })).toHaveCount(1);
  await folha(loja.page).getByRole('button', { name: 'Fechar' }).click();
  await respirar(loja.page);
  await semInternet(loja.page, true);
  for (const [sabor, quanto] of [['Morango', '10'], ['Uva', '4'], ['Coco', '6']] as const) {
    await botao(loja.page, 'Novo item').click();
    await loja.page.getByRole('combobox', { name: 'Produto' }).selectOption(sabor);
    await caixa(loja.page, 'Quantidade').fill(quanto);
    await incluirEFechar(loja.page);
    await expect(linha(loja.page, sabor)).toBeVisible();
  }
  await elo(fabrica.page, PEDIDO).click();
  await expect(fabrica.page.getByText(/^Esta lista ainda não tem itens/)).toBeVisible();
  await semInternet(loja.page, false);
  await tudoEnviado(loja.page);

  // ---------- A fábrica dá baixa ----------
  for (const sabor of ['Morango', 'Uva', 'Coco']) await expect(linha(fabrica.page, sabor)).toBeVisible();
  await expect(botao(fabrica.page, 'Novo item')).toBeHidden(); // "Só dá baixa" não inclui
  await baixarParte(fabrica.page, 'Morango', '4');
  await expect(botao(loja.page, /^Morango(, [^:]+)?: faltam 6/)).toBeVisible();
  await respirar(fabrica.page);
  await baixarParte(fabrica.page, 'Uva', '5'); // uma a mais que o pedido
  await assentar(fabrica.page);

  // ---------- Ana corrige o nome do sabor em Produtos ----------
  await botao(ana, 'Voltar').click();
  await botao(ana, 'Voltar').click();
  await elo(ana, 'Produtos').click();
  await botao(ana, /^Editar Coco|^Coco/).click();
  await caixa(ana, 'Nome').fill('Coco queimado');
  await botao(ana, 'Salvar').click();
  for (const { page } of [loja, fabrica]) {
    await expect(linha(page, 'Coco queimado')).toBeVisible();
    await expect(linha(page, 'Coco')).toHaveCount(0);
  }

  // ---------- Tudo concluído: o servidor data a lista ----------
  const listas = await semRegras(async (b) => (await getDocs(collection(b, `${e}/listas`))).docs.map((d) => ({ id: d.id, nome: d.data().nome as string })));
  const pedido = `${e}/listas/${listas.find((l) => l.nome === PEDIDO)!.id}`;
  await botao(fabrica.page, /^Baixa de tudo: Morango/).click();
  await assentar(fabrica.page);
  await tudoEnviado(fabrica.page);
  expect((await ler(pedido))!.concluidaEm).toBeNull(); // falta um
  await botao(fabrica.page, /^Baixa de tudo: Coco queimado/).click();
  await assentar(fabrica.page);
  await tudoEnviado(fabrica.page);
  await expect.poll(async () => (await ler(pedido))!.concluidaEm).not.toBeNull();
  for (const { page } of [loja, fabrica]) await expect(page.getByText(/^Lista concluída (hoje|em)/)).toBeVisible();
  const itens = await semRegras(async (b) => (await getDocs(collection(b, `${pedido}/itens`))).docs.map((d) => d.data()));
  expect(itens.map((i) => [i.pedida, i.baixada, i.concluidoEm !== null]).sort((a, b) => a[0] - b[0])).toEqual([[4000, 5000, true], [6000, 6000, true], [10000, 10000, true]]);

  // ---------- O pedido seguinte ----------
  await botao(ana, 'Voltar').click();
  await elo(ana, PEDIDO).click();
  await abrirMenu(ana);
  await elo(ana, 'Duplicar lista').click();
  await caixa(ana, 'Nome da lista nova').fill('Pedido seguinte');
  await respirar(ana);
  await botao(ana, 'Duplicar').click();
  await expect(titulo(ana, 'Pedido seguinte')).toBeVisible();
  await tudoEnviado(ana);
  await botao(loja.page, 'Voltar').click();
  await elo(loja.page, 'Pedido seguinte').click();
  for (const [sabor, falta] of [['Morango', 'faltam 10'], ['Uva', 'faltam 4'], ['Coco queimado', 'faltam 6']]) {
    await expect(botao(loja.page, new RegExp(`^${sabor}(, [^:]+)?: ${falta}`))).toBeVisible();
  }

  // ---------- Duda, sem papel nenhum, não viu nada disso ----------
  await expect(duda.page.getByText('Nenhuma lista foi liberada para você ainda.')).toBeVisible();
  for (const l of listas) {
    await duda.page.goto(`/lista/${l.id}`);
    await expect(duda.page.getByText('Esta lista não existe ou você não tem acesso a ela.')).toBeVisible();
    await expect(duda.page.getByText(/Morango|Coco|Pedido ·|Produtos/)).toHaveCount(0);
  }
  for (const { page } of [{ page: ana }, loja, fabrica]) await expect(page.getByText(/não foi aceita|não foram aceitas/)).toHaveCount(0);

  expect(await servidor.parar()).toEqual([]);
  for (const { page } of [loja, fabrica, duda]) await page.context().close();
});
