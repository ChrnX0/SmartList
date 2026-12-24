// Quem pode ser convidado e com que nome a pessoa aparece. Sem banco: só texto.
import { estaVazio } from './nome';

/**
 * O e-mail do jeito que o convite é gravado: minúsculo e sem espaços em volta. Null se não serve.
 * Ele também vira o endereço do documento no banco, onde "/" separa pastas: por isso é recusado,
 * mesmo sendo raro e permitido em e-mail.
 */
export function lerEmail(texto: string): string | null {
  const email = texto.trim().toLowerCase();
  return email.length <= 254 && /^[a-z0-9.!#$%&'*+=?^_`{|}~-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(email) ? email : null;
}

/** O nome da pessoa ou, se a conta Google não tem nome, o e-mail: o servidor recusa convite de quem não tem nome. */
export function nomeOuEmail(nome: string | null | undefined, email: string | null | undefined): string {
  return (nome && !estaVazio(nome) && nome.trim()) || email?.trim() || 'Pessoa sem nome';
}
