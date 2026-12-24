import { useId, useState, type ReactNode } from 'react';
import cores from '../../ui/Cores.module.css';
import { Icone } from '../../ui/Icone';
import estilos from './Lista.module.css';
import { contar } from './textos';

interface Props {
  nome: string;
  /** Ao lado do nome: quantos há dentro. Pode vir como texto, ou nada quando ainda não se sabe. */
  total?: number | string;
  nivel: number; // 1 é o de fora
  /** O título para o leitor de tela, quando não segue o nível do desenho. */
  titulo?: 'h2';
  /** Uma das cores das opções, para o nome virar etiqueta. */
  cor?: number;
  abertoNoInicio?: boolean;
  aoMudar?: (aberto: boolean) => void;
  children: ReactNode;
}

/** Título que abre e fecha o que está embaixo, e fica preso no alto enquanto o grupo rola. */
export function Grupo({ nome, total, nivel, titulo, cor, abertoNoInicio = true, aoMudar, children }: Props) {
  const [aberto, setAberto] = useState(abertoNoInicio);
  const id = useId();
  const Titulo = titulo ?? (`h${Math.min(nivel + 1, 6)}` as 'h2' | 'h3');
  // Só os dois primeiros ficam presos no alto: mais que isso tomaria a tela.
  const estilo = nivel === 1 ? estilos.tipo : `${estilos.subtipo} ${nivel > 2 ? estilos.solto : ''}`;
  const texto = typeof total === 'number' ? contar(total) : total;
  return (
    <section className={estilos.grupo}>
      <Titulo className={estilo}>
        <button type="button" aria-expanded={aberto} aria-controls={id} onClick={() => { setAberto(!aberto); aoMudar?.(!aberto); }}>
          <span>
            {cor === undefined ? nome : <span className={`${estilos.etiqueta} ${cores[`cor${cor}`]}`}>{nome}</span>} {texto && (nivel === 1 || !aberto) && <small>{texto}</small>}
          </span>
          {/* Só aparece com o grupo recolhido, para dizer que há algo ali. */}
          <Icone nome="seta" className={estilos.seta} />
        </button>
      </Titulo>
      {/* `inert` tira o que está recolhido do teclado e do leitor de tela. */}
      <div id={id} className={estilos.recolhe} inert={!aberto}>
        <div>{children}</div>
      </div>
    </section>
  );
}
