import { useRef, useState } from 'react';
import { sair, sairMesmoAssim } from '../dados/sessao';
import estilos from './BotaoSair.module.css';

/** Sai do app. Com alteração ainda não enviada, explica o que se perde e pergunta antes. */
export function BotaoSair({ pendentes }: { pendentes: number }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const [erro, setErro] = useState(false);

  async function tentar(acao: () => Promise<unknown>) {
    setErro(false);
    try {
      if ((await acao()) === 'ha-pendentes') dialogo.current?.showModal();
    } catch (falha) {
      console.error(falha);
      setErro(true);
    }
  }

  return (
    <>
      <button type="button" className={estilos.botao} onClick={() => tentar(sair)}>
        Sair
      </button>
      {erro && <p role="alert">Não foi possível sair. Tente de novo.</p>}
      <dialog ref={dialogo} className={estilos.dialogo} aria-labelledby="sair-aviso">
        {/* A contagem pode mudar com o aviso aberto, se a internet voltar. */}
        <p id="sair-aviso">
          {pendentes === 0 && 'Tudo foi enviado. Você já pode sair.'}
          {pendentes === 1 && '1 alteração ainda não foi enviada. Se sair agora, ela será perdida.'}
          {pendentes > 1 && `${pendentes} alterações ainda não foram enviadas. Se sair agora, elas serão perdidas.`}
        </p>
        <div className={estilos.acoes}>
          <button type="button" className={`${estilos.botao} ${estilos.principal}`} onClick={() => dialogo.current?.close()}>
            Continuar aqui
          </button>
          <button
            type="button"
            className={estilos.botao}
            onClick={() => {
              dialogo.current?.close();
              void tentar(sairMesmoAssim);
            }}
          >
            {pendentes === 0 ? 'Sair' : 'Sair e perder'}
          </button>
        </div>
      </dialog>
    </>
  );
}
