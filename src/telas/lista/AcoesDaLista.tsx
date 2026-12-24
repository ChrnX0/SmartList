import { useEffect, useRef, useState, type MouseEvent } from 'react';
import type { EmpresaAtual } from '../../dados/empresa';
import { renomearLista, useEspacos } from '../../dados/listas';
import { podeArquivar, podeDuplicar } from '../../dominio/permissao';
import type { Lista } from '../../dominio/tipos';
import { Bloco } from '../../ui/Bloco';
import { Elo } from '../../ui/Elo';
import { Folha } from '../../ui/Folha';
import linhas from '../../ui/Linhas.module.css';
import { segurarToque, useToqueDuplo } from '../../ui/toqueDuplo';
import { useFocoDeVolta } from '../../ui/useFocoDeVolta';
import simples from '../inicio/Inicio.module.css';
import { MudarNome } from '../pessoas/MudarNome';
import { MudarEspaco } from './MudarEspaco';

/** O que dá para fazer com a lista inteira. Só entra o que esta pessoa pode. No editor de campos nada vale antes de "Salvar": ali o toque duplo não precisa de proteção. */
export function AcoesDaLista({ lista, atual, aoArquivar }: { lista: Lista; atual: EmpresaAtual; aoArquivar: (botao: Element) => void }) {
  const { eu } = atual;
  const espaco = useEspacos().find((e) => e.id === lista.espacoId);
  const [folha, setFolha] = useState<'nome' | 'espaco' | null>(null);
  const toque = useToqueDuplo(folha ?? '');
  const tocado = useRef<Element | null>(null);
  const sumindo = useFocoDeVolta(() => document.getElementById('titulo'));
  const fechar = () => setFolha(null);
  const muda = eu.organizador && !lista.arquivada;
  const arquiva = !lista.arquivada && podeArquivar(lista, eu); // as regras deixam mudar o nome a quem deixam arquivar
  // Arquivada, ou sem poder mais, por outra pessoa: a folha fecha e não volta sozinha.
  const pode = folha === null || (folha === 'nome' ? arquiva : muda);
  useEffect(() => { if (!pode) { sumindo.current = tocado.current; fechar(); } }, [pode, sumindo]);

  const elos = [
    ...(muda ? [['compartilhar', 'Compartilhar']] : []), ...(podeDuplicar(espaco, eu) ? [['duplicar', 'Duplicar lista']] : []), ...(muda ? [['campos', 'Editar campos']] : []),
  ];
  if (elos.length === 0 && !arquiva) return null;
  const classe = `${linhas.linha} ${linhas.acao}`;
  const abrir = (qual: typeof folha) => (e: MouseEvent) => { tocado.current = e.currentTarget; setFolha(qual); };
  return (
    <div {...toque}>
      <Bloco className={simples.criarEspaco}>
        <ul className={linhas.linhas} aria-label="Ações da lista">
          {elos.map(([parte, nome]) => <li key={parte}><Elo para={`/lista/${lista.id}/${parte}`} onClickCapture={parte === 'campos' ? undefined : segurarToque} className={classe}><span>{nome}</span></Elo></li>)}
          {arquiva && <li><button type="button" className={classe} onClick={abrir('nome')}><span>Mudar nome da lista</span></button></li>}
          {muda && <li><button type="button" className={classe} onClick={abrir('espaco')}><span>Mudar de espaço</span></button></li>}
          {arquiva && <li><button type="button" className={classe} onClick={(e) => { segurarToque(e); aoArquivar(e.currentTarget); }}><span>Arquivar lista</span></button></li>}
        </ul>
      </Bloco>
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
