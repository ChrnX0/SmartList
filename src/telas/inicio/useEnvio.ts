import { useRef, useState } from 'react';

type Falha = { code?: string } | null;

/**
 * Acompanha um envio que precisa de internet: impede mandar duas vezes, avisa se demora e mostra o erro.
 * `travou`: o servidor não respondeu, e só recarregando o app dá para tentar de novo (ver `entrarNaEmpresa`).
 * Depois que dá certo continua travado, porque a tela troca sozinha quando o banco responde.
 */
export function useEnvio(explicar: (falha: unknown) => string) {
  const [estado, setEstado] = useState<'parado' | 'enviando' | 'demorando' | 'pronto' | 'travou'>('parado');
  const [erro, setErro] = useState<string | null>(null);
  const ocupado = useRef(false); // o estado só muda no próximo desenho da tela; dois toques rápidos passariam

  async function enviar(acao: () => Promise<unknown>) {
    if (estado === 'travou') return window.location.reload();
    if (ocupado.current) return;
    ocupado.current = true;
    setErro(null);
    setEstado('enviando');
    const relogio = setTimeout(() => setEstado('demorando'), 8000);
    try {
      await acao();
      setEstado('pronto');
    } catch (falha) {
      console.error(falha); // a tela mostra um texto simples; o motivo exato fica para quem for investigar
      setErro(explicar(falha));
      setEstado((falha as Falha)?.code === 'deadline-exceeded' ? 'travou' : 'parado');
      ocupado.current = false;
    } finally {
      clearTimeout(relogio);
    }
  }

  return { estado, erro, setErro, enviar };
}

/** A gravação não saiu por causa da internet, e não porque o servidor recusou? */
export const faltouInternet = (falha: unknown) =>
  !navigator.onLine || (falha as Falha)?.code === 'unavailable';
/** O servidor respondeu que não: o app não sabe o motivo. */
export const recusado = (falha: unknown) => (falha as Falha)?.code === 'permission-denied';
export const semResposta = (falha: unknown) => (falha as Falha)?.code === 'deadline-exceeded';
