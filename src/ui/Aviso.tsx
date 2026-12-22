import estilos from './Aviso.module.css';

/** Recado curto no pé da tela, com uma ação opcional ("Desfazer"). Quem usa decide quando tirar: `texto` nulo. */
export function Aviso({ texto, acao }: { texto: string | null; acao?: { rotulo: string; aoTocar: () => void } }) {
  // A região fica sempre na página para o leitor de tela anunciar quando o texto aparecer.
  return (
    <div role="status">
      {texto && (
        <div className={estilos.aviso}>
          <span className={estilos.texto}>{texto}</span>
          {acao && (
            <button type="button" className={estilos.acao} onClick={acao.aoTocar}>
              {acao.rotulo}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
