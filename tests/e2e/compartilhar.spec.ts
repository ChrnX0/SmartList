// Compartilhar, duplicar e arquivar no navegador. O emulador daqui não roda as Cloud Functions: o que o servidor faria
// (levar o papel do espaço às listas, tirar um campo da cópia) é gravado direto no banco pelo teste.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { collection, deleteDoc, doc, getDocs, setDoc, writeBatch, type DocumentData } from 'firebase/firestore';
import {
  abrir, abrirMenu, botao, elo, espaco, fecharFolha, itemDe, ler, lista, membro, montar, mudar, PEDIDO, pessoa, semInternet, semRegras, titulo, tudoEnviado,
} from './apoio';
import { defeitos, usarLetra } from './medidas';
import { ligarServidor } from './servidor';

const folha = (page: Page) => page.getByRole('dialog');
const quem = (page: Page, nome: string) => page.getByRole('list', { name: 'Quem tem acesso' }).getByRole('listitem').filter({ hasText: nome });
const alterar = (page: Page, nome: string) => botao(page, `Alterar acesso de ${nome}`);
const papel = (page: Page, nome: string) => folha(page).getByRole('radio', { name: new RegExp(`^${nome}`) });
const morango = (page: Page) => page.getByRole('listitem', { name: 'Morango' });
const MORANGO = { 'listas/l1/itens/i1': itemDe('olga', { produto: 'Morango' }, 6) };
/** As telas ignoram, por meio segundo, um segundo toque no mesmo ponto. Aqui os toques são de verdade, um de cada vez. */
const respirar = (page: Page) => page.waitForTimeout(550);
const todos = (caminho: string) => semRegras(async (b) => (await getDocs(collection(b, caminho))).docs.map((d): DocumentData => ({ id: d.id, ...d.data() })));
const copiaDe = async (e: string) => (await todos(`${e}/listas`)).filter((l) => l.duplicadaDe === 'l1');

const convite = (quem: string, organizador = false) => ({
  email: `${quem}@teste.com`, organizador, papeisEspaco: {}, papeisLista: {}, criadoPor: 'olga', nomeEmpresa: 'Sorvetes Teste', convidadoPorNome: 'Olga',
});

async function outra(browser: Browser, nome: string) {
  const page = await (await browser.newContext()).newPage();
  return { page, uid: await abrir(page, pessoa(nome)) };
}

// ---------- Compartilhar a lista ----------

test('dar, trocar e tirar o papel; quem perde o acesso com a lista aberta para de ver tudo na hora', async ({ page, browser }) => {
  const olga = await abrir(page, pessoa('Ana'));
  const { page: daBia, uid: bia } = await outra(browser, 'Bia');
  const e = await montar([membro(olga, 'Ana', true), membro(bia, 'Bia'), membro('caio', 'Caio')], {
    'espacos/s1': espaco('Loja A'), 'listas/l1': lista(['caio']), ...MORANGO,
  });
  await elo(page, 'Pedido da semana').click();
  await abrirMenu(page);
  await elo(page, 'Compartilhar').click();
  await expect(quem(page, 'Ana (você)')).toContainText('Organizador: tem acesso a tudo');
  await expect(quem(page, 'Ana (você)').getByRole('button')).toHaveCount(0);
  await expect(quem(page, 'Caio')).toContainText('Editor');
  await expect(quem(page, 'Bia')).toContainText('Sem acesso');

  await alterar(page, 'Bia').click();
  await expect(papel(page, 'Sem acesso')).toBeChecked();
  for (const t of ['Adiciona e edita itens, dá baixa e restaura.', 'Dá baixa e vê; não altera o que foi pedido.', 'Só vê.']) await expect(folha(page).getByText(t)).toBeVisible();
  await respirar(page);
  await papel(page, 'Só dá baixa').check();
  await botao(page, 'Salvar').click();
  await expect(quem(page, 'Bia')).toContainText('Só dá baixa');
  await expect(alterar(page, 'Bia')).toBeFocused();
  await tudoEnviado(page);
  expect(await ler(`${e}/listas/l1`)).toMatchObject({ papeis: { caio: 'editor', [bia]: 'baixa' }, leitores: ['caio', bia] });

  await elo(daBia, 'Pedido da semana').click();
  await expect(morango(daBia)).toBeVisible();
  await abrirMenu(daBia);
  await expect(elo(daBia, 'Compartilhar')).toBeHidden();
  await fecharFolha(daBia);
  await respirar(page);
  await alterar(page, 'Bia').click();
  await respirar(page);
  await papel(page, 'Sem acesso').check();
  await botao(page, 'Salvar').click();
  await expect(daBia.getByText('Você não tem mais acesso a esta lista.')).toBeVisible();
  await expect(daBia.getByText('Morango')).toHaveCount(0);
  await expect(daBia.getByText('Pedido da semana')).toHaveCount(0);
  await tudoEnviado(page);
  expect(await ler(`${e}/listas/l1`)).toMatchObject({ papeis: { caio: 'editor' }, leitores: ['caio'] });
  await daBia.context().close();
});

test('quem também entra pelo espaço: a tela diz de onde vem o acesso e que ela continua vendo', async ({ page }) => {
  const uid = await abrir(page, pessoa('Ana'));
  const e = await montar([membro(uid, 'Ana', true), membro('bia', 'Bia')], {
    'espacos/s1': espaco('Loja A', { papeis: { bia: 'leitor' } }), 'listas/l1': lista(['bia'], { papeisEspaco: { bia: 'leitor' } }),
  });
  await expect(elo(page, 'Pedido da semana')).toBeVisible();
  await page.goto('/lista/l1/compartilhar');
  await expect(quem(page, 'Bia')).toContainText('Leitor, pelo espaço Loja A');
  await alterar(page, 'Bia').click();
  await expect(folha(page).getByText('Bia também tem acesso pelo espaço Loja A, como Leitor.')).toBeVisible();
  await respirar(page);
  await papel(page, 'Sem acesso').check();
  await expect(folha(page).getByText('Fica só com o acesso que vem do espaço.')).toBeVisible();
  await expect(folha(page).getByText(/^Bia continua vendo a lista pelo espaço Loja A, como Leitor\./)).toBeVisible();
  await botao(page, 'Salvar').click();
  await expect(quem(page, 'Bia')).not.toContainText('Editor');
  await tudoEnviado(page);
  expect(await ler(`${e}/listas/l1`)).toMatchObject({ papeis: {}, leitores: ['bia'] });
});

test('outro organizador muda com a folha aberta: sem tocar, a escolha acompanha, e salvar não desfaz a mudança dele', async ({ page }) => {
  const uid = await abrir(page, pessoa('Ana'));
  const e = await montar([membro(uid, 'Ana', true), membro('bia', 'Bia')], { 'espacos/s1': espaco('Loja A'), 'listas/l1': lista(['bia']) });
  await expect(elo(page, 'Pedido da semana')).toBeVisible();
  await page.goto('/lista/l1/compartilhar');
  await alterar(page, 'Bia').click();
  await expect(papel(page, 'Editor')).toBeChecked();
  await mudar(`${e}/listas/l1`, { papeis: { bia: 'leitor' } });
  await expect(papel(page, 'Leitor')).toBeChecked();
  await botao(page, 'Salvar').click();
  await tudoEnviado(page);
  expect((await ler(`${e}/listas/l1`))!.papeis).toEqual({ bia: 'leitor' });
  // Virou organizadora com a folha aberta: não há mais o que alterar.
  await respirar(page);
  await alterar(page, 'Bia').click();
  await mudar(`${e}/membros/bia`, { organizador: true });
  await expect(folha(page)).toBeHidden();
  await expect(quem(page, 'Bia')).toContainText('Organizador: tem acesso a tudo');
});

test('quem não organiza não vê o caminho nem a tela, e quem deixa de organizar perde a tela', async ({ page }) => {
  const uid = await abrir(page, pessoa('Bia'));
  const e = await montar([membro(uid, 'Bia'), membro('caio', 'Caio Prado')], { 'espacos/s1': espaco('Loja A', { criadores: [uid] }), 'listas/l1': lista([uid]) });
  await expect(elo(page, 'Pedido da semana')).toBeVisible();
  await expect(page.getByRole('link', { name: /^Compartilhar/ })).toHaveCount(0);
  for (const [caminho, texto] of [['/lista/l1/compartilhar', 'Só quem organiza a empresa compartilha a lista.'], ['/espaco/s1/compartilhar', 'Só quem organiza a empresa compartilha o espaço.']] as const) {
    await page.goto(caminho);
    await expect(page.getByText(texto)).toBeVisible();
    await expect(page.getByText('Caio Prado')).toHaveCount(0);
  }
  await mudar(`${e}/membros/${uid}`, { organizador: true });
  await expect(quem(page, 'Caio Prado')).toBeVisible();
  await mudar(`${e}/membros/${uid}`, { organizador: false });
  await expect(page.getByText('Só quem organiza a empresa compartilha o espaço.')).toBeVisible();
  await expect(page.getByText('Caio Prado')).toHaveCount(0);
});

test('só há organizadores, ou o endereço não existe: a tela diz', async ({ page }) => {
  const uid = await abrir(page, pessoa('Ana'));
  await montar([membro(uid, 'Ana', true)], { 'espacos/s1': espaco('Loja A'), 'listas/l1': lista([]) });
  await expect(elo(page, 'Pedido da semana')).toBeVisible();
  await page.goto('/lista/l1/compartilhar');
  await expect(page.getByText(/^Só há organizadores na empresa\./)).toBeVisible();
  await page.goto('/lista/nada/compartilhar');
  await expect(page.getByText('Esta lista não existe ou você não tem acesso a ela.')).toBeVisible();
  await page.goto('/espaco/nada/compartilhar');
  await expect(page.getByText('Este espaço não existe.')).toBeVisible();
});

test('recusado pelo servidor, o acesso aparece no aviso com o nome da pessoa e da lista', async ({ page }) => {
  const uid = await abrir(page, pessoa('Ana'));
  const e = await montar([membro(uid, 'Ana', true), membro('bia', 'Bia')], { 'espacos/s1': espaco('Loja A'), 'listas/l1': lista([]) });
  await elo(page, 'Pedido da semana').click();
  await abrirMenu(page);
  await elo(page, 'Compartilhar').click();
  await expect(quem(page, 'Bia')).toBeVisible();
  await semInternet(page, true);
  await alterar(page, 'Bia').click();
  await respirar(page);
  await papel(page, 'Editor').check();
  await botao(page, 'Salvar').click();
  await expect(quem(page, 'Bia')).toContainText('Editor');
  await mudar(`${e}/membros/${uid}`, { organizador: false });
  await semInternet(page, false);
  await expect(page.getByText('Acesso de Bia à lista Pedido da semana')).toBeVisible({ timeout: 20_000 });
});

// ---------- Compartilhar o espaço ----------

const REFERENCIA = { id: 'produto', nome: 'Produto', tipo: 'referencia', listaRef: 'p1', listaRefNome: 'Produtos', ordem: 0 };
const PUXA = { campos: [REFERENCIA, ...PEDIDO.slice(3)], agrupamento: [], referencias: ['p1'] };
const daLoja = { ...espaco('Loja A') };

test('espaço: papel, "pode criar listas" e a oferta de ver Produtos, marcada e com explicação', async ({ page }) => {
  const uid = await abrir(page, pessoa('Ana'));
  const e = await montar([membro(uid, 'Ana', true), membro('lojaA', 'Loja A Centro'), membro('bia', 'Bia')], {
    'espacos/s1': daLoja, 'espacos/s2': espaco('Fábrica', { ordem: 2 }), 'listas/l1': lista([], PUXA),
    'listas/p1': lista([], { nome: 'Produtos', espacoId: 's2', leitoresRef: ['lojaA'] }),
  });
  await elo(page, 'Compartilhar o espaço Loja A').click();
  await expect(quem(page, 'Loja A Centro')).toContainText('Sem acesso');
  await alterar(page, 'Loja A Centro').click();
  await respirar(page);
  const oferta = folha(page).getByRole('checkbox', { name: /^Deixar ver também a lista Produtos/ });
  await papel(page, 'Editor').check();
  await expect(oferta).toHaveCount(0);
  const cria = folha(page).getByRole('checkbox', { name: 'Pode criar listas neste espaço' });
  await cria.check();
  await expect(oferta).toBeChecked();
  await expect(folha(page).getByText(/O campo Produto vem dela\. Sem isso, ele não vai na cópia .* passa a ver a lista Produtos e o histórico dela, como Leitor\./)).toBeVisible();
  await botao(page, 'Salvar').click();
  await expect(quem(page, 'Loja A Centro')).toContainText('Pode criar listas');
  await tudoEnviado(page);
  expect(await ler(`${e}/espacos/s1`)).toMatchObject({ papeis: { lojaA: 'editor' }, criadores: ['lojaA'] });
  expect(await ler(`${e}/listas/p1`)).toMatchObject({ papeis: { lojaA: 'leitor' }, leitores: ['lojaA'] });

  // Desmarcada, a oferta não faz nada; e dá para mudar depois em Compartilhar, na própria lista.
  await respirar(page);
  await alterar(page, 'Bia').click();
  await respirar(page);
  await cria.check();
  await oferta.uncheck();
  await botao(page, 'Salvar').click();
  await tudoEnviado(page);
  expect((await ler(`${e}/espacos/s1`))!.criadores).toEqual(['lojaA', 'bia']);
  expect((await ler(`${e}/listas/p1`))!.papeis).toEqual({ lojaA: 'leitor' });

  // Bia já podia criar, e quem organiza já respondeu sobre Produtos: não se pergunta de novo, nem desmarcando e marcando.
  await respirar(page);
  await alterar(page, 'Bia').click();
  await respirar(page);
  await expect(cria).toBeChecked();
  await expect(oferta).toHaveCount(0);
  await cria.uncheck();
  await cria.check();
  await expect(oferta).toHaveCount(0);
});

for (const [onde, caminho, documento] of [['da lista', '/lista/l1/compartilhar', 'listas/l1'], ['do espaço', '/espaco/s1/compartilhar', 'espacos/s1']] as const) {
  test(`quem acabou de entrar por um convite espera o servidor usá-lo, na tela ${onde}`, async ({ page }) => {
    const uid = await abrir(page, pessoa('Ana'));
    const e = await montar([membro(uid, 'Ana', true), { ...membro('bia', 'Bia'), email: 'Bia@Teste.com' }, membro('caio', 'Caio')], {
      'espacos/s1': espaco('Loja A'), 'listas/l1': lista([]), 'convites/bia@teste.com': convite('bia'), 'convites/caio@teste.com': convite('caio', true),
    });
    await expect(elo(page, 'Pedido da semana')).toBeVisible();
    await page.goto(caminho);
    const texto = 'Entrando na empresa. O acesso aparece em instantes.';
    await expect(quem(page, 'Bia')).toContainText(texto);
    await expect(alterar(page, 'Bia')).toHaveCount(0);
    // O convite de organizador para quem já está não segura ninguém.
    await expect(alterar(page, 'Caio')).toBeEnabled();
    await expect(quem(page, 'Caio')).not.toContainText(texto);

    await semRegras((b) => deleteDoc(doc(b, `${e}/convites/bia@teste.com`)));
    await expect(quem(page, 'Bia')).not.toContainText(texto);
    await alterar(page, 'Bia').click();
    await respirar(page);
    await papel(page, 'Leitor').check();
    // Outro organizador convida de novo, com a folha aberta.
    await semRegras((b) => setDoc(doc(b, `${e}/convites/bia@teste.com`), convite('bia')));
    await expect(folha(page).getByText(texto)).toBeVisible();
    await expect(botao(page, 'Salvar')).toBeDisabled();
    await semRegras((b) => deleteDoc(doc(b, `${e}/convites/bia@teste.com`)));
    await expect(papel(page, 'Leitor')).toBeChecked();
    await botao(page, 'Salvar').click();
    await expect(quem(page, 'Bia')).toContainText('Leitor');
    await tudoEnviado(page);
    expect((await ler(`${e}/${documento}`))!.papeis).toEqual({ bia: 'leitor' });
  });
}

test('Loja A, em criadores, cria lista e duplica no espaço liberado, e não em outro', async ({ page }) => {
  const uid = await abrir(page, pessoa('Loja'));
  await montar([membro(uid, 'Loja A')], {
    'espacos/s1': espaco('Loja A', { criadores: [uid] }), 'espacos/s2': espaco('Fábrica', { ordem: 2 }),
    'listas/l1': lista([uid]), 'listas/l2': lista([uid], { nome: 'Produção', espacoId: 's2' }),
  });
  await expect(elo(page, 'Criar lista em Loja A')).toBeVisible();
  await expect(elo(page, 'Criar lista em Fábrica')).toHaveCount(0);
  await elo(page, 'Produção').click();
  await expect(titulo(page, 'Produção')).toBeVisible();
  await abrirMenu(page);
  await expect(elo(page, 'Duplicar lista')).toHaveCount(0);
  await page.goto('/lista/l2/duplicar');
  await expect(page.getByText('Você não pode criar listas neste espaço. Peça a quem organiza a empresa.')).toBeVisible();
  await page.goto('/lista/l1');
  await abrirMenu(page);
  await expect(elo(page, 'Duplicar lista')).toBeVisible();
});

// ---------- Duplicar ----------

test('duplicar leva todos os itens, também os concluídos além dos 50 primeiros, zerados, e abre a lista nova; toque duplo faz uma cópia só', async ({ page }) => {
  const uid = await abrir(page, pessoa('Ana'));
  const e = await montar([membro(uid, 'Ana', true), membro('bia', 'Bia')], { 'espacos/s1': espaco('Loja A'), 'listas/l1': lista(['bia']), ...MORANGO });
  await semRegras(async (b) => {
    const lote = writeBatch(b);
    for (let i = 0; i < 60; i++) lote.set(doc(b, `${e}/listas/l1/itens/c${i}`), itemDe('olga', { produto: `Feito ${i}` }, 2, 2));
    lote.set(doc(b, `${e}/listas/l1/itens/x`), itemDe('olga', { produto: 'Excluído' }, 2, 0, { excluidoEm: new Date() }));
    await lote.commit();
  });
  await elo(page, 'Pedido da semana').click();
  await expect(morango(page)).toBeVisible();
  await abrirMenu(page);
  await elo(page, 'Duplicar lista').click();
  await expect(page.getByRole('textbox', { name: 'Nome da lista nova' })).toHaveValue('Pedido da semana (cópia)');
  await page.getByRole('textbox', { name: 'Nome da lista nova' }).fill('Pedido de janeiro');
  await respirar(page); // com letra mais larga, o botão fica a 46 px do toque anterior
  await botao(page, 'Duplicar').dblclick();
  await expect(titulo(page, 'Pedido de janeiro')).toBeVisible();
  await expect(morango(page)).toBeVisible();
  await tudoEnviado(page);
  const [copia, ...resto] = await copiaDe(e);
  expect(resto).toEqual([]);
  expect(copia).toMatchObject({ nome: 'Pedido de janeiro', espacoId: 's1', papeis: { [uid]: 'editor' }, leitores: [uid], criadoPor: uid });
  const itens = await todos(`${e}/listas/${copia!.id}/itens`);
  expect(itens).toHaveLength(61);
  expect(itens.every((i) => i.baixada === 0 && i.concluidoEm === null && i.dataPedido !== '2026-12-22')).toBe(true);
  expect((await todos(`${e}/listas/${copia!.id}/historico`)).every((h) => h.tipo === 'criacao' && h.silencioso === true)).toBe(true);
  // Voltar leva à original, e não ao formulário.
  await botao(page, 'Voltar').click();
  await expect(titulo(page, 'Pedido da semana')).toBeVisible();
});

test('dois Enter seguidos no nome fazem uma cópia só', async ({ page }) => {
  const uid = await abrir(page, pessoa('Ana'));
  const e = await montar([membro(uid, 'Ana', true)], { 'espacos/s1': espaco('Loja A'), 'listas/l1': lista([]), ...MORANGO });
  await expect(elo(page, 'Pedido da semana')).toBeVisible();
  await page.goto('/lista/l1/duplicar');
  await page.getByRole('checkbox', { name: /^Levar os itens/ }).uncheck(); // sem busca, a cópia é feita na hora
  await page.getByRole('textbox', { name: 'Nome da lista nova' }).evaluate((campo: HTMLInputElement) => { campo.form!.requestSubmit(); campo.form!.requestSubmit(); });
  await expect(titulo(page, 'Pedido da semana (cópia)')).toBeVisible();
  await respirar(page);
  await tudoEnviado(page);
  expect(await copiaDe(e)).toHaveLength(1);
});

test('sem levar os itens; nome vazio pede o nome e não cria nada', async ({ page }) => {
  const uid = await abrir(page, pessoa('Ana'));
  const e = await montar([membro(uid, 'Ana', true)], { 'espacos/s1': espaco('Loja A'), 'listas/l1': lista([]), ...MORANGO });
  await expect(elo(page, 'Pedido da semana')).toBeVisible();
  await page.goto('/lista/l1/duplicar');
  const nome = page.getByRole('textbox', { name: 'Nome da lista nova' });
  await nome.fill(' ');
  await botao(page, 'Duplicar').click();
  await expect(page.getByText('Digite o nome da lista.')).toBeVisible();
  await expect(nome).toBeFocused();
  await nome.fill('Só os campos');
  await page.getByRole('checkbox', { name: /^Levar os itens/ }).uncheck();
  await respirar(page);
  await botao(page, 'Duplicar').click();
  await expect(titulo(page, 'Só os campos')).toBeVisible();
  await expect(page.getByText(/^Esta lista ainda não tem itens\./)).toBeVisible();
  await tudoEnviado(page);
  expect(await copiaDe(e)).toHaveLength(1);
});

test('sem internet, a tela avisa que os itens não vão, e a cópia dos campos é aceita depois', async ({ page }) => {
  const uid = await abrir(page, pessoa('Ana'));
  const e = await montar([membro(uid, 'Ana', true)], { 'espacos/s1': espaco('Loja A'), 'listas/l1': lista([]), ...MORANGO });
  await elo(page, 'Pedido da semana').click();
  await expect(morango(page)).toBeVisible();
  await abrirMenu(page);
  await elo(page, 'Duplicar lista').click();
  await semInternet(page, true);
  const levar = page.getByRole('checkbox', { name: /^Levar os itens/ });
  await expect(levar).not.toBeChecked();
  await expect(levar).toBeDisabled();
  await expect(page.getByText(/^Sem internet, os itens não vão/)).toBeVisible();
  await respirar(page);
  await botao(page, 'Duplicar').click();
  await expect(titulo(page, 'Pedido da semana (cópia)')).toBeVisible();
  await expect(morango(page)).toHaveCount(0);
  await semInternet(page, false);
  await tudoEnviado(page);
  expect(await copiaDe(e)).toHaveLength(1);
});

test('a busca dos itens falha: nada é duplicado, a tela diz, e tentar de novo funciona', async ({ page }) => {
  const uid = await abrir(page, pessoa('Bia'));
  const e = await montar([membro(uid, 'Bia')], { 'espacos/s1': espaco('Loja A', { criadores: [uid] }), 'listas/l1': lista([uid]), ...MORANGO });
  await expect(elo(page, 'Pedido da semana')).toBeVisible();
  await page.goto('/lista/l1/duplicar');
  await expect(botao(page, 'Duplicar')).toBeVisible();
  // A conexão cai sem o aparelho perceber.
  await page.route(/:8080\//, (r) => r.abort());
  await botao(page, 'Duplicar').click();
  await expect(page.getByText('Buscando os itens…')).toBeVisible();
  await expect(page.getByText(/^Não foi possível buscar os itens, e nada foi duplicado\./)).toBeVisible({ timeout: 30_000 });
  expect(await copiaDe(e)).toEqual([]);
  await page.unroute(/:8080\//);
  // O Firestore leva alguns segundos para notar que a rede voltou; até lá, a tela repete que não deu.
  await expect(async () => {
    if (await botao(page, 'Duplicar').isVisible()) await botao(page, 'Duplicar').click();
    await expect(titulo(page, 'Pedido da semana (cópia)')).toBeVisible({ timeout: 1000 });
  }).toPass();
  await tudoEnviado(page);
  expect(await copiaDe(e)).toHaveLength(1);
});

test('a cópia recusada diz o nome dos itens, também o que vem de outra lista', async ({ page }) => {
  const uid = await abrir(page, pessoa('Bia'));
  const e = await montar([membro(uid, 'Bia')], {
    'espacos/s1': espaco('Loja A', { criadores: [uid] }), 'listas/l1': lista([uid], PUXA), 'listas/p1': lista([uid], { nome: 'Produtos', espacoId: 's2' }),
    'listas/p1/itens/m': itemDe('olga', { produto: 'Morango' }, 6), 'listas/l1/itens/i1': itemDe('olga', { produto: 'm' }, 6),
  });
  await elo(page, 'Pedido da semana').click();
  await expect(morango(page)).toBeVisible();
  await abrirMenu(page);
  await elo(page, 'Duplicar lista').click();
  // Os itens chegam, mas a gravação fica presa no aparelho até Bia não poder mais criar listas.
  await page.route(/\/Write\/channel/, (r) => r.abort());
  await respirar(page);
  await botao(page, 'Duplicar').click();
  await expect(titulo(page, 'Pedido da semana (cópia)')).toBeVisible();
  await mudar(`${e}/espacos/s1`, { criadores: [] });
  await page.unroute(/\/Write\/channel/);
  await expect(page.getByText(/Cópia de Morango para a lista Pedido da semana \(cópia\)/)).toBeVisible({ timeout: 30_000 });
  expect(await copiaDe(e)).toEqual([]);
});

test('sem papel em Produtos, avisa antes qual campo não vai; com papel, não há o que avisar', async ({ page }) => {
  const uid = await abrir(page, pessoa('Loja'));
  const e = await montar([membro(uid, 'Loja A')], {
    'espacos/s1': espaco('Loja A', { criadores: [uid] }), 'listas/l1': lista([uid], PUXA), 'listas/p1': lista([], { nome: 'Produtos', espacoId: 's2', leitoresRef: [uid] }),
  });
  await expect(elo(page, 'Pedido da semana')).toBeVisible();
  await page.goto('/lista/l1/duplicar');
  const recado = page.getByText(/^O campo Produto não vai na cópia: ele vem da lista Produtos, que não foi liberada para você\./);
  await expect(recado).toBeVisible();
  await mudar(`${e}/listas/p1`, { papeis: { [uid]: 'leitor' }, leitores: [uid] });
  await expect(recado).toHaveCount(0);
  await page.getByRole('checkbox', { name: /^Levar os itens/ }).uncheck();
  await botao(page, 'Duplicar').click();
  await expect(titulo(page, 'Pedido da semana (cópia)')).toBeVisible();
  await tudoEnviado(page);
  expect((await copiaDe(e))[0]).toMatchObject({ papeis: { [uid]: 'editor' }, leitores: [uid], estruturaPor: uid, campos: [{ id: 'produto', listaRef: 'p1' }, { id: 'quantidade' }] });
});

// ---------- Arquivar ----------

test('arquivar: sai do início, fica em Arquivadas, abre só para leitura, e desarquivar devolve', async ({ page }) => {
  const uid = await abrir(page, pessoa('Ana'));
  const e = await montar([membro(uid, 'Ana', true)], { 'espacos/s1': espaco('Loja A'), 'listas/l1': lista([]), ...MORANGO });
  await expect(elo(page, 'Pedido da semana')).toBeVisible();
  await expect(elo(page, 'Arquivadas')).toHaveCount(0);
  await elo(page, 'Pedido da semana').click();
  await expect(morango(page)).toBeVisible();
  await abrirMenu(page);
  await botao(page, 'Arquivar lista').click();
  await expect(page.getByText('Lista arquivada: só para leitura.')).toBeVisible();
  await expect(botao(page, 'Opções da lista')).toBeFocused(); // quem abriu o menu
  await expect(morango(page)).toBeVisible();
  await abrirMenu(page);
  for (const nome of ['Novo item', /^Baixa de tudo/, /^Aumentar/, 'Arquivar lista']) await expect(botao(page, nome)).toHaveCount(0);
  for (const nome of ['Compartilhar', 'Editar campos']) await expect(elo(page, nome)).toHaveCount(0);
  await expect(elo(page, 'Duplicar lista')).toBeVisible();
  await fecharFolha(page);
  await tudoEnviado(page);
  expect((await ler(`${e}/listas/l1`))!.arquivada).toBe(true);

  await botao(page, 'Voltar').click();
  await expect(titulo(page, 'Loja A')).toBeVisible();
  await expect(elo(page, 'Pedido da semana')).toHaveCount(0);
  await elo(page, 'Arquivadas').click();
  await expect(page.getByRole('list', { name: 'Listas' }).getByText('Loja A')).toBeVisible();
  for (const parte of ['campos', 'compartilhar']) {
    await page.goto(`/lista/l1/${parte}`);
    await expect(page.getByText(/^Esta lista está arquivada: só para leitura\./)).toBeVisible();
  }
  await page.goto('/arquivadas');
  await elo(page, /^Pedido da semana/).click();
  await respirar(page);
  await botao(page, 'Desarquivar').click();
  await expect(botao(page, 'Novo item')).toBeVisible();
  await tudoEnviado(page);
  await page.goto('/arquivadas');
  await expect(page.getByText('Nada arquivado.')).toBeVisible();
});

test('arquivada com a lista aberta em outro aparelho: a tela muda na hora, e os toques em [+] e a baixa feita sem internet não se perdem', async ({ page }) => {
  const uid = await abrir(page, pessoa('Bia'));
  const e = await montar([membro(uid, 'Bia')], { 'espacos/s1': espaco('Loja A'), 'listas/l1': lista([uid]), ...MORANGO, 'listas/l1/itens/i2': itemDe('olga', { produto: 'Uva' }, 4) });
  await elo(page, 'Pedido da semana').click();
  await expect(morango(page)).toBeVisible();
  await semInternet(page, true);
  await botao(page, /^Baixa de tudo: Uva/).click();
  await semInternet(page, false);
  await botao(page, 'Aumentar o pedido de Morango').click();
  await mudar(`${e}/listas/l1`, { arquivada: true });
  await expect(page.getByText('Lista arquivada: só para leitura.')).toBeVisible({ timeout: 20_000 });
  await expect(botao(page, 'Desarquivar')).toHaveCount(0); // não organiza nem criou
  await expect(botao(page, 'Desfazer')).toHaveCount(0);
  // Os toques em [+] são juntados por 0,8 s antes de gravar.
  await expect.poll(async () => (await ler(`${e}/listas/l1/itens/i1`))!.pedida).toBe(7000);
  await tudoEnviado(page);
  await expect(page.getByText(/não foi aceita/)).toBeHidden();
  expect((await ler(`${e}/listas/l1/itens/i2`))!.baixada).toBe(4000);
  await morango(page).getByRole('button', { name: /Ver histórico$/ }).click();
  await expect(folha(page).getByRole('listitem')).toHaveCount(1); // o cenário nasce sem o registro da criação
});

test('quem criou e não organiza também arquiva e desarquiva', async ({ page }) => {
  const uid = await abrir(page, pessoa('Loja'));
  const e = await montar([membro(uid, 'Loja A')], { 'espacos/s1': espaco('Loja A'), 'listas/l1': lista([uid], { criadoPor: uid }) });
  await elo(page, 'Pedido da semana').click();
  await abrirMenu(page);
  await botao(page, 'Arquivar lista').click();
  await expect(botao(page, 'Desarquivar')).toBeVisible();
  await tudoEnviado(page);
  expect((await ler(`${e}/listas/l1`))!.arquivada).toBe(true);
  await respirar(page);
  await botao(page, 'Desarquivar').click();
  await abrirMenu(page);
  await expect(botao(page, 'Arquivar lista')).toBeVisible();
  await tudoEnviado(page);
  await expect(page.getByText(/não foi aceita/)).toBeHidden();
});

test('espaço vazio arquivado sai do início e volta por Arquivadas', async ({ page }) => {
  const uid = await abrir(page, pessoa('Ana'));
  const e = await montar([membro(uid, 'Ana', true)], { 'espacos/s1': espaco('Loja A'), 'espacos/s2': espaco('Loja B', { ordem: 2 }), 'listas/l1': lista([]) });
  await elo(page, 'Compartilhar o espaço Loja B').click();
  await respirar(page); // o botão aparece no lugar do toque anterior
  await botao(page, 'Arquivar espaço').click();
  await expect(botao(page, 'Desarquivar espaço')).toBeVisible();
  await tudoEnviado(page);
  expect((await ler(`${e}/espacos/s2`))!.arquivado).toBe(true);
  await botao(page, 'Voltar').click();
  await expect(titulo(page, 'Loja A')).toBeVisible();
  await expect(titulo(page, 'Loja B')).toHaveCount(0);
  await respirar(page);
  await elo(page, 'Arquivadas').click();
  await respirar(page);
  await botao(page, 'Desarquivar o espaço Loja B').click();
  await expect(page.getByText('Nada arquivado.')).toBeVisible();
  await expect(titulo(page, 'Arquivadas')).toBeFocused();
  await botao(page, 'Voltar').click();
  await expect(titulo(page, 'Loja B')).toBeVisible();
});

// ---------- Mudar o nome da lista e do espaço ----------

const trocarNome = async (page: Page, de: string, nome: string) => {
  if (de === 'da lista') await abrirMenu(page);
  await botao(page, `Mudar nome ${de}`).click();
  await folha(page).getByRole('textbox', { name: `Nome ${de}` }).fill(nome);
  await botao(page, 'Salvar').click();
  await expect(folha(page)).toBeHidden();
  await expect(botao(page, de === 'da lista' ? 'Opções da lista' : `Mudar nome ${de}`)).toBeFocused();
};

test('nome novo da lista e do espaço, sem internet: aparece no topo, no início, no campo puxado e em Arquivadas, sem recarregar', async ({ page }) => {
  const uid = await abrir(page, pessoa('Ana'));
  const e = await montar([membro(uid, 'Ana', true)], {
    'espacos/s1': espaco('Loja A'), 'espacos/s2': espaco('Fábrica', { ordem: 2 }), 'listas/l1': lista([], PUXA), 'listas/p1': lista([], { nome: 'Produtos', espacoId: 's2' }),
  });
  // Abre o pedido uma vez, para a lista puxada já estar no aparelho.
  await elo(page, 'Pedido da semana').click();
  await abrirMenu(page);
  await elo(page, 'Editar campos').click();
  await expect(page.getByText('Itens da lista Produtos')).toBeVisible();
  await botao(page, 'Voltar').click();
  await botao(page, 'Voltar').click();
  await semInternet(page, true);

  await elo(page, 'Produtos').click();
  await trocarNome(page, 'da lista', '  Sabores ');
  await expect(titulo(page, 'Sabores')).toBeVisible();
  await botao(page, 'Voltar').click();
  await expect(elo(page, 'Sabores')).toBeVisible();
  await elo(page, 'Pedido da semana').click();
  await abrirMenu(page);
  await elo(page, 'Editar campos').click();
  await expect(page.getByText('Itens da lista Sabores')).toBeVisible();
  await botao(page, 'Voltar').click();
  await botao(page, 'Voltar').click();

  await elo(page, 'Compartilhar o espaço Fábrica').click();
  await trocarNome(page, 'do espaço', 'Cozinha');
  await expect(page.getByText('Espaço Cozinha', { exact: true })).toBeVisible();
  await botao(page, 'Voltar').click();
  await expect(titulo(page, 'Cozinha')).toBeVisible();
  await elo(page, 'Sabores').click();
  await respirar(page); // o botão aparece no lugar do toque anterior
  await abrirMenu(page);
  await botao(page, 'Arquivar lista').click();
  await expect(botao(page, 'Desarquivar')).toBeVisible();
  await abrirMenu(page);
  await expect(botao(page, 'Mudar nome da lista')).toHaveCount(0);
  await fecharFolha(page);
  await botao(page, 'Voltar').click();
  await respirar(page);
  await elo(page, 'Arquivadas').click();
  await expect(page.getByRole('link', { name: /^Sabores/ })).toContainText('Cozinha');

  await semInternet(page, false);
  await tudoEnviado(page);
  await expect(page.getByText(/não foi aceita|não foram aceitas/)).toBeHidden();
  expect(await ler(`${e}/listas/p1`)).toMatchObject({ nome: 'Sabores', espacoId: 's2', arquivada: true });
  expect(await ler(`${e}/espacos/s2`)).toMatchObject({ nome: 'Cozinha', arquivado: false });
});

test('quem criou e não organiza muda o nome da lista; sem o acesso, a mudança é recusada e avisada', async ({ page }) => {
  const uid = await abrir(page, pessoa('Loja'));
  const e = await montar([membro(uid, 'Loja A')], { 'espacos/s1': espaco('Loja A'), 'listas/l1': lista([uid], { criadoPor: uid }) });
  await elo(page, 'Pedido da semana').click();
  await trocarNome(page, 'da lista', 'Pedido de quinta');
  await tudoEnviado(page);
  expect((await ler(`${e}/listas/l1`))!.nome).toBe('Pedido de quinta');
  await semInternet(page, true);
  await trocarNome(page, 'da lista', 'Pedido de sexta');
  await mudar(`${e}/listas/l1`, { papeis: {}, leitores: [] });
  await semInternet(page, false);
  await expect(page.getByText('1 alteração não foi aceita: Mudança do nome da lista Pedido de quinta para Pedido de sexta')).toBeVisible({ timeout: 20_000 });
  expect((await ler(`${e}/listas/l1`))!.nome).toBe('Pedido de quinta');
});

// ---------- Mudar a lista de espaço ----------

test('mudar a lista de espaço, com o servidor de verdade: a tela diz quem ganha e quem perde, e é o que acontece', async ({ page, browser }) => {
  const uid = await abrir(page, pessoa('Ana'));
  const [bia, caio, duda] = [await outra(browser, 'Bia'), await outra(browser, 'Caio'), await outra(browser, 'Duda')];
  const e = await montar([membro(uid, 'Ana', true), membro(bia.uid, 'Bia'), membro(caio.uid, 'Caio'), membro(duda.uid, 'Duda')], {
    'espacos/s1': espaco('Loja A', { papeis: { [bia.uid]: 'baixa' } }), 'espacos/s2': espaco('Fábrica', { ordem: 2, papeis: { [caio.uid]: 'leitor' } }),
    'espacos/s3': espaco('Estoque', { ordem: 3 }), 'espacos/s4': espaco('Antigo', { ordem: 4, arquivado: true }),
    'listas/l1': lista([duda.uid], { ...PUXA, estruturaPor: uid, criadoPor: uid }),
    'listas/p1': lista([], { nome: 'Produtos', espacoId: 's3', estruturaPor: uid, criadoPor: uid }),
    'listas/p1/itens/m': itemDe(uid, { produto: 'Morango' }), 'listas/l1/itens/i1': itemDe(uid, { produto: 'm' }, 6),
  });
  const servidor = await ligarServidor(e);
  await elo(bia.page, 'Pedido da semana').click();
  await expect(morango(bia.page)).toBeVisible({ timeout: 20_000 }); // o nome vem de Produtos, que ela só lê por esta lista
  await expect(caio.page.getByText('Nenhuma lista foi liberada para você ainda.')).toBeVisible();

  await elo(page, 'Pedido da semana').click();
  await abrirMenu(page);
  await botao(page, 'Mudar de espaço').click();
  await expect(folha(page).getByRole('radio')).toHaveCount(3);
  await expect(papel(page, 'Loja A')).toBeChecked();
  await papel(page, 'Fábrica').check();
  await expect(folha(page).getByText('Passa a ver a lista: Caio (Leitor).')).toBeVisible();
  await expect(folha(page).getByText('Deixa de ver a lista: Bia.')).toBeVisible();
  await respirar(page);
  await botao(page, 'Salvar').click();
  await expect(folha(page)).toBeHidden();
  await expect(botao(page, 'Opções da lista')).toBeFocused();

  await expect(bia.page.getByText('Você não tem mais acesso a esta lista.')).toBeVisible({ timeout: 20_000 });
  await expect(bia.page.getByText('Morango')).toHaveCount(0);
  await elo(caio.page, 'Pedido da semana').click({ timeout: 20_000 });
  await expect(morango(caio.page)).toBeVisible({ timeout: 20_000 });
  await elo(duda.page, 'Pedido da semana').click();
  await expect(botao(duda.page, 'Novo item')).toBeVisible(); // o papel direto continua
  await botao(page, 'Voltar').click();
  await expect(page.getByRole('region', { name: 'Fábrica' }).or(page.locator('section', { has: titulo(page, 'Fábrica') })).getByRole('link', { name: 'Pedido da semana', exact: true })).toBeVisible();
  await tudoEnviado(page);
  expect(await servidor.parar()).toEqual([]);
  expect(await ler(`${e}/listas/l1`)).toMatchObject({ espacoId: 's2', papeis: { [duda.uid]: 'editor' }, papeisEspaco: { [caio.uid]: 'leitor' } });
  expect([...(await ler(`${e}/listas/p1`))!.leitoresRef].sort()).toEqual([caio.uid, duda.uid].sort());
  for (const p of [bia, caio, duda]) await p.page.context().close();
});

test('mudar de espaço sem internet: o início acompanha na hora, e a mudança recusada é avisada', async ({ page }) => {
  const uid = await abrir(page, pessoa('Ana'));
  const e = await montar([membro(uid, 'Ana', true)], { 'espacos/s1': espaco('Loja A'), 'espacos/s2': espaco('Fábrica', { ordem: 2 }), 'listas/l1': lista([]) });
  await elo(page, 'Pedido da semana').click();
  await semInternet(page, true);
  await abrirMenu(page);
  await botao(page, 'Mudar de espaço').click();
  await papel(page, 'Fábrica').check();
  await expect(folha(page).getByText('Ninguém passa a ver nem deixa de ver a lista.')).toBeVisible();
  await respirar(page);
  await botao(page, 'Salvar').click();
  await botao(page, 'Voltar').click();
  await expect(page.locator('section', { has: titulo(page, 'Fábrica') }).getByRole('link', { name: 'Pedido da semana', exact: true })).toBeVisible();
  await mudar(`${e}/membros/${uid}`, { organizador: false });
  await semInternet(page, false);
  await expect(page.getByText('1 alteração não foi aceita: Mudança da lista Pedido da semana para o espaço Fábrica')).toBeVisible({ timeout: 20_000 });
  expect((await ler(`${e}/listas/l1`))!.espacoId).toBe('s1');
});

// ---------- Logo depois de sair da lista (as buscas dela seguem ligadas por 60 s) ----------

test('arquivada por outra pessoa logo depois de sair: some do início e reabre só para leitura', async ({ page }) => {
  const uid = await abrir(page, pessoa('Bia'));
  const e = await montar([membro(uid, 'Bia')], { 'espacos/s1': espaco('Loja A'), 'listas/l1': lista([uid]), 'listas/l2': lista([uid], { nome: 'Compras' }), ...MORANGO });
  await elo(page, 'Pedido da semana').click();
  await expect(morango(page)).toBeVisible();
  await botao(page, 'Voltar').click();
  await expect(elo(page, 'Compras')).toBeVisible();
  await mudar(`${e}/listas/l1`, { arquivada: true });
  await expect(elo(page, 'Pedido da semana')).toHaveCount(0);
  await elo(page, 'Arquivadas').click();
  await elo(page, /^Pedido da semana/).click();
  await expect(page.getByText('Lista arquivada: só para leitura.')).toBeVisible();
  await expect(morango(page)).toBeVisible();
  for (const nome of ['Novo item', /^Baixa de tudo/, /^Aumentar/, 'Desarquivar']) await expect(botao(page, nome)).toHaveCount(0);
  await mudar(`${e}/listas/l1/itens/i1`, { pedida: 9000 }); // e a lista continua viva
  await expect(morango(page).getByText('9', { exact: true })).toBeVisible();
});

/** Anota se algo que casa com o texto aparece na tela, em letras ou no nome de um botão, mesmo por um instante. */
const vigiar = (page: Page, proibido: string) => page.evaluate((p) => {
  sessionStorage.removeItem('piscou');
  const olhar = () => {
    const nomes = [...document.querySelectorAll('main button')].map((b) => b.getAttribute('aria-label') ?? '');
    const achado = [document.body.innerText, ...nomes].join('\n').match(new RegExp(p));
    if (achado) sessionStorage.setItem('piscou', achado[0]);
  };
  olhar();
  new MutationObserver(olhar).observe(document, { childList: true, subtree: true, characterData: true, attributes: true });
}, proibido);
const piscou = (page: Page) => page.evaluate(() => sessionStorage.getItem('piscou'));

for (const via of ['direto', 'pelo espaço'] as const) {
  /** Bia edita a lista, abre, sai pelo Voltar do aparelho, e Ana muda o acesso dela pelas telas de compartilhar. */
  async function sairEMudar(page: Page, browser: Browser, novo: 'Sem acesso' | 'Leitor' | 'Só dá baixa') {
    const ana = await abrir(page, pessoa('Ana'));
    const { page: daBia, uid: bia } = await outra(browser, 'Bia');
    const direto = via === 'direto';
    const e = await montar([membro(ana, 'Ana', true), membro(bia, 'Bia')], {
      'espacos/s1': espaco('Loja A', { papeis: direto ? {} : { [bia]: 'editor' } }), 'espacos/s2': espaco('Fábrica', { ordem: 2 }),
      'listas/l1': lista(direto ? [bia] : [], direto ? {} : { papeisEspaco: { [bia]: 'editor' }, leitores: [bia] }),
      'listas/l2': lista([bia], { nome: 'Compras', espacoId: 's2' }), ...MORANGO,
    });
    // Ana já deixa a tela pronta, para tudo caber nos 60 segundos.
    await elo(page, direto ? 'Pedido da semana' : 'Compartilhar o espaço Loja A').click();
    if (direto) { await abrirMenu(page); await elo(page, 'Compartilhar').click(); }
    await alterar(page, 'Bia').click();
    await respirar(page);
    await papel(page, novo).check();

    await elo(daBia, 'Pedido da semana').click();
    await expect(botao(daBia, 'Novo item')).toBeVisible();
    await expect(morango(daBia)).toBeVisible();
    await daBia.goBack();
    await expect(elo(daBia, 'Compras')).toBeVisible();
    const saiu = Date.now();

    await botao(page, 'Salvar').click();
    await tudoEnviado(page);
    const id = { Leitor: 'leitor', 'Só dá baixa': 'baixa', 'Sem acesso': null }[novo];
    if (!direto) { // o que a função do servidor faz quando o papel no espaço muda
      expect((await ler(`${e}/espacos/s1`))!.papeis).toEqual(id ? { [bia]: id } : {});
      await mudar(`${e}/listas/l1`, { papeisEspaco: id ? { [bia]: id } : {}, leitores: id ? [bia] : [] });
    }
    // As listas da Bia vêm numa busca só: se esta mudança, mais nova, chegou, a do acesso também chegou.
    await mudar(`${e}/listas/l2`, { nome: 'Compras do mês' });
    await expect(elo(daBia, 'Compras do mês')).toBeVisible();
    return { daBia, bia, e, saiu };
  }

  test(`perde o acesso (${via}) logo depois de sair: reabrir não mostra nada da lista, nem de relance`, async ({ page, browser }) => {
    const { daBia, bia, e, saiu } = await sairEMudar(page, browser, 'Sem acesso');
    await expect(elo(daBia, 'Pedido da semana')).toHaveCount(0);
    await vigiar(daBia, 'Morango|Pedido da semana|Novo item');
    const semNada = async () => {
      await expect(daBia.getByText(/não tem (mais )?acesso a (esta lista|ela)/)).toBeVisible();
      await daBia.waitForTimeout(1000); // tempo para algo atrasado chegar
      expect(await piscou(daBia)).toBeNull();
    };
    await daBia.goForward();
    await semNada();
    // De novo, agora com a recusa do servidor. O emulador só confere de novo quem já está ouvindo quando a ligação volta.
    await daBia.goBack();
    await expect(elo(daBia, 'Compras do mês')).toBeVisible();
    await semInternet(daBia, true);
    await semInternet(daBia, false);
    await daBia.goForward();
    await semNada();
    expect(Date.now() - saiu).toBeLessThan(60_000);
    // Com o acesso de volta, a recusa não fica grudada.
    await mudar(`${e}/listas/l1`, { papeis: { [bia]: 'leitor' }, leitores: [bia] });
    await expect(morango(daBia)).toBeVisible({ timeout: 20_000 });
    await daBia.context().close();
  });

  for (const [novo, proibido] of [['Leitor', 'Novo item|Aumentar|Diminuir|Baixa de tudo|Excluídos'], ['Só dá baixa', 'Novo item|Aumentar|Diminuir|Excluídos']] as const) {
    test(`passa a "${novo}" (${via}) logo depois de sair: reabrir mostra só os botões do papel novo`, async ({ page, browser }) => {
      const { daBia, saiu } = await sairEMudar(page, browser, novo);
      await vigiar(daBia, proibido);
      await daBia.goForward();
      await expect(morango(daBia)).toBeVisible();
      await expect(botao(daBia, /^Baixa de tudo: Morango/)).toHaveCount(novo === 'Leitor' ? 0 : 1);
      await daBia.waitForTimeout(1000);
      expect(await piscou(daBia)).toBeNull();
      expect(Date.now() - saiu).toBeLessThan(60_000);
      if (novo === 'Só dá baixa') {
        await botao(daBia, /^Baixa de tudo: Morango/).click();
        await tudoEnviado(daBia);
        await expect(daBia.getByText(/não foi aceita/)).toBeHidden();
      }
      await daBia.context().close();
    });
  }
}

// ---------- Toque duplo, medidas e capturas ----------

test('toque duplo em qualquer botão destas telas não aciona o que aparece debaixo do dedo', async ({ page }) => {
  const uid = await abrir(page, pessoa('Ana'));
  const e = await montar([membro(uid, 'Ana', true), ...Array.from({ length: 12 }, (_, i) => membro(`p${i}`, `Pessoa ${i + 10}`))], {
    'espacos/s1': espaco('Loja A'), 'espacos/s2': espaco('Fábrica', { ordem: 2 }), 'listas/l1': lista([]), ...MORANGO,
  });
  await expect(elo(page, 'Compartilhar o espaço Loja A')).toBeVisible();
  const duplo = async (alvo: ReturnType<typeof botao>) => {
    await alvo.scrollIntoViewIfNeeded();
    const c = (await alvo.boundingBox())!;
    await page.mouse.click(c.x + c.width / 2, c.y + c.height / 2, { clickCount: 2, delay: 20 });
    await respirar(page);
  };
  await duplo(elo(page, 'Compartilhar o espaço Loja A'));
  await expect(folha(page)).toBeHidden();
  for (let i = 10; i < 22; i++) {
    await duplo(alterar(page, `Pessoa ${i}`));
    await expect(papel(page, 'Sem acesso')).toBeChecked();
    await duplo(botao(page, i % 2 ? 'Salvar' : 'Fechar'));
    await expect(folha(page)).toBeHidden();
  }
  await duplo(botao(page, 'Mudar nome do espaço'));
  await duplo(botao(page, 'Salvar'));
  await expect(folha(page)).toBeHidden();
  await duplo(botao(page, 'Arquivar espaço'));
  await expect(botao(page, 'Desarquivar espaço')).toBeVisible();
  await page.goto('/lista/l1');
  await expect(morango(page)).toBeVisible();
  await abrirMenu(page);
  await duplo(botao(page, 'Mudar nome da lista'));
  await duplo(botao(page, 'Salvar'));
  await expect(folha(page)).toBeHidden();
  await abrirMenu(page);
  await duplo(botao(page, 'Mudar de espaço'));
  await duplo(botao(page, 'Salvar'));
  await expect(folha(page)).toBeHidden();
  await abrirMenu(page);
  await duplo(botao(page, 'Arquivar lista'));
  await expect(page.getByText('Lista arquivada: só para leitura.')).toBeVisible();
  await duplo(botao(page, 'Desarquivar'));
  await abrirMenu(page);
  await expect(botao(page, 'Arquivar lista')).toBeVisible();
  await tudoEnviado(page);
  expect(await ler(`${e}/listas/l1`)).toMatchObject({ arquivada: false, papeis: {} });
  expect(await ler(`${e}/espacos/s1`)).toMatchObject({ arquivado: true, papeis: {}, criadores: [] });
});

test('histórico: toque duplo em "Desfazer" desfaz só aquela baixa', async ({ page }) => {
  const uid = await abrir(page, pessoa('Ana'));
  const e = await montar([membro(uid, 'Ana')], { 'espacos/s1': espaco('Loja A'), 'listas/l1': lista([uid]), ...MORANGO });
  await elo(page, 'Pedido da semana').click();
  for (const n of ['1', '2']) {
    await botao(page, /^Morango(, [^:]+)?: falta/).click();
    await folha(page).getByRole('textbox').fill(n);
    await folha(page).getByRole('textbox').press('Enter');
    await tudoEnviado(page);
    await respirar(page);
  }
  await morango(page).getByRole('button', { name: /Ver histórico$/ }).click();
  const desfazer = folha(page).getByRole('button', { name: /^Desfazer:/ });
  await expect(desfazer).toHaveCount(2);
  await respirar(page);
  const c = (await desfazer.last().boundingBox())!;
  await page.mouse.click(c.x + c.width / 2, c.y + c.height / 2);
  await expect(desfazer).toHaveCount(1); // o estorno entrou no alto, e a outra baixa desceu
  await page.mouse.click(c.x + c.width / 2, c.y + c.height / 2, { clickCount: 2 });
  await respirar(page);
  await tudoEnviado(page);
  expect((await ler(`${e}/listas/l1/itens/i1`))!.baixada).toBe(2000);
});

const COMPRIDO = 'Distribuidora Interestadual de Sorvetes Artesanais Supercalifragilisticoespialido';
for (const [largura, fonte] of [[390, 16], [360, 16], [320, 16], [320, 32]] as const) {
  test(`tudo cabe com nomes compridos: ${largura}px, tamanho ${fonte}px`, async ({ page, context }) => {
    await page.setViewportSize({ width: largura, height: 740 });
    await (await context.newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: fonte } });
    const uid = await abrir(page, pessoa('Ana'));
    await usarLetra(page, 'larga');
    const e = await montar([membro(uid, COMPRIDO, true), membro('bia', `Bia ${COMPRIDO}`), membro('caio', COMPRIDO.replaceAll(' ', '')), membro('lia', `Lia ${COMPRIDO}`)], {
      'convites/lia@teste.com': convite('lia'),
      'espacos/s1': espaco(COMPRIDO, { papeis: { bia: 'baixa' }, criadores: ['bia'] }), 'espacos/s2': espaco(COMPRIDO, { ordem: 2, arquivado: true }),
      'espacos/s4': espaco(COMPRIDO.replaceAll(' ', ''), { ordem: 4, papeis: { caio: 'leitor', lia: 'leitor' } }),
      'listas/l1': lista(['bia'], { nome: COMPRIDO, ...PUXA, papeisEspaco: { bia: 'baixa' } }), 'listas/p1': lista([], { nome: COMPRIDO.replaceAll(' ', ''), espacoId: 's3' }),
    });
    const medir = async () => expect((await defeitos(page)).filter((d) => d !== 'a lista não apareceu' && d !== 'cortado: INPUT ""')).toEqual([]);
    await expect(elo(page, 'Arquivadas')).toBeVisible();
    await medir();
    await elo(page, COMPRIDO).click();
    await abrirMenu(page);
    await expect(botao(page, 'Arquivar lista')).toBeVisible();
    await medir();
    await abrirMenu(page);
    await botao(page, 'Mudar nome da lista').click();
    await folha(page).getByRole('textbox').fill('');
    await respirar(page);
    await botao(page, 'Salvar').click();
    await expect(page.getByText('Digite o nome da lista.')).toBeVisible();
    await medir();
    await page.keyboard.press('Escape');
    await abrirMenu(page);
    await botao(page, 'Mudar de espaço').click();
    await folha(page).getByRole('radio').nth(1).check();
    await expect(folha(page).getByText(/^Passa/)).toBeVisible();
    await medir();
    await page.keyboard.press('Escape');
    await abrirMenu(page);
    await elo(page, 'Compartilhar').click();
    await alterar(page, `Bia ${COMPRIDO}`).click();
    await medir();
    await page.keyboard.press('Escape');
    await expect(alterar(page, `Bia ${COMPRIDO}`)).toBeFocused();
    await medir();
    await botao(page, 'Voltar').click();
    await abrirMenu(page);
    await elo(page, 'Duplicar lista').click();
    await expect(botao(page, 'Duplicar')).toBeVisible();
    await medir();
    await botao(page, 'Voltar').click();
    await respirar(page);
    await abrirMenu(page);
    await botao(page, 'Arquivar lista').click();
    await expect(botao(page, 'Desarquivar')).toBeVisible();
    await medir();
    await botao(page, 'Voltar').click();
    await respirar(page);
    await page.getByRole('link', { name: /^Compartilhar o espaço/ }).first().click();
    await respirar(page);
    await botao(page, 'Mudar nome do espaço').click();
    await expect(folha(page).getByRole('textbox')).toBeVisible();
    await medir();
    await page.keyboard.press('Escape');
    await alterar(page, COMPRIDO.replaceAll(' ', '')).click();
    await respirar(page);
    await mudar(`${e}/listas/l1`, { arquivada: false });
    await folha(page).getByRole('checkbox', { name: 'Pode criar listas neste espaço' }).check();
    await expect(folha(page).getByRole('checkbox', { name: /^Deixar ver também/ })).toBeVisible();
    await medir();
    await page.keyboard.press('Escape');
    await medir();
    await mudar(`${e}/listas/l1`, { arquivada: true });
    await botao(page, 'Voltar').click();
    await elo(page, 'Arquivadas').click();
    await expect(page.getByRole('list', { name: 'Listas' })).toBeVisible();
    await medir();
  });
}
