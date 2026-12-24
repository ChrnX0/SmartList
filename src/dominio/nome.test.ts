import { expect, test } from 'vitest';
import { erroNoNome, estaVazio, exigirNome, NOME_MAXIMO } from './nome';

const NO_LIMITE = 'a'.repeat(NOME_MAXIMO);

test('tira os espaços em volta e aceita até o limite', () => {
  expect(exigirNome('  Sorvetes da Ana ')).toBe('Sorvetes da Ana');
  expect(exigirNome(` ${NO_LIMITE} `)).toBe(NO_LIMITE);
  expect(erroNoNome(` ${NO_LIMITE} `, 'da empresa')).toBeNull();
});

test.each(['', '   ', '\n\t'])('vazio ou só espaços ("%s") não serve', (texto) => {
  expect(() => exigirNome(texto)).toThrow(RangeError);
  expect(erroNoNome(texto, 'da empresa')).toBe('Digite o nome da empresa.');
});

// Largura zero, junção de emoji, marca de direção, hífen opcional, seletor de variação, preenchimento coreano e braille vazio.
test.each(['\u200B', ' \u200B \u200D ', '\u2060\uFEFF', '\u200E\u00AD', '\uFE0F', '\u3164', '\u2800'])('só caracteres invisíveis não servem (%j)', (texto) => {
  expect(() => exigirNome(texto)).toThrow(RangeError);
  expect(erroNoNome(texto, 'da empresa')).toBe('Digite o nome da empresa.');
});

test('texto só com invisíveis está vazio; com algo à vista, não', () => {
  for (const texto of ['', '  ', '\u200B', ' \u2060\u3164 ']) expect(estaVazio(texto)).toBe(true);
  for (const texto of ['0', 'Loja \u200Bum', '👩‍🍳']) expect(estaVazio(texto)).toBe(false);
});

test.each(['👩‍🍳', '❤️', '🇧🇷', 'Açaí & Cia', 'Ac\u0327ai\u0301', '7', '...', 'Loja \u200Bum'])('o que se vê serve e fica como foi escrito ("%s")', (texto) => {
  expect(exigirNome(texto)).toBe(texto);
});

test('comprido demais não serve, e o texto diz o limite', () => {
  expect(() => exigirNome(`${NO_LIMITE}a`)).toThrow(RangeError);
  expect(erroNoNome(`${NO_LIMITE}a`, 'da empresa')).toBe('Use até 80 letras no nome da empresa.');
});
