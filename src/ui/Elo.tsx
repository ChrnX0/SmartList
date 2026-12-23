import type { ComponentProps, MouseEvent } from 'react';
import { irPara } from './rota';

/** Link para outra tela do app, sem recarregar a página. */
export function Elo({ para, trocar, ...resto }: Omit<ComponentProps<'a'>, 'href' | 'onClick'> & { para: string; trocar?: boolean }) {
  function tocar(e: MouseEvent) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // abrir em outra aba é com o navegador
    e.preventDefault();
    irPara(para, trocar);
  }
  return <a {...resto} href={para} onClick={tocar} />;
}
