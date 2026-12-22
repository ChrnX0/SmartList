import estilos from './BarraConexao.module.css';
import { useConectado } from './useConectado';

function textoDaBarra(conectado: boolean, pendentes: number): string | null {
  const alteracoes = `${pendentes} ${pendentes === 1 ? 'alteração' : 'alterações'}`;
  if (conectado) return pendentes > 0 ? `Enviando ${alteracoes}` : null;
  if (pendentes === 0) return 'Sem conexão';
  return `Sem conexão · ${alteracoes} ${pendentes === 1 ? 'pendente' : 'pendentes'}`;
}

/** Mostra que falta internet ou que há alterações a caminho do servidor. */
export function BarraConexao({ pendentes }: { pendentes: number }) {
  const texto = textoDaBarra(useConectado(), pendentes);
  // A região fica sempre na página para o leitor de tela anunciar quando o texto aparecer.
  return <div role="status">{texto && <p className={estilos.barra}>{texto}</p>}</div>;
}
