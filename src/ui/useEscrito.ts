// O que se escrevia e ainda não foi enviado. Fica na memória até a pessoa enviar ou apagar: mudar de tela não perde texto.
import { useReducer } from 'react';

const guardados = new Map<string, unknown>();

/** Esquece os que começam com este nome. Sem nome, todos: a próxima pessoa neste aparelho não vê os desta. */
export function esquecerEscritos(comeco = ''): void {
  for (const k of [...guardados.keys()]) if (k.startsWith(comeco)) guardados.delete(k);
}

/** Deixa um texto pronto para a tela que vai abrir. */
export const guardarEscrito = (chave: string, v: unknown): void => void guardados.set(chave, v);

/** Como `useState`, mas o valor volta quando a tela reabre. Pôr `vazio` esquece. */
export function useEscrito<T>(chave: string, vazio: T): [T, (novo: T | ((antes: T) => T)) => void] {
  const [, desenhar] = useReducer((n: number) => n + 1, 0);
  const ler = () => (guardados.has(chave) ? guardados.get(chave) as T : vazio);
  return [ler(), (novo) => {
    const v = typeof novo === 'function' ? (novo as (antes: T) => T)(ler()) : novo;
    if (JSON.stringify(v) === JSON.stringify(vazio)) guardados.delete(chave); else guardados.set(chave, v);
    desenhar();
  }];
}
