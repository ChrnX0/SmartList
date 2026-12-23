import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Botao } from './Botao';
import estilos from './Folha.module.css';

interface Props {
  aberta: boolean;
  titulo: string;
  aoFechar: () => void;
  /** Há algo por salvar: Esc e "voltar" só avisam, por `aoFechar`, e quem usa decide se fecha. */
  segura?: boolean;
  children: ReactNode;
}

/**
 * Janela que sobe do pé da tela. Usa o `dialog` do navegador, que já prende o foco, fecha com Esc
 * (e com o "voltar" do Android) e devolve o foco a quem abriu.
 * O elemento marcado com `data-foco-inicial` recebe o foco ao abrir.
 */
export function Folha({ aberta, titulo, aoFechar, segura = false, children }: Props) {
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
      // Esc e "voltar": avisa antes de o navegador fechar. O foco volta ao botão no fechamento, e o `close` só chega
      // depois; quem apertasse Enter nesse meio tempo pediria para abrir uma folha que o app julgava ainda aberta.
      onCancel={(e) => { if (segura) e.preventDefault(); aoFechar(); }}
      // Rede de segurança, se algo fechar a janela por outro caminho. Se ela já reabriu, o evento é da vez anterior.
      onClose={() => {
        if (!aberta || janela.current!.open) return;
        // No segundo Esc seguido, o navegador fecha mesmo sem deixar.
        if (segura) janela.current!.showModal();
        aoFechar();
      }}
      // O miolo cobre a janela toda, então um toque na própria `dialog` foi no fundo escuro.
      // O toque precisa começar lá: arrastar para fora ao selecionar o texto não fecha.
      onPointerDown={(e) => { comecouFora.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (comecouFora.current && e.target === e.currentTarget) aoFechar(); }}
    >
      {aberta && (
        <div className={estilos.conteudo}>
          <div className={estilos.topo}>
            <h2 id={idTitulo}>{titulo}</h2>
            <Botao onClick={aoFechar}>Fechar</Botao>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
