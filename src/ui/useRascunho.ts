import { useState } from 'react';

/**
 * O que a pessoa digita por cima de um valor que outra pode mudar com a folha aberta. Sem tocar, acompanha o valor atual;
 * `mudou` compara com o que ela viu ao começar a digitar, e `atualMudou` diz se o atual já não é aquele.
 */
export function useRascunho(atual: string) {
  const [digitado, setDigitado] = useState<{ visto: string; texto: string } | null>(null);
  return {
    texto: digitado?.texto ?? atual,
    mudou: !!digitado && digitado.texto !== digitado.visto,
    atualMudou: !!digitado && digitado.visto !== atual,
    escrever: (texto: string) => setDigitado((d) => ({ visto: d?.visto ?? atual, texto })),
  };
}
