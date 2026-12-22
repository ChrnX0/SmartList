import { useRegisterSW } from 'virtual:pwa-register/react';
import estilos from './AvisoVersao.module.css';

export function AvisoVersao() {
  const {
    needRefresh: [temVersaoNova],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError: (erro) => console.error(erro),
  });

  // A região fica sempre na página para o leitor de tela anunciar quando o texto aparecer.
  return (
    <div role="status">
      {temVersaoNova && (
        <div className={estilos.aviso}>
          <span>Nova versão disponível ·</span>
          <button type="button" className={estilos.botao} onClick={() => updateServiceWorker(true)}>
            Atualizar
          </button>
        </div>
      )}
    </div>
  );
}
