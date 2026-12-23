// Em que tela o app está, pelo endereço da página. Assim o "voltar" do celular funciona e recarregar não perde o lugar.
import { useSyncExternalStore } from 'react';

const observadores = new Set<() => void>();
const avisar = () => observadores.forEach((f) => f());

/** Quem pergunta antes de sair, como um formulário com mudanças. Devolve `true` para ficar. */
let segurar: (() => boolean) | null = null;
let aqui = '';

window.addEventListener('popstate', () => {
  if (segurar?.()) {
    window.history.pushState({ dentro: true }, '', aqui); // o navegador já tinha voltado: desfaz
    return;
  }
  avisar();
});

function observar(f: () => void) {
  observadores.add(f);
  return () => void observadores.delete(f);
}

const endereco = () => window.location.pathname + window.location.search;

export const useRota = (): string => useSyncExternalStore(observar, endereco);

/** `trocar`: a tela atual não fica no caminho de volta, como a de criar depois que a lista foi criada. */
export function irPara(caminho: string, trocar = false): void {
  if (caminho === endereco()) return;
  if (trocar) window.history.replaceState(window.history.state, '', caminho);
  else window.history.pushState({ dentro: true }, '', caminho);
  if (!trocar) window.scrollTo(0, 0);
  avisar();
}

/** Volta uma tela. Aberta direto pelo endereço, não há para onde voltar: vai para `senao`. */
export function voltar(senao = '/'): void {
  if ((window.history.state as { dentro?: boolean } | null)?.dentro) window.history.back();
  else irPara(senao, true);
}

/** Pergunta antes de sair, se houver mudança por salvar. Devolve `false` para ficar. */
export const podeSair = (): boolean => !segurar?.();

/** A pessoa está no meio de algo que se perderia ao trocar de tela: mudança por salvar, janela aberta ou texto sendo digitado. */
export function noMeioDeAlgo(): boolean {
  const foco = document.activeElement;
  return !!segurar || !!document.querySelector('dialog[open]') || ((foco instanceof HTMLInputElement || foco instanceof HTMLTextAreaElement) && foco.value !== '');
}

/** Enquanto não for solta, `perguntar` decide se o "voltar" do celular sai mesmo da tela. */
export function segurarSaida(perguntar: () => boolean): () => void {
  segurar = perguntar;
  aqui = endereco();
  return () => { if (segurar === perguntar) segurar = null; };
}
