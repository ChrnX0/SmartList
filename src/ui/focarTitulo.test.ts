// @vitest-environment jsdom
import { afterEach, expect, test } from 'vitest';
import { focarTitulo } from './focarTitulo';

const tela = (texto: string) => { document.body.innerHTML = `<h1 id="titulo" tabindex="-1">${texto}</h1><button>Outro</button>`; };
const mutacoes = () => new Promise((sim) => setTimeout(sim, 0));
const focado = () => document.activeElement?.textContent;
afterEach(() => { document.dispatchEvent(new Event('pointerdown')); document.body.innerHTML = ''; });

test('a tela de espera sai, e o foco passa para o título da que entra, quantas vezes for', async () => {
  tela('Procurando');
  focarTitulo();
  expect(focado()).toBe('Procurando');
  tela('Carregando');
  await mutacoes();
  expect(focado()).toBe('Carregando');
  tela('Listas');
  await mutacoes();
  expect(focado()).toBe('Listas');
});

test('depois que a pessoa toca ou digita, nada puxa o foco dela', async () => {
  tela('Carregando');
  focarTitulo();
  document.dispatchEvent(new Event('keydown'));
  tela('Listas');
  await mutacoes();
  expect(document.activeElement).toBe(document.body);
});
