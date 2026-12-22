import type { ComponentProps } from 'react';
import estilos from './Bloco.module.css';

/** A caixa clara e arredondada em que fica todo conteúdo: linhas de lista, textos, botões. */
export function Bloco({ className = '', ...resto }: ComponentProps<'div'>) {
  return <div {...resto} className={`${estilos.bloco} ${className}`} />;
}
