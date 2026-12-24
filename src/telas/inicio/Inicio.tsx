import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { EmpresaAtual } from '../../dados/empresa';
import { criarEspaco, NOME_MAXIMO, useEspacos, useListas, useSituacaoListas } from '../../dados/listas';
import { erroNoNome } from '../../dominio/nome';
import type { Espaco, Lista } from '../../dominio/tipos';
import { Bloco } from '../../ui/Bloco';
import { Botao } from '../../ui/Botao';
import { Campo } from '../../ui/Campo';
import { Elo } from '../../ui/Elo';
import { Folha } from '../../ui/Folha';
import linhas from '../../ui/Linhas.module.css';
import { segurarToque } from '../../ui/toqueDuplo';
import { useConectado } from '../../ui/useConectado';
import estilos from './Inicio.module.css';
import { NOMES_MODELOS } from './modelos';

let abertaPorUltimo: string | null = null; // para o foco voltar à lista de onde a pessoa veio, ou ao título

function EspacoComListas({ espaco, listas, podeCriar, podeCompartilhar }: {
  espaco: Pick<Espaco, 'id' | 'nome' | 'arquivado'>; listas: Lista[]; podeCriar: boolean; podeCompartilhar: boolean;
}) {
  const id = useId();
  return (
    <section>
      <h3 id={id} className={linhas.titulo}>{espaco.nome}</h3>
      <p className={linhas.nota}>{espaco.arquivado && 'Arquivado'}</p>
      <Bloco>
        {listas.length > 0 && (
          <ul className={linhas.linhas} aria-labelledby={id}>
            {listas.map((l) => (
              <li key={l.id}><Elo id={`lista-${l.id}`} para={`/lista/${l.id}`} className={linhas.linha}><span>{l.nome}</span></Elo></li>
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
  const podeCriar = (e: Espaco) => !e.arquivado && (eu.organizador || e.criadores.includes(eu.uid));
  const daqui = (e: { id: string }) => abertas.filter((l) => l.espacoId === e.id);
  // Quem não organiza só vê o espaço em que tem lista ou pode criar uma. Arquivado e vazio não interessa a ninguém.
  const visiveis = espacos.filter((e) => daqui(e).length > 0 || podeCriar(e));
  // O espaço pode ainda não ter chegado ao aparelho: a lista não pode sumir por isso.
  const soltas = abertas.filter((l) => !espacos.some((e) => e.id === l.espacoId));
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
      {visiveis.map((e) => <EspacoComListas key={e.id} espaco={e} listas={daqui(e)} podeCriar={podeCriar(e)} podeCompartilhar={eu.organizador} />)}
      {soltas.length > 0 && <EspacoComListas espaco={{ id: '', nome: 'Outras listas', arquivado: false }} listas={soltas} podeCriar={false} podeCompartilhar={false} />}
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
