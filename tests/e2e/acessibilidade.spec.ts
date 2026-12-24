// O app para quem não vê bem ou não usa o toque: conferência automática (axe) e a lista inteira só com o teclado.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { abrir, abrirMenu, abrirPedido, botao, elo, espaco, fecharFolha, itemDe, ler, lista, membro, montar, pessoa, titulo, tudoEnviado } from './apoio';

const folha = (page: Page) => page.getByRole('dialog');
const respirar = (page: Page) => page.waitForTimeout(550);

/** Só as falhas que impedem ou atrapalham muito. Nenhuma regra está desligada. */
async function conferir(page: Page, onde: string) {
  await page.waitForTimeout(400); // no meio de uma animação, a cor medida não é a final
  const { violations } = await new AxeBuilder({ page }).analyze();
  const graves = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect.soft(graves.map((v) => `${onde}: ${v.id}: ${v.nodes.map((n) => `${n.target.join(' ')} ${n.failureSummary}`).join(' | ')}`)).toEqual([]);
}

for (const tema of ['light', 'dark'] as const) {
  test.describe(tema === 'light' ? 'claro' : 'escuro', () => {
    test.use({ colorScheme: tema });

    test('entrar, empresa nova e início', async ({ page }) => {
      await page.goto('/');
      await expect(botao(page, 'Entrar com Google')).toBeVisible();
      await conferir(page, 'entrar');
      const uid = await abrir(page, pessoa('Ana'));
      await expect(botao(page, 'Criar empresa')).toBeVisible();
      await conferir(page, 'sem empresa');
      await montar([membro(uid, 'Ana', true), membro('bia', 'Bia Nogueira')], {
        'espacos/s1': espaco('Loja A'), 'espacos/s2': espaco('Fábrica', { ordem: 2 }), 'listas/l1': lista([uid]), 'listas/l2': lista([uid], { nome: 'Antiga', arquivada: true }),
      });
      await expect(elo(page, 'Pedido da semana')).toBeVisible();
      await conferir(page, 'início');
      await botao(page, 'Criar espaço').click();
      await expect(folha(page)).toBeVisible();
      await conferir(page, 'início, folha do espaço');
      await folha(page).getByRole('button', { name: 'Fechar' }).click();
      await botao(page, 'Mudar nome da empresa').click();
      await botao(page, 'Salvar').waitFor();
      await page.getByRole('textbox', { name: 'Nome da empresa' }).fill('');
      await botao(page, 'Salvar').click();
      await expect(page.getByText('Digite o nome da empresa.')).toBeVisible();
      await conferir(page, 'folha do nome da empresa, com erro');
    });

    test('lista, com a parte Avisos, os concluídos e cada folha', async ({ page }) => {
      await abrirPedido(page);
      await conferir(page, 'lista');
      await abrirMenu(page);
      await expect(titulo(page, 'Avisos')).toBeVisible();
      await conferir(page, 'opções da lista');
      await fecharFolha(page);
      await respirar(page);
      await page.getByRole('button', { name: /^Concluídos/ }).click();
      await expect(botao(page, 'Restaurar Abacaxi')).toBeVisible();
      await conferir(page, 'concluídos');
      await respirar(page);
      for (const [abre, o] of [[/^Chocolate(, [^:]+)?: falta/, 'baixa'], [/Chocolate\. Ver histórico$/, 'histórico'], ['Novo item', 'item novo']] as const) {
        await botao(page, abre).click();
        await expect(folha(page)).toBeVisible();
        await conferir(page, `folha: ${o}`);
        await folha(page).getByRole('button', { name: 'Fechar' }).click();
        await expect(folha(page)).toBeHidden();
        await respirar(page);
      }
      // O aviso com "Desfazer" depois de uma baixa.
      await botao(page, /^Baixa de tudo: Morango/).click();
      await expect(botao(page, 'Desfazer')).toBeVisible();
      await conferir(page, 'aviso de baixa');
    });

    test('compartilhar a lista e o espaço, com a folha do papel', async ({ page }) => {
      const uid = await abrir(page, pessoa('Ana'));
      await montar([membro(uid, 'Ana', true), membro('bia', 'Bia Nogueira'), membro('caio', 'Caio Prado')], {
        'espacos/s1': espaco('Loja A', { papeis: { caio: 'leitor' } }), 'listas/l1': lista(['bia'], { papeisEspaco: { caio: 'leitor' } }),
        'listas/l1/itens/i1': itemDe('bia', { produto: 'Morango' }, 6),
      });
      await expect(elo(page, 'Pedido da semana')).toBeVisible();
      for (const onde of ['/lista/l1/compartilhar', '/espaco/s1/compartilhar']) {
        await page.goto(onde);
        await expect(botao(page, 'Alterar acesso de Bia Nogueira')).toBeVisible();
        await conferir(page, onde);
        await botao(page, 'Alterar acesso de Caio Prado').click();
        await expect(folha(page).getByRole('radio').first()).toBeVisible();
        await conferir(page, `${onde}, folha`);
      }
    });
  });
}

// ---------- Só com o teclado ----------

/** O foco está em algo, com o contorno à mostra, e nada o cobre. */
async function focoVisivel(page: Page, onde: string) {
  await expect.poll(() => page.evaluate(() => {
    const e = document.activeElement;
    if (!e || e === document.body) return 'o foco se perdeu';
    const { outlineStyle, outlineWidth } = getComputedStyle(e);
    const r = e.getBoundingClientRect();
    const noMeio = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    // Título de tela e janela recebem o foco para o leitor de tela; não são botões e não levam contorno.
    // O botão do calendário fica dentro do campo de data: o contorno dele é do navegador (visto em captura), e a página não o alcança.
    const calendario = e.matches('input[type="date"]') && !e.matches(':focus');
    if (!calendario && (e as HTMLElement).tabIndex >= 0 && (outlineStyle === 'none' || parseFloat(outlineWidth) < 2)) return `sem contorno: ${e.outerHTML.slice(0, 120)}`;
    return noMeio && (e.contains(noMeio) || noMeio.contains(e)) ? 'visível' : `coberto ou fora da tela: ${e.outerHTML.slice(0, 120)}`;
  }), { message: onde }).toBe('visível');
}
const nomeDoFoco = (page: Page) => page.evaluate(() => {
  const e = document.activeElement as HTMLElement;
  return e.getAttribute('aria-label') ?? ((e as HTMLInputElement).labels?.[0]?.textContent || e.textContent!);
});

/** Aperta Tab até chegar a quem tem este nome, conferindo o foco em cada parada. */
async function irAte(page: Page, nome: string | RegExp, tecla = 'Tab') {
  const casa = (n: string) => (typeof nome === 'string' ? n === nome : nome.test(n));
  const passou: string[] = [];
  for (let i = 0; i < 80; i++) {
    const atual = await nomeDoFoco(page);
    if (casa(atual)) return;
    passou.push(atual.slice(0, 40));
    await page.keyboard.press(tecla);
    await focoVisivel(page, `${tecla} depois de ${passou.at(-1)}`);
  }
  throw new Error(`Não cheguei a ${nome}: ${passou.join(' > ')}`);
}

test('a lista inteira só com o teclado: abrir, incluir, mudar o pedido, dar baixa, desfazer, histórico e fechar', async ({ page }) => {
  const uid = await abrir(page, pessoa('Ana'));
  const e = await montar([membro(uid, 'Ana')], {
    'espacos/s1': espaco('Loja A'), 'listas/l1': lista([uid], { agrupamento: [] }),
    'listas/l1/itens/i1': itemDe(uid, { produto: 'Morango' }, 6), 'listas/l1/itens/i2': itemDe(uid, { produto: 'Uva' }, 3),
  });
  const tecla = async (t: string, onde: string) => { await page.keyboard.press(t); await focoVisivel(page, onde); };
  const item = (id: string) => ler(`${e}/listas/l1/itens/${id}`);
  await expect(elo(page, 'Pedido da semana')).toBeVisible();

  await irAte(page, 'Pedido da semana');
  await tecla('Enter', 'abrir a lista');
  await expect(titulo(page, 'Pedido da semana')).toBeFocused();
  await expect(botao(page, /^Morango(, [^:]+)?: faltam 6/)).toBeVisible();

  // Incluir. Esc com algo escrito pergunta; sem perder o que foi digitado.
  await irAte(page, 'Novo item');
  await tecla('Enter', 'abrir o item novo');
  await expect(page.getByRole('textbox', { name: 'Produto' })).toBeFocused();
  await page.keyboard.type('Coco');
  await tecla('Escape', 'pergunta antes de sair');
  await irAte(page, 'Continuar editando');
  await tecla('Enter', 'continuar editando');
  await irAte(page, 'Incluir item');
  await tecla('Enter', 'incluir');
  await expect(page.getByRole('textbox', { name: 'Produto' })).toBeFocused(); // pronta para o próximo
  await expect(folha(page).getByRole('status')).toContainText('Coco');
  await page.keyboard.press('Escape');
  await expect(folha(page)).toBeHidden();
  await expect(botao(page, /^Coco(, [^:]+)?: falta/)).toBeVisible();
  await focoVisivel(page, 'depois de incluir');

  // Mudar o pedido: o botão continua com o foco.
  await irAte(page, 'Aumentar o pedido de Morango', 'Tab');
  for (let i = 0; i < 2; i++) await tecla('Enter', 'aumentar');
  await expect(botao(page, /^Morango(, [^:]+)?: faltam 8/)).toBeVisible();
  await expect(botao(page, 'Aumentar o pedido de Morango')).toBeFocused();
  await irAte(page, 'Diminuir o pedido de Morango', 'Shift+Tab');
  await tecla('Space', 'diminuir');
  await expect(botao(page, /^Morango(, [^:]+)?: faltam 7/)).toBeVisible();

  // Baixa em parte: o foco volta para quem abriu.
  await irAte(page, /^Morango(, [^:]+)?: faltam 7.*Dar baixa em parte$/, 'Shift+Tab');
  await tecla('Enter', 'abrir a baixa');
  await expect(page.getByRole('textbox', { name: 'Quanto está saindo agora?' })).toBeFocused();
  await page.keyboard.type('2');
  await page.keyboard.press('Enter');
  await expect(folha(page)).toBeHidden();
  await expect(botao(page, /^Morango(, [^:]+)?: faltam 5/)).toBeFocused();
  await focoVisivel(page, 'depois da baixa em parte');
  await respirar(page);

  // Histórico: desfazer a baixa por ali, e Esc devolve o foco.
  await irAte(page, /em Morango\. Ver histórico$/, 'Shift+Tab');
  await tecla('Enter', 'abrir o histórico');
  await expect(botao(page, 'Desfazer: Ana deu baixa de 2')).toBeVisible();
  await irAte(page, 'Desfazer: Ana deu baixa de 2');
  await respirar(page);
  await tecla('Enter', 'desfazer pelo histórico');
  await expect(folha(page).getByRole('listitem').first()).toContainText('Ana desfez a baixa de 2');
  await focoVisivel(page, 'depois de desfazer no histórico');
  await tecla('Escape', 'fechar o histórico');
  await expect(folha(page)).toBeHidden();
  await expect(botao(page, /em Morango\. Ver histórico$/)).toBeFocused();
  await expect(botao(page, /^Morango(, [^:]+)?: faltam 7/)).toBeVisible();

  // Baixa de tudo: a linha sai, o foco não, e "Desfazer" traz de volta.
  await irAte(page, /^Baixa de tudo: Uva/);
  await tecla('Enter', 'baixa de tudo');
  await page.waitForTimeout(1000);
  await focoVisivel(page, 'depois que a linha saiu');
  await irAte(page, 'Desfazer');
  await tecla('Enter', 'desfazer');
  await expect(botao(page, /^Uva(, [^:]+)?: faltam 3/)).toBeVisible();
  await focoVisivel(page, 'depois de desfazer');

  await tudoEnviado(page);
  expect([await item('i1'), await item('i2')]).toMatchObject([{ pedida: 7000, baixada: 0 }, { pedida: 3000, baixada: 0 }]);
  await irAte(page, 'Voltar', 'Shift+Tab');
  await tecla('Enter', 'voltar');
  await expect(elo(page, 'Pedido da semana')).toBeFocused();
});
