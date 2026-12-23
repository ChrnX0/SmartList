// O que o servidor escreve nos registros do Google. Só códigos: nunca nome, e-mail nem o caminho do documento.
import { logger } from 'firebase-functions';

export { logger };

/** Onde aconteceu. O convite fica de fora de propósito: o código dele é o e-mail da pessoa. */
export interface Onde { empresaId: string; listaId?: string }

export const codigoDe = (erro: unknown): string | number => {
  const codigo = (erro as { code?: unknown } | null)?.code;
  return typeof codigo === 'number' || typeof codigo === 'string' ? codigo : 'sem código';
};

/** Roda a tarefa. Se falhar, registra onde e o código, e lança um erro limpo: o do banco pode trazer o caminho. */
export async function semDadosPessoais(funcao: string, { empresaId, listaId }: Onde, tarefa: () => Promise<unknown>, texto = 'Falhou e será repetida'): Promise<void> {
  try {
    await tarefa();
  } catch (erro) {
    logger.error(texto, { funcao, codigo: codigoDe(erro), empresaId, ...(listaId !== undefined && { listaId }) });
    throw new Error(`Falha em ${funcao}`);
  }
}
