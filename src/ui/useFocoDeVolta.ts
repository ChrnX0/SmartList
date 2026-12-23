import { useEffect, useRef, type RefObject } from 'react';

/**
 * Para o botão tocado que vai sair da tela: anote-o no que esta função devolve. Quando ele sumir, o foco vai para
 * `destino`; sem isto, o teclado e o leitor de tela voltariam ao começo da página.
 * Se a pessoa já foi para outro lugar, a anotação é descartada: nada pode puxar o foco dela depois.
 */
export function useFocoDeVolta(destino: () => HTMLElement | null): RefObject<Element | null> {
  const sumindo = useRef<Element | null>(null);
  useEffect(() => {
    const foco = document.activeElement;
    if (!sumindo.current || foco === sumindo.current) return; // o botão ainda está na tela
    sumindo.current = null;
    if (foco === document.body) destino()?.focus();
  });
  return sumindo;
}
