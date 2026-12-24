import { useEffect, useId, type ReactNode } from 'react';
import type { EmpresaAtual } from '../../dados/empresa';
import { arquivarEspaco, useEspacos, useListas, useSituacaoListas } from '../../dados/listas';
import { Bloco } from '../../ui/Bloco';
import { Botao } from '../../ui/Botao';
import { Elo } from '../../ui/Elo';
import linhas from '../../ui/Linhas.module.css';
import { segurarToque } from '../../ui/toqueDuplo';
import { Topo } from '../../ui/Topo';
import { useConectado } from '../../ui/useConectado';
import { useFocoDeVolta } from '../../ui/useFocoDeVolta';
import { useHoje } from '../../ui/useHoje';
import { mostrarQuando } from '../lista/textos';
import { lembrarAberta } from './Inicio';
import estilos from './Inicio.module.css';

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  const id = useId();
  return (
    <section>
      <h2 id={id} className={linhas.titulo}>{titulo}</h2>
      <Bloco><ul className={linhas.linhas} aria-labelledby={id}>{children}</ul></Bloco>
    </section>
  );
}

/** O que saiu do início por estar arquivado. A lista abre só para leitura, e é nela que se desarquiva. */
export function Arquivadas({ eu }: { eu: EmpresaAtual['eu'] }) {
  const espacos = useEspacos();
  const listas = useListas().filter((l) => l.arquivada);
  const arquivados = eu.organizador ? espacos.filter((e) => e.arquivado) : [];
  const { confirmado, falhou } = useSituacaoListas();
  const conectado = useConectado();
  const hoje = useHoje();
  const sumindo = useFocoDeVolta(() => document.getElementById('titulo'));
  useEffect(() => lembrarAberta('arquivadas'), []);
  const vazio = listas.length + arquivados.length === 0;
  const texto = falhou ? 'Não foi possível carregar as listas. O app continua tentando.'
    : !vazio ? null
    : confirmado ? 'Nada arquivado.'
    : conectado ? 'Carregando as listas…' : 'Sem internet, não dá para saber o que está arquivado.';
  return (
    <>
      <Topo titulo="Arquivadas" />
      {texto && <Bloco className={estilos.pilha}><p role="status">{texto}</p></Bloco>}
      {listas.length > 0 && (
        <Secao titulo="Listas">
          {listas.map((l) => (
            <li key={l.id}>
              <Elo para={`/lista/${l.id}`} onClickCapture={segurarToque} className={linhas.linha}>
                <span>
                  {l.nome}<small>{espacos.find((e) => e.id === l.espacoId)?.nome}</small>
                  {l.concluidaEm && <small>Concluída {mostrarQuando(l.concluidaEm.toDate(), hoje)}</small>}
                </span>
              </Elo>
            </li>
          ))}
        </Secao>
      )}
      {arquivados.length > 0 && (
        <Secao titulo="Espaços">
          {arquivados.map((e) => (
            <li key={e.id} className={linhas.linha}>
              <span>{e.nome}</span>
              <Botao aria-label={`Desarquivar o espaço ${e.nome}`}
                onClick={(ev) => { segurarToque(ev); sumindo.current = ev.currentTarget; arquivarEspaco(e, false); }}>Desarquivar</Botao>
            </li>
          ))}
        </Secao>
      )}
    </>
  );
}
