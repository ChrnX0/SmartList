import type { SituacaoBusca } from '../../dados/useItens';
import type { Item, Membro } from '../../dominio/tipos';
import { Bloco } from '../../ui/Bloco';
import { Botao } from '../../ui/Botao';
import linhas from '../../ui/Linhas.module.css';
import { Grupo } from './Grupo';
import { Quem } from './LinhaItem';
import estilos from './Lista.module.css';

/** Os itens excluídos, que podem voltar. Só são buscados quando a pessoa abre: ver `aoAbrir`. */
export function Excluidos({ itens, aberto, situacao, conectado, nome, quem, aoAbrir, aoRecuperar, aoVerHistorico }: {
  itens: Item[]; aberto: boolean; situacao: SituacaoBusca; conectado: boolean; nome: (i: Item) => string; quem: (uid: string) => Pick<Membro, 'nome' | 'fotoUrl'>;
  aoAbrir: (aberto: boolean) => void; aoRecuperar: (i: Item) => void; aoVerHistorico: (i: Item) => void;
}) {
  const chegou = situacao === 'pronta' || itens.length > 0;
  const texto = situacao === 'falhou' || situacao === 'negada' ? 'Não foi possível carregar os itens excluídos.'
    : chegou ? (itens.length === 0 ? 'Nenhum item excluído.' : null)
    : conectado ? 'Carregando os itens excluídos…' : 'Sem internet, não dá para ver os itens excluídos que ainda não estão neste aparelho.';
  return (
    <Grupo nome="Excluídos" total={aberto && chegou ? itens.length : undefined} nivel={2} titulo="h2" abertoNoInicio={false} aoMudar={aoAbrir}>
      <Bloco>
        {aberto && texto && <p role="status" className={linhas.linha}>{texto}</p>}
        {aberto && itens.length > 0 && (
          <ul>
            {itens.map((i) => (
              <li key={i.id} className={estilos.item} data-outro={i.id} aria-label={nome(i)}>
                <Quem nome={nome(i)} quem={quem(i.ultimo.uid)} aoTocar={() => aoVerHistorico(i)} />
                <span className={estilos.nome}>{nome(i)}</span>
                <Botao className={estilos.restaurar} aria-label={`Recuperar ${nome(i)}`} onClick={() => aoRecuperar(i)}>Recuperar</Botao>
              </li>
            ))}
          </ul>
        )}
      </Bloco>
    </Grupo>
  );
}
