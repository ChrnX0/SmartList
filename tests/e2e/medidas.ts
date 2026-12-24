// Confere medidas num navegador de verdade: nada cortado, nada fora da tela e tudo grande o bastante para o dedo.
import { expect, type Page } from '@playwright/test';

/**
 * Letras de largura conhecida, para o teste não depender das que a máquina tem. A Roboto só existe no Android:
 * iPhone, Windows e o robô do GitHub usam outras. As duas partem de Liberation Sans ou Arial, que têm a mesma largura
 * e estão em toda máquina de teste. A estreita mede como a Roboto; a larga, como a DejaVu ou a Verdana em negrito.
 */
const LETRAS = { estreita: 100, larga: 126 };
type Letra = keyof typeof LETRAS | 'do aparelho';

export async function usarLetra(page: Page, letra: Letra) {
  if (letra === 'do aparelho') return;
  await page.addStyleTag({ content: `
    @font-face { font-family: DeTeste; src: local('Liberation Sans'), local('Arial'); size-adjust: ${LETRAS[letra]}%; }
    :root { --fonte: DeTeste; }` });
  // Largura de um algarismo, em relação à altura da letra. Se a letra não carregar, o teste para aqui e diz por quê.
  const largura = await page.evaluate(async () => {
    await document.fonts.load('100px DeTeste');
    const tela = document.createElement('canvas').getContext('2d')!;
    tela.font = '100px DeTeste, monospace';
    return tela.measureText('0').width / 100;
  });
  expect(largura, 'largura da letra de teste').toBeCloseTo((0.556 * LETRAS[letra]) / 100, 2);
}

/** O que está errado nas medidas: rolagem de lado, texto cortado ou alvo de toque pequeno. */
export const defeitos = (page: Page) => page.evaluate(() => {
  const lista: string[] = [];
  const largura = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > largura) lista.push(`rola de lado: ${document.documentElement.scrollWidth}`);
  // Com o dedo, 40px. Com o mouse, os 24px da WCAG 2.5.8: a tela do computador é mais junta de propósito.
  const minimo = matchMedia('(pointer: coarse)').matches ? 39.5 : 23.5;
  if (!document.querySelector('main li, main [data-item]')) lista.push('a lista não apareceu');
  const visiveis = [...document.querySelectorAll<HTMLElement>('main *, #avisos *')].filter((e) => !e.closest('[inert], .so-leitor, .pular, option, svg') && e.getClientRects().length > 0);
  for (const e of visiveis) {
    const r = e.getBoundingClientRect();
    const nome = `${e.tagName} "${(e.getAttribute('aria-label') ?? e.textContent ?? '').slice(0, 40)}"`;
    // A faixa das visões rola para o lado de propósito: nela, sair da beira não é defeito.
    const rola = !!e.closest('[data-rola], .trilho, .colunas, .raias, .abas, .visoes');
    if (!rola && r.width > 0 && (r.left < -0.5 || r.right > largura + 0.5)) lista.push(`fora da tela: ${nome}`);
    if (!rola && e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1) lista.push(`cortado: ${nome}`);
    // Número que vaza do próprio botão: o começo some e ele parece outro número.
    const botao = e.parentElement?.closest('button')?.getBoundingClientRect();
    if (botao && (r.left < botao.left - 0.5 || r.right > botao.right + 0.5)) lista.push(`vaza do botão: ${nome}`);
    // O nome e a quantidade são texto dentro do cartão, e o cartão inteiro recebe o toque.
    // A caixa de marcar é pequena, mas o texto ao lado também recebe o toque: vale o tamanho do conjunto.
    const toque = e.matches('[type="checkbox"], [type="radio"]') ? e.closest('label')!.getBoundingClientRect() : r;
    if (e.matches('button:not(.nome, .quanto), input, select, textarea, a') && (toque.width < minimo || toque.height < minimo)) lista.push(`toque pequeno: ${nome} ${r.width}x${r.height}`);
  }
  // Dois botões da mesma linha nunca podem ocupar o mesmo lugar.
  for (const linha of document.querySelectorAll('li')) {
    if (linha.closest('[inert]')) continue;
    const caixas = [...linha.querySelectorAll('button:not(.nome, .quanto)')].map((b) => [b, b.getBoundingClientRect()] as const);
    caixas.forEach(([a, ra], i) => caixas.slice(i + 1).forEach(([b, rb]) => {
      if (Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left) > 1 && Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top) > 1) {
        lista.push(`sobrepostos: ${a.getAttribute('aria-label')} e ${b.getAttribute('aria-label')}`);
      }
    }));
  }
  return lista;
});
