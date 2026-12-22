import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Botao } from './Botao';
import estilos from './Folha.module.css';

interface Props { aberta: boolean; titulo: string; aoFechar: () => void; children: ReactNode }

/**
 * Janela que sobe do pé da tela. Usa o `dialog` do navegador, que já prende o foco, fecha com Esc
 * (e com o "voltar" do Android) e devolve o foco a quem abriu.
 * O elemento marcado com `data-foco-inicial` recebe o foco ao abrir.
 */
export function Folha({ aberta, titulo, aoFechar, children }: Props) {
  const janela = useRef<HTMLDialogElement>(null);
  const comecouFora = useRef(false);
  const idTitulo = useId();

  useEffect(() => {
    const d = janela.current!;
    if (aberta && !d.open) {
      d.showModal();
      d.querySelector<HTMLElement>('[data-foco-inicial]')?.focus();
    }
    if (!aberta && d.open) d.close();
  }, [aberta]);

  return (
    <dialog
      ref={janela}
      className={estilos.folha}
      aria-labelledby={idTitulo}
      // Se quem usa já fechou, o evento chega atrasado e não há o que avisar.
      onClose={() => { if (aberta) aoFechar(); }}
      // O miolo cobre a janela toda, então um toque na própria `dialog` foi no fundo escuro.
      // O toque precisa começar lá: arrastar para fora ao selecionar o texto não fecha.
      onPointerDown={(e) => { comecouFora.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (comecouFora.current && e.target === e.currentTarget) janela.current!.close(); }}
    >
      {aberta && (
        <div className={estilos.conteudo}>
          <div className={estilos.topo}>
            <h2 id={idTitulo}>{titulo}</h2>
            <Botao onClick={() => janela.current!.close()}>Fechar</Botao>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
