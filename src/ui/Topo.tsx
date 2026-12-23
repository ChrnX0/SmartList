import { useEffect, useRef, type ReactNode } from 'react';
import { Icone } from './Icone';
import { voltar } from './rota';
import estilos from './Topo.module.css';

/** O alto de uma tela de dentro: voltar, o nome e, em `children`, um botão de ícone no canto. O foco começa no nome, para o leitor de tela dizer onde a pessoa está. */
export function Topo({ titulo, aoVoltar = voltar, children }: { titulo: string; aoVoltar?: () => void; children?: ReactNode }) {
  const nome = useRef<HTMLHeadingElement>(null);
  useEffect(() => nome.current?.focus({ preventScroll: true }), []);
  return (
    <header className={estilos.topo}>
      <button type="button" aria-label="Voltar" onClick={() => aoVoltar()}><Icone nome="voltar" /></button>
      <h1 id="titulo" ref={nome} tabIndex={-1}>{titulo}</h1>
      {children}
    </header>
  );
}
