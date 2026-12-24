import { createPortal } from 'react-dom';
import estilos from './Aviso.module.css';

interface Props {
  texto: string | null;
  acao?: { rotulo: string; aoTocar: () => void };
  /** Aumente a cada aviso: sem isto, dois textos iguais seguidos só seriam anunciados uma vez. */
  vez?: number;
}

let guardado: HTMLElement | null = null;
/** O lugar único dos avisos, no pé da página. Todos entram nele e se empilham, em vez de um cobrir o outro. */
function lugarDosAvisos(): HTMLElement {
  if (!guardado) {
    guardado = document.createElement('div');
    guardado.id = 'avisos';
    guardado.className = estilos.lugar!;
  }
  if (!guardado.isConnected && !document.querySelector('dialog[open]')) document.body.append(guardado);
  return guardado;
}

/** Com uma janela aberta, o resto da página não recebe toque: os avisos vão para a de cima, e voltam quando ela fecha. */
export function levarAvisos(): void {
  const lugar = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body;
  if (guardado && guardado.parentElement !== lugar) lugar.append(guardado);
}

/** Recado curto no pé da tela, com uma ação opcional ("Desfazer"). Quem usa decide quando tirar: `texto` nulo. */
export function Aviso({ texto, acao, vez = 0 }: Props) {
  // A região fica sempre na página para o leitor de tela anunciar quando o texto aparecer.
  return createPortal(
    <div role="status">
      {texto && (
        <div className={estilos.aviso}>
          {/* O leitor de tela só anuncia o que mudou. Um espaço a mais, invisível, basta. */}
          <span className={estilos.texto}>{texto}{vez % 2 === 1 && '\u00a0'}</span>
          {acao && (
            <button type="button" className={estilos.acao} onClick={acao.aoTocar}>
              {acao.rotulo}
            </button>
          )}
        </div>
      )}
    </div>,
    lugarDosAvisos(),
  );
}
