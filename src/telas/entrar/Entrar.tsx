import { useState, useSyncExternalStore } from 'react';
import { mensagemDeErro } from '../../dados/erros-login';
import { entrar } from '../../dados/sessao';
import estilos from './Entrar.module.css';

function observarConexao(avisar: () => void) {
  window.addEventListener('online', avisar);
  window.addEventListener('offline', avisar);
  return () => {
    window.removeEventListener('online', avisar);
    window.removeEventListener('offline', avisar);
  };
}

export function Entrar() {
  const [erro, setErro] = useState<string | null>(null);
  const conectado = useSyncExternalStore(observarConexao, () => navigator.onLine);

  async function aoTocar() {
    setErro(null);
    try {
      await entrar();
    } catch (falha) {
      setErro(mensagemDeErro(falha, navigator.onLine));
    }
  }

  return (
    <>
      <p>Listas compartilhadas para a equipe.</p>
      <button type="button" className={estilos.botao} onClick={aoTocar}>
        Entrar com Google
      </button>
      {!conectado && <p>O primeiro acesso precisa de internet.</p>}
      <p role="alert">{erro}</p>
    </>
  );
}
