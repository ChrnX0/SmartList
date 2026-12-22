import { createPortal } from 'react-dom';
import estilos from './Aviso.module.css';

interface Props {
  texto: string | null;
  acao?: { rotulo: string; aoTocar: () => void };
  /** Aumente a cada aviso: sem isto, dois textos iguais seguidos só seriam anunciados uma vez. */
  vez?: number;
}

/** O lugar único dos avisos, no pé da página. Todos entram nele e se empilham, em vez de um cobrir o outro. */
function lugarDosAvisos(): HTMLElement {
  let lugar = document.getElementById('avisos');
  if (!lugar) {
    lugar = document.createElement('div');
    lugar.id = 'avisos';
    lugar.className = estilos.lugar!;
    document.body.append(lugar);
  }
  return lugar;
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
