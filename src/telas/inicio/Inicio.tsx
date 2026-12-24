import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { EmpresaAtual } from '../../dados/empresa';
import { criarEspaco, NOME_MAXIMO, useEspacos, useListas, useSituacaoListas } from '../../dados/listas';
import { usePrevias, type Previa } from '../../dados/usePrevias';
import { situacao } from '../../dominio/item';
import { erroNoNome } from '../../dominio/nome';
import { mostrarQuantidade } from '../../dominio/quantidade';
import type { Item, Lista } from '../../dominio/tipos';
import { Bloco } from '../../ui/Bloco';
import { Botao } from '../../ui/Botao';
import { Campo } from '../../ui/Campo';
import { Elo } from '../../ui/Elo';
import { Folha } from '../../ui/Folha';
import linhas from '../../ui/Linhas.module.css';
import { Marca } from '../../ui/Marca';
import { segurarToque } from '../../ui/toqueDuplo';
import { useConectado } from '../../ui/useConectado';
import { useFaixa } from '../../ui/useFaixa';
import estilos from './Inicio.module.css';
import { NOMES_MODELOS } from './modelos';
import { useEspacosComListas, type EspacoComListas } from './useEspacosComListas';

const NENHUMA: Lista[] = [];

let abertaPorUltimo: string | null = null; // para o foco voltar à lista de onde a pessoa veio, ou ao título

const quanto = (l: Lista, i: Item) => (l.temQuantidade ? `${mostrarQuantidade(situacao(i).restante)} ${i.unidade}`.trim() : '');

/** O que falta na lista, sem precisar abrir. Fica fora do link: o nome dele continua sendo só o da lista. */
function Espia({ lista, previa }: { lista: Lista; previa: Previa }) {
  if (previa.itens.length === 0) return previa.pronta && !previa.haMais ? <p className={estilos.apoio}>Nada em aberto</p> : null;
  return (
    <ul className={estilos.espia} aria-label={`O que falta em ${lista.nome}`}>
      {previa.itens.map(({ id, nome, item }) => <li key={id}><span>{nome}</span>{quanto(lista, item) && <b>{quanto(lista, item)}</b>}</li>)}
      {previa.haMais && <li className={estilos.apoio}>e outros</li>}
    </ul>
  );
}

function Espaco({ espaco, listas, podeCriar, podeCompartilhar, previas }: EspacoComListas & { podeCompartilhar: boolean; previas: ReadonlyMap<string, Previa> }) {
  const id = useId();
  return (
    <section className={estilos.espaco}>
      <h3 id={id} className={linhas.titulo}>{espaco.nome}</h3>
      <p className={linhas.nota}>{espaco.arquivado && 'Arquivado'}</p>
      <Bloco className={estilos.listas}>
        {listas.length > 0 && (
          <ul className={linhas.linhas} aria-labelledby={id}>
            {listas.map((l) => (
              <li key={l.id}>
                <Elo id={`lista-${l.id}`} para={`/lista/${l.id}`} className={`${linhas.linha} ${estilos.lista}`}><Marca nome={l.nome} /><span>{l.nome}</span></Elo>
                {previas.has(l.id) && <Espia lista={l} previa={previas.get(l.id)!} />}
              </li>
            ))}
          </ul>
        )}
        {podeCriar && (
          <Elo para={`/nova?espaco=${espaco.id}`} aria-label={`Criar lista em ${espaco.nome}`} className={`${linhas.linha} ${linhas.acao}`}>
            <span>Criar lista</span>
          </Elo>
        )}
        {podeCompartilhar && (
          <Elo id={`lista-espaco-${espaco.id}`} para={`/espaco/${espaco.id}/compartilhar`} aria-label={`Compartilhar o espaço ${espaco.nome}`} onClickCapture={segurarToque}
            className={`${linhas.linha} ${linhas.acao}`}>
            <span>Compartilhar</span>
          </Elo>
        )}
      </Bloco>
    </section>
  );
}

function Modelos() {
  const id = useId();
  return (
    <section>
      <h3 id={id} className={linhas.titulo}>Crie a primeira lista</h3>
      <p className={linhas.nota}>Escolha um modelo. Dá para mudar os campos depois.</p>
      <Bloco>
        <ul className={linhas.linhas} aria-labelledby={id}>
          {NOMES_MODELOS.map((m) => (
            <li key={m.base}><Elo para={`/nova?modelo=${m.base}`} className={linhas.linha}><span>{m.nome}<small>{m.serve}</small></span></Elo></li>
          ))}
        </ul>
      </Bloco>
    </section>
  );
}

function CriarEspaco() {
  const [aberta, setAberta] = useState(false);
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const campo = useRef<HTMLInputElement>(null);

  function criar(e: FormEvent) {
    e.preventDefault();
    const problema = erroNoNome(nome, 'do espaço');
    if (problema) {
      setErro(problema);
      campo.current?.focus();
      return;
    }
    criarEspaco(nome);
    setAberta(false);
  }

  return (
    <div className={estilos.criarEspaco}>
      <Botao onClick={() => { setNome(''); setErro(null); setAberta(true); }}>Criar espaço</Botao>
      <Folha aberta={aberta} titulo="Novo espaço" aoFechar={() => setAberta(false)}>
        <form className={estilos.semBorda} onSubmit={criar} noValidate>
          <p>Um espaço junta as listas de um lugar ou de uma equipe, como "Loja A" ou "Fábrica".</p>
          <Campo rotulo="Nome do espaço" ref={campo} data-foco-inicial value={nome} maxLength={NOME_MAXIMO} erro={erro}
            onChange={(e) => { setNome(e.target.value); setErro(null); }} />
          <Botao type="submit" principal>Criar</Botao>
        </form>
      </Folha>
    </div>
  );
}

/** Os espaços e as listas que esta pessoa pode ver. Na empresa nova, os modelos no lugar da tela vazia. */
export function Inicio({ eu }: { eu: EmpresaAtual['eu'] }) {
  const [listas, espacos] = [useListas(), useEspacos()];
  const { confirmado, falhou } = useSituacaoListas();
  const conectado = useConectado();
  const abertas = listas.filter((l) => !l.arquivada);
  const visiveis = useEspacosComListas(eu);
  // No celular a tela mostra só os nomes, então nada é buscado.
  const previas = usePrevias(useFaixa() === 'celular' ? NENHUMA : visiveis.flatMap((e) => e.listas));
  const vazio = abertas.length === 0;
  const temArquivada = listas.length > abertas.length || (eu.organizador && espacos.some((e) => e.arquivado));

  useEffect(() => {
    if (abertaPorUltimo === null) return;
    const alvo = document.getElementById(`lista-${abertaPorUltimo}`) ?? document.getElementById('titulo');
    abertaPorUltimo = null;
    alvo?.focus();
  }, []);

  return (
    <>
      <p role="status" className={estilos.situacao}>
        {falhou ? 'Não foi possível carregar as listas. O app continua tentando.'
          : vazio && !confirmado && (conectado ? 'Carregando as listas…' : 'Sem internet, não dá para saber quais listas existem.')}
      </p>
      {vazio && confirmado && !eu.organizador && (
        <Bloco className={estilos.pilha}>
          <p>Nenhuma lista foi liberada para você ainda.</p>
          <p className={estilos.apoio}>Peça acesso a quem organiza a empresa.</p>
        </Bloco>
      )}
      {/* Sem internet, a cópia vazia não prova que não há listas, mas criar uma continua possível. */}
      {vazio && eu.organizador && (confirmado || !conectado) && <Modelos />}
      {visiveis.map((e) => <Espaco key={e.espaco.id} {...e} podeCompartilhar={eu.organizador && e.espaco.id !== ''} previas={previas} />)}
      {/* Antes de os espaços chegarem, o novo repetiria a ordem de outro. */}
      {eu.organizador && (confirmado || !conectado || espacos.length > 0) && <CriarEspaco />}
      {temArquivada && (
        <Bloco className={estilos.criarEspaco}><Elo id="lista-arquivadas" para="/arquivadas" onClickCapture={segurarToque} className={linhas.linha}><span>Arquivadas</span></Elo></Bloco>
      )}
    </>
  );
}

/** Chamada pelas telas de dentro: ao voltar, o foco vai para esta lista. */
export const lembrarAberta = (id: string): void => { abertaPorUltimo = id; };
