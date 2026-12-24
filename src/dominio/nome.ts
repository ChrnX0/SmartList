// O nome que a pessoa dá a uma empresa, lista, espaço ou campo, e quando um texto conta como vazio.
export const NOME_MAXIMO = 80;

// Espaço, controle, largura zero e parecidos, e o braille vazio. Sozinhos, não mostram nada; no meio do nome ficam, porque
// um deles junta as partes de alguns emojis.
const INVISIVEIS = /[\s\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/gu;

/** Nada que se veja. O servidor faz a mesma conta em servidor/src/avisos.ts. */
export const estaVazio = (texto: string): boolean => !texto.replace(INVISIVEIS, '');

/** O que há de errado, para mostrar embaixo do campo; null se serve. `de`: "da empresa", "da lista"… */
export function erroNoNome(texto: string, de: string): string | null {
  if (estaVazio(texto)) return `Digite o nome ${de}.`;
  return texto.trim().length > NOME_MAXIMO ? `Use até ${NOME_MAXIMO} letras no nome ${de}.` : null;
}

/** O nome como deve ser gravado: sem espaços em volta. O que não serve lança `RangeError`. */
export function exigirNome(texto: string): string {
  if (erroNoNome(texto, '')) throw new RangeError('Nome vazio ou comprido demais');
  return texto.trim();
}
