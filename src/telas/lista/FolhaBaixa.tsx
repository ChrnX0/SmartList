import { useId, useState, type FormEvent } from 'react';
import { situacao } from '../../dominio/item';
import { lerQuantidade, mostrarQuantidade } from '../../dominio/quantidade';
import type { Item } from '../../dominio/tipos';
import { Botao } from '../../ui/Botao';
import { caber } from './LinhaItem';
import estilos from './Lista.module.css';
import { comVirgula, faltaDe, maiuscula, NUMERO_INVALIDO } from './textos';

/** O que acontece se a baixa for confirmada, com a mesma conta que a lista usa. */
function previsao(i: Item, milesimos: number): string {
  const depois = situacao({ ...i, baixada: i.baixada + milesimos });
  if (depois.excedente > 0) return `Conclui, com ${mostrarQuantidade(depois.excedente)} a mais que o pedido`;
  return depois.concluido ? 'Conclui o item' : `${depois.restante < 2000 ? 'Vai' : 'Vão'} faltar ${mostrarQuantidade(depois.restante)}`;
}

/** Miolo da folha que dá baixa em parte. `aoEditar`: só para quem pode mudar o item. */
export function FolhaBaixa({ item: i, aoConfirmar, aoEditar }: { item: Item; aoConfirmar: (milesimos: number) => void; aoEditar?: () => void }) {
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState(false);
  const id = useId();
  const milesimos = lerQuantidade(texto);

  function confirmar(e: FormEvent) {
    e.preventDefault();
    if (milesimos === null) setErro(true);
    else aoConfirmar(milesimos);
  }

  return (
    <form className={estilos.parcial} onSubmit={confirmar}>
      <p className={estilos.resumo}>{comVirgula(maiuscula(faltaDe(i)), i.unidade)}</p>
      <label htmlFor={id}>Quanto está saindo agora?</label>
      <input id={id} data-foco-inicial inputMode="decimal" autoComplete="off" value={texto} style={caber(texto)}
        aria-invalid={erro} aria-describedby={`${id}-ajuda`}
        onChange={(e) => { setTexto(e.target.value); setErro(false); }} />
      <div id={`${id}-ajuda`} className={estilos.ajuda}>
        <p role="alert">{erro && NUMERO_INVALIDO}</p>
        {!erro && <p aria-live="polite">{milesimos === null ? 'O que faltar continua na lista.' : previsao(i, milesimos)}</p>}
      </div>
      <Botao principal type="submit" className={estilos.confirmar} style={caber(texto)}>
        {milesimos === null ? 'Dar baixa' : `Dar baixa de ${mostrarQuantidade(milesimos)}`}
      </Botao>
      {aoEditar && <Botao className={estilos.segundo} onClick={aoEditar}>Editar item</Botao>}
    </form>
  );
}
