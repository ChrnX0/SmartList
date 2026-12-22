/** Texto para mostrar quando o login falha; null quando não há o que avisar. */
export function mensagemDeErro(erro: unknown, conectado = true): string | null {
  const semConexao = 'Sem conexão. Verifique a internet e tente de novo.';
  switch ((erro as { code?: string }).code) {
    // A própria pessoa fechou a janela, ou tocou de novo no botão.
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return null;
    case 'auth/popup-blocked':
      return 'O navegador bloqueou a janela do Google. Permita pop-ups e tente de novo.';
    case 'auth/network-request-failed':
      return semConexao;
    default:
      // Sem internet o Firebase nem sempre diz que o problema é a conexão.
      return conectado ? 'Não foi possível entrar. Tente de novo.' : semConexao;
  }
}
