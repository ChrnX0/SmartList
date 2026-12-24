import { useState } from 'react';
import cores from '../../ui/Cores.module.css';
import { Icone } from '../../ui/Icone';
import opcoes from '../../ui/Opcoes.module.css';
import meus from './EditorLista.module.css';

/** Na ordem das oito cores de `tokens.css`. */
const NOMES = ['Rosa', 'Verde', 'Amarelo', 'Roxo', 'Menta', 'Azul', 'Laranja', 'Marrom'];

/** Cada opção na cor dela. Tocar abre as oito cores logo abaixo, e escolher uma fecha. */
export function CoresDasOpcoes({ todas, corDe, aoPintar }: { todas: string[]; corDe: (o: string) => number; aoPintar: (o: string, cor: number) => void }) {
  const [aberta, setAberta] = useState<string | null>(null);
  if (todas.length === 0) return null;
  const pintando = aberta !== null && todas.includes(aberta) ? aberta : null;
  return (
    <fieldset className={opcoes.campo}>
      <legend>Cores: toque numa opção para trocar</legend>
      <div className={opcoes.opcoes}>
        {todas.map((o) => (
          <button type="button" key={o} aria-label={`Trocar a cor de ${o}`} aria-expanded={o === pintando} className={`${opcoes.opcao} ${cores[`cor${corDe(o)}`]}`}
            onClick={() => setAberta(o === pintando ? null : o)}>{o}</button>
        ))}
      </div>
      {pintando !== null && (
        <div role="group" aria-label={`Cor de ${pintando}`} className={meus.paleta}>
          <span aria-hidden="true">Cor de {pintando}</span>
          {NOMES.map((nome, i) => (
            <button type="button" key={nome} aria-label={nome} aria-pressed={corDe(pintando) === i} className={cores[`cor${i}`]} onClick={() => aoPintar(pintando, i)}>
              {corDe(pintando) === i && <Icone nome="check" />}
            </button>
          ))}
        </div>
      )}
    </fieldset>
  );
}
