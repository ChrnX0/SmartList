import { describe, expect, it } from 'vitest';
import { lerNumero, mostrarNumero, lerQuantidade, MAXIMO_MILESIMOS, mostrarFalta, mostrarQuantidade } from './quantidade';

describe('lerQuantidade', () => {
  it('lê vírgula e ponto como decimal', () => {
    expect(lerQuantidade('2,5')).toBe(2500);
    expect(lerQuantidade('2.5')).toBe(2500);
    expect(lerQuantidade(' 6 ')).toBe(6000);
    expect(lerQuantidade('1,005')).toBe(1005);
    expect(lerQuantidade('0,5')).toBe(500);
    expect(lerQuantidade('0.500')).toBe(500);
    expect(lerQuantidade('1,500')).toBe(1500);
  });

  it('lê ponto seguido de 3 dígitos como milhar', () => {
    expect(lerQuantidade('1.500')).toBe(1_500_000);
    expect(lerQuantidade('1.500,25')).toBe(1_500_250);
    expect(lerQuantidade('1.500.000')).toBe(1_500_000_000);
  });

  it('recusa texto inválido sem virar zero', () => {
    for (const t of ['', 'abc', '0', '-3', '1,2345']) expect(lerQuantidade(t)).toBeNull();
    for (const t of ['0,000', ',5', '5,', '1.2345', '1234.567', '1.50,2', '1,2,3', '1e3', '+2', '2 5']) {
      expect(lerQuantidade(t), t).toBeNull();
    }
  });

  it('aceita até 1 bilhão, o mesmo teto das regras do banco', () => {
    expect(lerQuantidade('1.000.000.000')).toBe(MAXIMO_MILESIMOS);
    expect(MAXIMO_MILESIMOS).toBe(1_000_000_000_000);
    expect(lerQuantidade('1.000.000.000,001')).toBeNull();
    expect(lerQuantidade('9007199254740,992')).toBeNull();
  });
});

describe('mostrarQuantidade', () => {
  it('usa o formato brasileiro', () => {
    expect(mostrarQuantidade(1_500_250)).toBe('1.500,25');
    expect(mostrarQuantidade(6000)).toBe('6');
    expect(mostrarQuantidade(5)).toBe('0,005');
    expect(mostrarQuantidade(0)).toBe('0');
    expect(mostrarQuantidade(-2500)).toBe('-2,5');
  });

  it('arredonda para milésimo inteiro antes de formatar', () => {
    expect(mostrarQuantidade(2500.6)).toBe('2,501');
    expect(mostrarQuantidade(999.9999)).toBe('1');
    expect(mostrarQuantidade(-0.2)).toBe('0');
  });
});

// Em português, o plural começa no 2: 1,5 ainda é singular.
it.each([
  [1, 'falta 0,001'],
  [500, 'falta 0,5'],
  [1000, 'falta 1'],
  [1500, 'falta 1,5'],
  [1999, 'falta 1,999'],
  [2000, 'faltam 2'],
  [2500, 'faltam 2,5'],
  [4000, 'faltam 4'],
  [1_250_000, 'faltam 1.250'],
])('%i milésimos: "%s"', (milesimos, texto) => {
  expect(mostrarFalta(milesimos)).toBe(texto);
});

describe('lerNumero, para campo do tipo número', () => {
  it.each([
    ['0', 0], ['0,00', 0], ['-0', 0], ['12', 12], ['2,5', 2.5], ['-2,5', -2.5], ['−3', -3], ['1.500', 1500], ['1.234,56', 1234.56], [' 7 ', 7],
    ['7891234567895', 7891234567895], // código de barras
  ])('"%s" vira %s', (texto, numero) => expect(lerNumero(texto)).toBe(numero));
  it.each(['', ' ', 'abc', '2,', '1,2,3', '--2', '1e3', '12 34', '1234.567', '99999999999999999'])('"%s" não é aceito, e nunca vira zero', (texto) => {
    expect(lerNumero(texto)).toBeNull();
  });
  it('mostrar e ler de volta dá o mesmo número', () => {
    for (const n of [0, 2.5, -1234.56, 7891234567895]) expect(lerNumero(mostrarNumero(n))).toBe(n);
  });
});
