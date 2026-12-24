// Confere o contraste das cores do tokens.css, no tema claro e no escuro.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');
const [claro = '', escuro = ''] = css.split('@media (prefers-color-scheme: dark)');
const ler = (parte: string) => Object.fromEntries([...parte.matchAll(/--cor-([\w-]+): (#[0-9a-f]{6})/g)].map((m) => [m[1]!, m[2]!]));
const temas = { claro: ler(claro), escuro: { ...ler(claro), ...ler(escuro) } }; // o que o escuro não troca vale o do claro

/** Brilho de uma cor, de 0 (preto) a 1 (branco), pela fórmula da norma de acessibilidade (WCAG). */
function brilho(cor: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(cor.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contraste(a: string, b: string): number {
  const [claroA, escuroA] = [brilho(a), brilho(b)].sort((x, y) => y - x);
  return (claroA! + 0.05) / (escuroA! + 0.05);
}

// [o que se lê, sobre o quê, mínimo]: 4,5 para texto; 3 para ícone e contorno.
const PARES: [frente: string, fundo: string, minimo: number][] = [
  ['texto', 'fundo', 4.5],
  ['texto', 'superficie', 4.5],
  ['texto', 'pilula', 4.5],
  ['texto-suave', 'fundo', 4.5],
  ['texto-suave', 'superficie', 4.5],
  ['texto-suave', 'pilula', 3],
  ['sobre-destaque', 'destaque', 4.5],
  ['fundo', 'texto', 4.5],
  ['pessoa-1-letra', 'pessoa-1', 4.5],
  ['pessoa-2-letra', 'pessoa-2', 4.5],
  ['pessoa-3-letra', 'pessoa-3', 4.5],
  ...Array.from({ length: 8 }, (_, i): [string, string, number] => [`sabor-${i}-letra`, `sabor-${i}`, 4.5]),
  ['menu-texto', 'menu', 4.5],
  ['menu-suave', 'menu', 4.5],
  ['menu-texto', 'menu-aceso', 4.5],
  ['menu-suave', 'menu-aceso', 4.5],
  ['destaque', 'superficie', 4.5],
  ['destaque', 'fundo', 3],
  ['destaque', 'trilho', 3],
  ['ligado', 'superficie', 4.5],
  ['ligado', 'fundo', 4.5],
  ['sobre-ligado', 'ligado', 4.5],
  ['erro', 'superficie', 4.5],
  ['erro', 'fundo', 4.5],
  ['borda', 'fundo', 3],
  ['borda', 'superficie', 3],
  ['borda', 'pilula', 3],
];

test('o desenho branco aparece sobre as oito cores fortes', () => {
  for (let i = 0; i < 8; i++) expect(contraste('#ffffff', temas.claro[`forte-${i}`]!)).toBeGreaterThanOrEqual(3);
});

for (const [tema, cores] of Object.entries(temas)) {
  test.each(PARES)(`contraste no tema ${tema}: %s sobre %s, pelo menos %s`, (frente, fundo, minimo) => {
    expect(cores[frente], frente).toBeDefined();
    expect(cores[fundo], fundo).toBeDefined();
    const valor = contraste(cores[frente]!, cores[fundo]!);
    expect(valor).toBeGreaterThanOrEqual(minimo);
  });
}
