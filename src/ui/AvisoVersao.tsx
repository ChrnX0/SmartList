import { useRegisterSW } from 'virtual:pwa-register/react';
import { Aviso } from './Aviso';

export function AvisoVersao() {
  const {
    needRefresh: [temVersaoNova],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError: (erro) => console.error(erro),
  });

  return (
    <Aviso
      texto={temVersaoNova ? 'Nova versão disponível' : null}
      acao={{ rotulo: 'Atualizar', aoTocar: () => updateServiceWorker(true) }}
    />
  );
}
