// As buscas da última lista continuam ligadas por um minuto depois que a pessoa sai dela. Se ela volta nesse tempo, o
// Firestore aproveita o que já tem na memória e não relê tudo do aparelho: 500 itens abrem em cerca de metade do tempo.
import { observarEmpresa } from './empresa';

const ESPERA = 60_000;
let espera: { dono: string; parar: () => void } | null = null;

export const emEspera = (dono: string) => espera?.dono === dono;

export function desligarEspera(): void {
  const antes = espera;
  espera = null;
  antes?.parar();
}

/** Só cabe uma lista: a que estava aqui desliga na hora. `vale`: a conta, o papel e a empresa ainda são os destas buscas? */
export function porEmEspera(dono: string, vale: () => boolean, buscas: (() => void)[]): void {
  desligarEspera();
  const relogio = setTimeout(desligarEspera, ESPERA);
  const deixarDeObservar = observarEmpresa(() => { if (!vale()) desligarEspera(); });
  espera = {
    dono,
    parar: () => {
      clearTimeout(relogio);
      deixarDeObservar();
      buscas.forEach((parar) => parar());
    },
  };
  if (!vale()) desligarEspera(); // a conta ou a empresa já mudou: foi por isso que a tela saiu
}
