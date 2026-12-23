import { useId, type ComponentProps } from 'react';
import estilos from './Campo.module.css';

/** Campo de digitar com o nome em cima e o erro embaixo. O leitor de tela lê os três juntos. */
export function Campo({ rotulo, erro, ...resto }: ComponentProps<'input'> & { rotulo: string; erro: string | null }) {
  const id = useId();
  return (
    <div className={estilos.campo}>
      <label htmlFor={id}>{rotulo}</label>
      <input autoComplete="off" {...resto} id={id} aria-invalid={erro !== null} aria-describedby={`${id}-erro`} />
      <p id={`${id}-erro`} role="alert" className={estilos.erro}>{erro}</p>
    </div>
  );
}

/** Para texto de várias linhas, como uma opção em cada uma. */
export function CampoLongo({ rotulo, ...resto }: ComponentProps<'textarea'> & { rotulo: string }) {
  const id = useId();
  return (
    <div className={estilos.campo}>
      <label htmlFor={id}>{rotulo}</label>
      <textarea rows={5} {...resto} id={id} />
    </div>
  );
}

interface PropsEscolha { rotulo: string; valor: string; opcoes: { id: string; nome: string }[]; aoEscolher: (id: string) => void; erro?: string | null }

/** Escolha de uma opção entre várias, com a lista do próprio aparelho. */
export function Escolha({ rotulo, valor, opcoes, aoEscolher, erro = null }: PropsEscolha) {
  const id = useId();
  return (
    <div className={estilos.campo}>
      <label htmlFor={id}>{rotulo}</label>
      <select id={id} value={valor} aria-invalid={erro !== null} aria-describedby={`${id}-erro`} onChange={(e) => aoEscolher(e.target.value)}>
        {opcoes.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
      </select>
      <p id={`${id}-erro`} role="alert" className={estilos.erro}>{erro}</p>
    </div>
  );
}
