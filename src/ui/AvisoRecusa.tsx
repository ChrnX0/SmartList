import type { Operacao } from '../dados/pendentes';
import estilos from './AvisoRecusa.module.css';

function texto(ops: Operacao[], uma: string, varias: string) {
  const quantas = ops.length === 1 ? `1 alteração ${uma}` : `${ops.length} alterações ${varias}`;
  return `${quantas}: ${ops.map((op) => op.descricao).join('; ')}`;
}

/** As frases, sem a caixa: também aparecem no aviso de sair. */
export function TextoRecusas({ recusas }: { recusas: Operacao[] }) {
  const certas = recusas.filter((op) => !op.incerta);
  const incertas = recusas.filter((op) => op.incerta);
  return (
    <>
      {certas.length > 0 && <p>{texto(certas, 'não foi aceita', 'não foram aceitas')}</p>}
      {incertas.length > 0 && <p>{texto(incertas, 'pode não ter sido aceita', 'podem não ter sido aceitas')}</p>}
    </>
  );
}

/** Diz o que o servidor recusou. Só some com toque: quem não vê o aviso acha que a baixa valeu. */
export function AvisoRecusa({ recusas, aoDispensar }: { recusas: Operacao[]; aoDispensar: (ops: Operacao[]) => void }) {
  // A região fica sempre na página para o leitor de tela anunciar quando o texto aparecer.
  return (
    <div role="alert">
      {recusas.length > 0 && (
        <div className={estilos.aviso}>
          <div>
            <TextoRecusas recusas={recusas} />
          </div>
          <button type="button" className={estilos.botao} onClick={() => aoDispensar(recusas)}>
            Entendi
          </button>
        </div>
      )}
    </div>
  );
}
