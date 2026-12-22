import type { ComponentProps } from 'react';
import estilos from './Botao.module.css';

/** Botão com palavra. `principal` é a ação esperada da tela: use um só por vez. */
export function Botao({ principal = false, className = '', ...resto }: ComponentProps<'button'> & { principal?: boolean }) {
  return <button type="button" {...resto} className={`${estilos.botao} ${principal ? estilos.principal : ''} ${className}`} />;
}
