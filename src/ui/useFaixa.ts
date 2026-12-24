import { useSyncExternalStore } from 'react';

/**
 * Quanto espaço a tela tem. Cada faixa tem um arranjo próprio, não o mesmo esticado:
 * celular (uma coluna), janela pequena ou tablet (tira de listas à esquerda), notebook (lista de nomes à esquerda) e monitor.
 * Em `em`, como nos arquivos de estilo: com a letra do aparelho aumentada cabe menos, e o arranjo é o da tela menor.
 */
export type Faixa = 'celular' | 'janela' | 'notebook' | 'monitor';
const MEDIDAS: [Faixa, string][] = [['monitor', '(min-width: 100em)'], ['notebook', '(min-width: 64em)'], ['janela', '(min-width: 43.75em)']];

// Sem `matchMedia` (nos testes sem navegador), vale o celular.
const medir = (medida: string) => window.matchMedia?.(medida);
const agora = (): Faixa => MEDIDAS.find(([, m]) => medir(m)?.matches)?.[0] ?? 'celular';

function observar(avisar: () => void) {
  const todas = MEDIDAS.flatMap(([, m]) => medir(m) ?? []);
  todas.forEach((m) => m.addEventListener('change', avisar));
  return () => todas.forEach((m) => m.removeEventListener('change', avisar));
}

export const useFaixa = (): Faixa => useSyncExternalStore(observar, agora);
