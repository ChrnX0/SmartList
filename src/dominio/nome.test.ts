import { expect, test } from 'vitest';
import { erroNoNome, exigirNome, NOME_MAXIMO } from './nome';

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

test('comprido demais não serve, e o texto diz o limite', () => {
  expect(() => exigirNome(`${NO_LIMITE}a`)).toThrow(RangeError);
  expect(erroNoNome(`${NO_LIMITE}a`, 'da empresa')).toBe('Use até 80 letras no nome da empresa.');
});
