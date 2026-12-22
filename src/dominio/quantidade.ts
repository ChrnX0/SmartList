// Quantidades são inteiros em milésimos (2,5 → 2500), para a soma não errar no arredondamento.

/** Teto de uma quantidade: 1 bilhão de unidades. O mesmo número está em firestore.rules. */
export const MAXIMO_MILESIMOS = 1_000_000_000_000;

// Com vírgula, ela é o decimal e o ponto só pode separar milhar.
const COM_VIRGULA = /^(\d+|[1-9]\d{0,2}(?:\.\d{3})+),(\d{1,3})$/;
// Sem vírgula, ponto seguido de 3 dígitos é milhar ("1.500" = 1500).
const MILHAR = /^[1-9]\d{0,2}(?:\.\d{3})+$/;
// "0.500" não é milhar; já "1234.567" é ambíguo e fica de fora.
const DECIMAL = /^(?:(\d+)(?:\.(\d{1,2}))?|(0)\.(\d{3}))$/;

export function lerQuantidade(texto: string): number | null {
  const limpo = texto.trim();
  let inteiro: string;
  let fracao = '';
  const virgula = COM_VIRGULA.exec(limpo);
  if (virgula) {
    [, inteiro = '', fracao = ''] = virgula;
  } else if (MILHAR.test(limpo)) {
    inteiro = limpo;
  } else {
    const partes = DECIMAL.exec(limpo);
    if (!partes) return null;
    inteiro = partes[1] ?? partes[3] ?? '';
    fracao = partes[2] ?? partes[4] ?? '';
  }
  // BigInt junta as partes sem passar por número quebrado.
  const milesimos = BigInt(inteiro.replaceAll('.', '')) * 1000n + BigInt(fracao.padEnd(3, '0'));
  if (milesimos === 0n || milesimos > BigInt(MAXIMO_MILESIMOS)) return null;
  return Number(milesimos);
}

export function mostrarQuantidade(milesimos: number): string {
  const total = Math.round(Math.abs(milesimos));
  const inteiro = String(Math.floor(total / 1000)).replace(/\B(?=(\d{3})+$)/g, '.');
  const fracao = String(total % 1000).padStart(3, '0').replace(/0+$/, '');
  return (milesimos < 0 && total > 0 ? '-' : '') + inteiro + (fracao && `,${fracao}`);
}

/** "falta 1", "falta 1,5", "faltam 2": em português, o plural começa no 2. */
export function mostrarFalta(milesimos: number): string {
  return `${milesimos < 2000 ? 'falta' : 'faltam'} ${mostrarQuantidade(milesimos)}`;
}
