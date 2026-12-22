import { useState } from 'react';
import { mensagemDeErro } from '../../dados/erros-login';
import { entrar } from '../../dados/sessao';
import { Botao } from '../../ui/Botao';
import { useConectado } from '../../ui/useConectado';

export function Entrar() {
  const [erro, setErro] = useState<string | null>(null);
  const conectado = useConectado();

  async function aoTocar() {
    setErro(null);
    try {
      await entrar();
    } catch (falha) {
      const mensagem = mensagemDeErro(falha, navigator.onLine);
      // A tela mostra um texto simples; o motivo exato fica no console para quem for investigar.
      if (mensagem) console.error(falha);
      setErro(mensagem);
    }
  }

  return (
    <>
      <p>Listas compartilhadas para a equipe.</p>
      <Botao principal onClick={aoTocar}>Entrar com Google</Botao>
      {!conectado && <p>O primeiro acesso precisa de internet.</p>}
      <p role="alert">{erro}</p>
    </>
  );
}
