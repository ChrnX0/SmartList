import { useEffect, useState, type ReactNode, type RefObject } from 'react';
import type { EmpresaAtual } from '../../dados/empresa';
import { renomearLista, useEspacos } from '../../dados/listas';
import { podeArquivar, podeDuplicar } from '../../dominio/permissao';
import type { Lista } from '../../dominio/tipos';
import { Elo } from '../../ui/Elo';
import { Folha } from '../../ui/Folha';
import linhas from '../../ui/Linhas.module.css';
import { segurarToque, useToqueDuplo } from '../../ui/toqueDuplo';
import { useFocoDeVolta } from '../../ui/useFocoDeVolta';
import { MudarNome } from '../pessoas/MudarNome';
import estilos from './Lista.module.css';
import { MudarEspaco } from './MudarEspaco';

function oQuePode(lista: Lista, { eu }: EmpresaAtual, espacos: ReturnType<typeof useEspacos>) {
  const muda = eu.organizador && !lista.arquivada;
  const arquiva = !lista.arquivada && podeArquivar(lista, eu); // as regras deixam mudar o nome a quem deixam arquivar
  return { muda, arquiva, duplica: podeDuplicar(espacos.find((e) => e.id === lista.espacoId), eu) };
}
export const temAcoes = (...de: Parameters<typeof oQuePode>): boolean => Object.values(oQuePode(...de)).some(Boolean);

interface Props {
  lista: Lista;
  atual: EmpresaAtual;
  aberta: boolean;
  aoFechar: () => void;
  aoArquivar: (botao: Element) => void;
  /** O botão que abre: o foco volta para ele. */
  botao: RefObject<HTMLElement | null>;
  children: ReactNode;
}

/** O menu com o que dá para fazer com a lista inteira. Só entra o que esta pessoa pode. No editor de campos nada vale antes de "Salvar": ali o toque duplo não precisa de proteção. */
export function AcoesDaLista({ lista, atual, aberta, aoFechar, aoArquivar, botao, children }: Props) {
  const { muda, arquiva, duplica } = oQuePode(lista, atual, useEspacos());
  const [folha, setFolha] = useState<'nome' | 'espaco' | null>(null);
  const toque = useToqueDuplo(folha ?? (aberta ? 'menu' : ''));
  const sumindo = useFocoDeVolta(() => document.getElementById('titulo'));
  const fechar = () => setFolha(null);
  // Arquivada, ou sem poder mais, por outra pessoa: a folha fecha e não volta sozinha.
  const pode = folha === null || (folha === 'nome' ? arquiva : muda);
  useEffect(() => { if (!pode) { sumindo.current = botao.current; fechar(); } }, [pode, sumindo, botao]);

  const elos = [
    ...(muda ? [['compartilhar', 'Compartilhar']] : []), ...(duplica ? [['duplicar', 'Duplicar lista']] : []), ...(muda ? [['campos', 'Editar campos']] : []),
  ];
  const classe = `${linhas.linha} ${linhas.acao}`;
  // Uma folha por vez: o menu fecha quando a outra abre, e ao fechá-la o foco volta ao ⋯.
  const abrir = (qual: typeof folha) => () => { aoFechar(); setFolha(qual); };
  return (
    <div {...toque} style={{ display: 'contents' }}>{/* só guarda as folhas: não ocupa lugar na tela */}
      <Folha aberta={aberta} titulo="Opções da lista" aoFechar={aoFechar}>
        {(elos.length > 0 || arquiva) && <ul className={`${linhas.linhas} ${estilos.menu}`} aria-label="Ações da lista">
          {elos.map(([parte, nome]) => <li key={parte}><Elo para={`/lista/${lista.id}/${parte}`} onClickCapture={parte === 'campos' ? undefined : segurarToque} className={classe}><span>{nome}</span></Elo></li>)}
          {arquiva && <li><button type="button" className={classe} onClick={abrir('nome')}><span>Mudar nome da lista</span></button></li>}
          {muda && <li><button type="button" className={classe} onClick={abrir('espaco')}><span>Mudar de espaço</span></button></li>}
          {arquiva && <li><button type="button" className={classe} onClick={(e) => { segurarToque(e); aoArquivar(e.currentTarget); }}><span>Arquivar lista</span></button></li>}
        </ul>}
        {children}
      </Folha>
      <Folha aberta={folha === 'nome' && arquiva} titulo="Mudar nome da lista" aoFechar={fechar}>
        <MudarNome atual={lista.nome} rotulo="Nome da lista" de="da lista" explica="Todos que têm acesso à lista veem este nome."
          aoSalvar={(nome) => renomearLista(lista, nome)} aoTerminar={fechar} />
      </Folha>
      <Folha aberta={folha === 'espaco' && muda} titulo="Mudar de espaço" aoFechar={fechar}>
        <MudarEspaco lista={lista} atual={atual} aoTerminar={fechar} />
      </Folha>
    </div>
  );
}
