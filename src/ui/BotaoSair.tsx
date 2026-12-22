import { useRef, useState } from 'react';
import type { Operacao } from '../dados/pendentes';
import { filaEnviada, sair, sairMesmoAssim } from '../dados/sessao';
import { TextoRecusas } from './AvisoRecusa';
import estilos from './BotaoSair.module.css';

function textoPendentes(pendentes: number, incerto: boolean): string {
  if (pendentes === 1) return '1 alteração ainda não foi enviada. Se sair agora, ela será perdida.';
  if (pendentes > 1) return `${pendentes} alterações ainda não foram enviadas. Se sair agora, elas serão perdidas.`;
  if (incerto) return 'Pode haver alterações que ainda não foram enviadas. Se sair agora, elas serão perdidas.';
  // "Enviado" não é "aceito": por isso o texto não promete que tudo valeu.
  return 'Não há mais nada para enviar. Você já pode sair.';
}

/** Sai do app. Se houver algo não enviado ou recusado, mostra o que é e pergunta antes. */
export function BotaoSair({ pendentes, recusas }: { pendentes: number; recusas: Operacao[] }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const [aberto, setAberto] = useState(false);
  const [incerto, setIncerto] = useState(false); // o Firestore ainda pode ter algo na fila
  const [saindo, setSaindo] = useState(false);
  const [erro, setErro] = useState(false);

  // O evento `close` vem um instante depois; sem isto o texto apareceria em dois lugares nesse meio tempo.
  function fechar() {
    dialogo.current?.close();
    setAberto(false);
  }

  async function tentar(acao: () => Promise<unknown>) {
    if (saindo) return;
    setErro(false);
    setSaindo(true);
    try {
      const resultado = await acao();
      if (typeof resultado !== 'string' || resultado === 'saiu') return;
      setIncerto(resultado !== 'ha-recusas');
      // Com a internet de volta, a fila esvazia com o aviso aberto e o texto acompanha.
      filaEnviada().then(() => setIncerto(false), () => {});
      setAberto(true);
      dialogo.current?.showModal();
    } catch (falha) {
      console.error(falha);
      setErro(true);
    } finally {
      setSaindo(false);
    }
  }

  const perde = pendentes > 0 || incerto;
  return (
    <>
      {/* `aria-disabled` e não `disabled`: um botão desligado perde o foco, e o teclado perderia o lugar. */}
      <button type="button" className={estilos.botao} aria-disabled={saindo} onClick={() => tentar(sair)}>
        Sair
      </button>
      {erro && <p role="alert">Não foi possível sair. Tente de novo.</p>}
      <dialog ref={dialogo} className={estilos.dialogo} aria-labelledby="sair-aviso" onClose={() => setAberto(false)}>
        {aberto && (
          <>
            {/* O texto muda com o aviso aberto quando a internet volta; o leitor de tela precisa anunciar. */}
            <div id="sair-aviso" aria-live="polite">
              <TextoRecusas recusas={recusas} />
              <p>{textoPendentes(pendentes, incerto)}</p>
            </div>
            <div className={estilos.acoes}>
              <button type="button" className={`${estilos.botao} ${estilos.principal}`} onClick={fechar}>
                Continuar aqui
              </button>
              <button
                type="button"
                className={estilos.botao}
                onClick={() => {
                  fechar();
                  void tentar(sairMesmoAssim);
                }}
              >
                {perde ? 'Sair e perder' : 'Sair'}
              </button>
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
