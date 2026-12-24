import { useRef, useState } from 'react';
import type { Operacao } from '../dados/pendentes';
import { filaEnviada, sair, sairMesmoAssim } from '../dados/sessao';
import { TextoRecusas } from './AvisoRecusa';
import { Botao } from './Botao';
import estilos from './BotaoSair.module.css';
import { ignorarSegundoToque, pontoDe, type Ponto } from './toqueDuplo';

function textoPendentes(pendentes: number, incerto: boolean, conferindo: boolean): string {
  if (pendentes === 1) return '1 alteração ainda não foi enviada. Se sair agora, ela será perdida.';
  if (pendentes > 1) return `${pendentes} alterações ainda não foram enviadas. Se sair agora, elas serão perdidas.`;
  if (incerto) return 'Pode haver alterações que ainda não foram enviadas. Se sair agora, elas serão perdidas.';
  if (conferindo) return 'O app ainda está conferindo o que aconteceu. Se sair agora, você não vai ficar sabendo.';
  // "Enviado" não é "aceito": por isso o texto não promete que tudo valeu.
  return 'Não há mais nada para enviar. Você já pode sair.';
}

interface Props {
  pendentes: number;
  recusas: Operacao[];
  avisos: string[]; // o que mais a pessoa perderia de vista
  conferindo: boolean; // algum desses avisos ainda espera o servidor
}

/** Sai do app. Se houver algo não enviado, recusado ou que a pessoa precise saber, mostra o que é e pergunta antes. */
export function BotaoSair({ pendentes, recusas, avisos, conferindo }: Props) {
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

  /** `ponto`: onde foi o toque. "Sair e perder" pode aparecer debaixo do dedo, e um toque duplo perderia tudo. */
  async function tentar(acao: () => Promise<unknown>, ponto: Ponto | null) {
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
      if (ponto) ignorarSegundoToque(ponto); // conta daqui, porque a pergunta pode demorar a aparecer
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
      <Botao aria-disabled={saindo} onClick={(e) => tentar(() => sair(avisos.length > 0), pontoDe(e))}>{saindo ? 'Saindo…' : 'Sair'}</Botao>
      {erro && <p role="alert">Não foi possível sair. Tente de novo.</p>}
      <dialog ref={dialogo} className={estilos.dialogo} aria-labelledby="sair-aviso"
        // Com Esc e Enter juntos, o aviso de que fechou chega quando a janela já abriu de novo.
        onClose={(e) => { if (!e.currentTarget.open) setAberto(false); }}>
        {aberto && (
          <>
            {/* O texto muda com o aviso aberto quando a internet volta; o leitor de tela precisa anunciar. */}
            <div id="sair-aviso" aria-live="polite">
              <TextoRecusas recusas={recusas} />
              {avisos.map((aviso) => <p key={aviso}>{aviso}</p>)}
              <p>{textoPendentes(pendentes, incerto, conferindo)}</p>
            </div>
            <div className={estilos.acoes}>
              <Botao principal onClick={fechar}>Continuar aqui</Botao>
              <Botao
                onClick={(e) => {
                  fechar();
                  void tentar(sairMesmoAssim, pontoDe(e));
                }}
              >
                {perde ? 'Sair e perder' : 'Sair'}
              </Botao>
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
