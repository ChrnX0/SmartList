import type { Item } from '../../dominio/tipos';
import { Bloco } from '../../ui/Bloco';
import linhas from '../../ui/Linhas.module.css';
import { Grupo } from './Grupo';
import { LinhaConcluida, type PropsLinha } from './LinhaItem';

/** Os itens concluídos, recolhidos, no fim da lista. */
export function Concluidos({ itens, haMais, buscarMais, linhaDe }: {
  itens: Item[]; haMais: boolean; buscarMais: () => void; linhaDe: (i: Item) => PropsLinha;
}) {
  if (itens.length === 0 && !haMais) return null;
  return (
    <Grupo nome="Concluídos" total={haMais ? `${itens.length}+ itens` : itens.length} nivel={1} abertoNoInicio={false}>
      <Bloco>
        <ul>{itens.map((i) => <LinhaConcluida key={i.id} {...linhaDe(i)} />)}</ul>
        {haMais && <button type="button" className={`${linhas.linha} ${linhas.acao}`} onClick={buscarMais}><span>Ver mais antigos</span></button>}
      </Bloco>
    </Grupo>
  );
}
