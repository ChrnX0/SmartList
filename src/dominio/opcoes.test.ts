import { expect, test } from 'vitest';
import { comOpcao, corDaOpcao, coresFirmes, opcoesDe } from './opcoes';
import { MODELOS } from './modelos';
import type { Campo, Lista } from './tipos';

const loja = structuredClone(MODELOS.pedidoLoja) as unknown as Lista;
const campo = (id: string) => loja.campos.find((c) => c.id === id)!;
const de = (tipo: string, subtipo: string) => ({ valores: { tipo, subtipo } });
const ITENS = [de('Picolé', 'Tradicionais'), de('Picolé', 'Skimos'), de('Massa', 'Pote'), { valores: { tipo: '  ', subtipo: null } }];

test('junta as opções da lista com as que os itens já usam, sem repetir nem trazer vazio', () => {
  expect(opcoesDe({ ...campo('tipo'), opcoes: ['Picolé', 'Casquinhas'] }, loja, ITENS, {})).toEqual(['Picolé', 'Casquinhas', 'Massa']);
});

test('os subtipos do tipo escolhido vêm primeiro, e os outros continuam lá', () => {
  expect(opcoesDe(campo('subtipo'), loja, ITENS, {})).toEqual(['Pote', 'Skimos', 'Tradicionais']);
  expect(opcoesDe(campo('subtipo'), loja, ITENS, { tipo: 'Picolé' })).toEqual(['Skimos', 'Tradicionais', 'Pote']);
});

test('a cor de uma opção não depende das outras que forem criadas depois', () => {
  const antes: Campo = { ...campo('tipo'), opcoes: ['A', 'B'] };
  expect(corDaOpcao(antes, 'B')).toBe(corDaOpcao({ ...antes, opcoes: ['A', 'B', 'C'] }, 'B'));
  expect(corDaOpcao(undefined, 'Coco')).toBe(corDaOpcao({ opcoes: [] }, 'Coco'));
  for (const o of ['Picolé', 'Açaí', '🍦', '']) expect(corDaOpcao(undefined, o)).toBeLessThan(8);
});

test('a opção nova entra com a cor em que já aparecia, e diferente das outras enquanto houver', () => {
  let c: Campo = { ...campo('tipo'), opcoes: ['A', 'B'] };
  for (const o of ['C', 'D', 'E', 'F', 'G', 'H']) {
    const antes = corDaOpcao(c, o);
    const usadas = c.opcoes!.map((x) => corDaOpcao(c, x));
    expect(usadas).not.toContain(antes);
    c = comOpcao(c, o);
    expect(corDaOpcao(c, o)).toBe(antes);
  }
  expect(comOpcao(c, 'A')).toBe(c);
});

test('mudar a ordem das opções não troca a cor de nenhuma', () => {
  const c: Campo = { ...campo('tipo'), opcoes: ['A', 'B', 'C'] };
  const nova = { opcoes: ['C', 'A', 'B'], cores: coresFirmes(c, ['C', 'A', 'B'], ['A', 'B', 'C']) };
  for (const o of ['A', 'B', 'C']) expect(corDaOpcao(nova, o)).toBe(corDaOpcao(c, o));
});
