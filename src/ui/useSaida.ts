import { useEffect, useRef } from 'react';
import { segurarSaida } from './rota';

/** Enquanto houver mudança por salvar (`suja`), fechar a página ou sair da tela pergunta antes. */
export function useSaida(suja: boolean, aoPerguntar: () => void): void {
  const perguntar = useRef(aoPerguntar);
  useEffect(() => { perguntar.current = aoPerguntar; });
  useEffect(() => {
    if (!suja) return;
    const aoSairDaPagina = (ev: BeforeUnloadEvent) => ev.preventDefault();
    window.addEventListener('beforeunload', aoSairDaPagina);
    const soltar = segurarSaida(() => { perguntar.current(); return true; });
    return () => { window.removeEventListener('beforeunload', aoSairDaPagina); soltar(); };
  }, [suja]);
}
