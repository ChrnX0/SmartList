// O nome que a pessoa dá a uma empresa, lista ou espaço.
export const NOME_MAXIMO = 80;

/** O que há de errado, para mostrar embaixo do campo; null se serve. `de`: "da empresa", "da lista"… */
export function erroNoNome(texto: string, de: string): string | null {
  const { length } = texto.trim();
  if (length === 0) return `Digite o nome ${de}.`;
  return length > NOME_MAXIMO ? `Use até ${NOME_MAXIMO} letras no nome ${de}.` : null;
}

/** O nome como deve ser gravado: sem espaços em volta. O que não serve lança `RangeError`. */
export function exigirNome(texto: string): string {
  if (erroNoNome(texto, '')) throw new RangeError('Nome vazio ou comprido demais');
  return texto.trim();
}
