import { useEffect, useState } from 'react';
import estilos from './BarraConexao.module.css';
import { useConectado } from './useConectado';

function textoDaBarra(conectado: boolean, pendentes: number): string | null {
  const alteracoes = `${pendentes} ${pendentes === 1 ? 'alteração' : 'alterações'}`;
  if (conectado) return pendentes > 0 ? `Enviando ${alteracoes}` : null;
  if (pendentes === 0) return 'Sem conexão';
  return `Sem conexão · ${alteracoes} ${pendentes === 1 ? 'pendente' : 'pendentes'}`;
}

/** Quanto um envio pode demorar antes de a barra dizer. Ela entra no alto e empurra a tela: não pode ser a cada toque. */
const ESPERA = 2000;

/** Mostra que falta internet ou que há alterações a caminho do servidor. */
export function BarraConexao({ pendentes }: { pendentes: number }) {
  const conectado = useConectado();
  const calmo = conectado && pendentes === 0;
  const [mostrar, setMostrar] = useState(!calmo); // aberto com algo pendente, ou sem internet: mostra já
  if (mostrar && calmo) setMostrar(false);
  if (!mostrar && !conectado) setMostrar(true);
  useEffect(() => {
    if (calmo || mostrar) return;
    const relogio = setTimeout(() => setMostrar(true), ESPERA);
    return () => clearTimeout(relogio);
  }, [calmo, mostrar]);
  const texto = mostrar ? textoDaBarra(conectado, pendentes) : null;
  // A região fica sempre na página para o leitor de tela anunciar quando o texto aparecer.
  return <div role="status">{texto && <p className={estilos.barra}>{texto}</p>}</div>;
}
