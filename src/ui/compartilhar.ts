export type Resultado = 'compartilhado' | 'cancelado' | 'copiado' | 'falhou';

/** Abre a janela de compartilhar do aparelho. Se ela não existe ou não abre, copia o endereço. */
export async function compartilhar(texto: string, url: string): Promise<Resultado> {
  if (typeof navigator.share === 'function') { // computador e navegador antigo podem não ter
    try {
      await navigator.share({ title: 'SmartList', text: texto, url });
      return 'compartilhado';
    } catch (erro) {
      // AbortError: a pessoa fechou a janela. InvalidStateError: tocou de novo com ela ainda aberta.
      if (['AbortError', 'InvalidStateError'].includes((erro as DOMException).name)) return 'cancelado';
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return 'copiado';
  } catch {
    return 'falhou';
  }
}
