import { expect, test } from 'vitest';
import { lerEmail, nomeOuEmail } from './convite';

test.each([
  ['bia@teste.com', 'bia@teste.com'],
  ['  Bia@Teste.com ', 'bia@teste.com'],
  ['bia.nogueira+lista@loja-a.teste.com', 'bia.nogueira+lista@loja-a.teste.com'],
])('"%s" vira "%s"', (texto, email) => {
  expect(lerEmail(texto)).toBe(email);
});

test.each([
  '', '   ', 'bia', 'bia@', '@teste.com', 'bia@teste', 'bia@teste.', 'bia@@teste.com', 'b ia@teste.com',
  'bia/x@teste.com', 'bia@teste.com/x', '../x@teste.com', 'bia@teste.com, caio@teste.com', `${'a'.repeat(250)}@teste.com`,
])('"%s" não serve', (texto) => {
  expect(lerEmail(texto)).toBeNull();
});

test('conta sem nome usa o e-mail; nunca fica vazio', () => {
  expect(nomeOuEmail(' Ana ', 'ana@teste.com')).toBe('Ana');
  for (const vazio of [null, undefined, '', '   ']) expect(nomeOuEmail(vazio, 'ana@teste.com')).toBe('ana@teste.com');
  expect(nomeOuEmail(null, null)).toBe('Pessoa sem nome');
});
