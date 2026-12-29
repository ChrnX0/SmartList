// A casca do app para quem está numa empresa: o menu das listas, a tela pedida pelo endereço e o que abre por cima.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { EmpresaAtual } from '../../dados/empresa';
import { useEspacos, useListas, useSituacaoListas } from '../../dados/listas';
import { useMeuDia } from '../../dados/meuDia';
import { diaDe } from '../../dominio/ver';
import { useHoje } from '../../ui/useHoje';
import { useRecusas } from '../../dados/pendentes';
import { Aviso, levarAvisos } from '../../ui/Aviso';
import { irPara, useRota } from '../../ui/rota';
import { useConectado } from '../../ui/useConectado';
import { useFaixa } from '../../ui/useFaixa';
import { useEspacosComListas } from '../inicio/useEspacosComListas';
import { CtxMesa, type Acao, type Jan, type Mesa as TipoMesa, type Pop } from './contexto';
import { criarArmazem, Fonte } from './Fontes';
import { Formulario } from './Formulario';
import { JanPastaGente, Lateral } from './Lateral';
import { NovaLista, NovaPasta } from './NovaLista';
import { Folha, Ic } from './pecas';
import { Achados, prontaDaRota, VisaoPronta } from './Prontas';
import { Quadro } from './Quadro';
import { Tela } from './Tela';
import './mesa.css';

/** Quanto o aviso fica. Com "Desfazer", mais; e nunca some com o dedo ou o cursor nele. */
const [TEMPO, TEMPO_COM_ACAO] = [4000, 8000];

export function Mesa({ atual, topo, equipe }: { atual: EmpresaAtual; topo?: ReactNode; equipe: ReactNode }) {
  const rota = useRota();
  const faixa = useFaixa();
  const cel = faixa === 'celular';
  const { eu } = atual;
  const visiveis = useEspacosComListas(eu);
  const espacos = useEspacos();
  const { confirmado } = useSituacaoListas();
  const conectado = useConectado();
  const [jan, abrirJan] = useState<Jan | null>(null);
  const [pop, setPop] = useState<Pop | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; acao?: Acao; vez: number } | null>(null);
  const [dock, setDock] = useState<HTMLElement | null>(null);
  const vez = useRef(0);
  const raiz = useRef<HTMLDivElement>(null);
  const [busca, setBusca] = useState('');
  const dia = useMeuDia();
  const hoje = diaDe(useHoje());
  const armazem = useMemo(criarArmazem, [atual.empresa.id]);

  // Outra tela: o que estava aberto por cima ficou para trás.
  const [onde, id, parte] = rota.split('?')[0]!.split('/').slice(1);
  useEffect(() => {
    const planilha = onde === 'lista' && !!id && rota.endsWith('?planilha'); // a lista nova que vai receber uma planilha
    abrirJan(planilha ? { qual: 'planilha', lista: id } : null);
    setPop(null);
    setBusca('');
  }, [rota, atual.empresa.id]);

  const mesa = useMemo<TipoMesa>(() => ({
    atual, faixa, cel, dock, jan, pop, dia, busca, setBusca, armazem,
    pastas: visiveis.map((e) => ({ pasta: e.espaco, listas: e.listas, podeCriar: e.podeCriar })), listas: visiveis.flatMap((e) => e.listas),
    abrirJan: (j) => { setPop(null); abrirJan(j); }, abrirPop: setPop,
    avisar: (texto, acao) => setAviso({ texto, acao, vez: ++vez.current }),
  }), [atual, faixa, cel, dock, jan, pop, visiveis, dia, busca, armazem]);

  useEffect(() => {
    if (!aviso) return;
    let relogio: ReturnType<typeof setTimeout>;
    const contar = () => {
      relogio = setTimeout(() => (document.querySelector('#avisos')?.matches(':hover, :focus-within') ? contar() : setAviso(null)), aviso.acao ? TEMPO_COM_ACAO : TEMPO);
    };
    contar();
    return () => clearTimeout(relogio);
  }, [aviso]);

  useEffect(levarAvisos);

  const vazia = mesa.listas.length === 0;
  const todas = useListas();
  const lista = onde === 'lista' ? todas.find((l) => l.id === id) : undefined;
  const podeCriar = visiveis.some((e) => e.podeCriar) || (eu.organizador && espacos.length === 0);
  const janela = jan?.qual === 'item' || (faixa === 'monitor' && (jan?.qual === 'colunas' || jan?.qual === 'coluna'));
  const buscando = busca.trim() !== '';
  const noQuadro = onde === 'quadro' || onde === 'pasta';
  /** A tela pedida mostra itens de várias listas, e não é nenhuma delas que abre as janelas. */
  const soltas = buscando || !(onde === 'lista' || noQuadro);
  // Com lugar, o item abre ao lado, sem cobrir a lista.
  const presa = (faixa === 'monitor' || faixa === 'notebook') && janela && onde !== 'equipe' && !parte;
  const comFeitos = useMemo(() => new Set(Object.values(dia.itens).filter((x) => x.d === hoje).map((x) => x.l)), [dia, hoje]);
  const pastaAberta = jan?.qual === 'pasta-gente' ? espacos.find((e) => e.id === jan.pasta) : undefined;

  const tela = buscando && !cel && !vazia ? <Achados />
    : onde === 'equipe' ? <main className="tela simples"><div className="conteudo">{equipe}</div></main>
    : onde === 'lista' && parte === 'formulario' && lista ? <Formulario key={lista.id} lista={lista} />
    : onde === 'lista' ? (lista ? <Tela key={lista.id} lista={lista} /> : <SemLista key={id} id={id!} />)
    : vazia ? (podeCriar && (confirmado || !conectado) ? <Comeco key={atual.empresa.id} /> : <main className="comeco"><h1 id="titulo" tabIndex={-1}>Suas listas</h1><p role="status">{confirmado ? 'Nenhuma lista foi liberada para você ainda. Peça acesso a quem organiza a empresa.' : conectado ? 'Carregando as listas…' : 'Sem internet, não dá para saber quais listas existem.'}</p></main>)
    : !noQuadro && (prontaDaRota(onde) || !cel) ? <VisaoPronta key={onde ?? 'dia'} qual={prontaDaRota(onde) ?? 'dia'} />
    : !noQuadro ? null : <Quadro key={onde === 'pasta' ? id : atual.empresa.id} pasta={onde === 'pasta' ? id ?? null : null} />;
  return (
    <CtxMesa.Provider value={mesa}>
      <div id="mesa" ref={raiz} className={`mesa f-${faixa} ${presa ? 'com-dock' : ''}`}>
        {!cel ? <Lateral key={atual.empresa.id} /> : tela === null && <div className="palco">{topo}<Lateral key={atual.empresa.id} /></div>}
        {tela && <div className="palco">{topo}{cel && onde !== 'lista' && (vazia && onde !== 'equipe' ? <AEquipe /> : <VoltarAoIndice />)}{tela}</div>}
        {mesa.listas.map((l) => <Fonte key={l.id} lista={l} raiz={raiz} feitos={buscando || comFeitos.has(l.id)} soltas={soltas} />)}
        {presa && <aside className="dock" ref={setDock} />}
        {jan?.qual === 'nova' && <Folha titulo="Nova lista" meio aoFechar={() => abrirJan(null)}><NovaLista pasta={jan.pasta ?? lista?.espacoId ?? (onde === 'pasta' ? id : undefined)} aoCriar={() => abrirJan(null)} /></Folha>}
        {jan?.qual === 'pasta' && <Folha titulo="Nova pasta" meio aoFechar={() => abrirJan(null)}><NovaPasta aoCriar={() => abrirJan(null)} /></Folha>}
        {pastaAberta && <JanPastaGente pasta={pastaAberta} />}
        <Aviso texto={aviso?.texto ?? null} vez={aviso?.vez} acao={{ rotulo: aviso?.acao?.rotulo ?? 'Fechar', aoTocar: () => { const a = aviso?.acao; setAviso(null); a?.fazer(); } }} />
      </div>
    </CtxMesa.Provider>
  );
}

function VoltarAoIndice() {
  return <a className="ao-indice" href="/" onClick={(e) => { e.preventDefault(); irPara('/'); }}><Ic n="voltar" g={20} />Listas</a>;
}

/** No celular, quem ainda não tem lista não tem o índice, e é por ele que se chega à equipe e ao Sair. */
function AEquipe() {
  return <a className="ao-indice" href="/equipe" onClick={(e) => { e.preventDefault(); irPara('/equipe'); }}><Ic n="gente" g={20} />Equipe e conta</a>;
}

function Comeco() {
  return (
    <main className="comeco">
      <span className="logo grande" aria-hidden="true"><Ic n="check" g={30} /></span>
      <h1 id="titulo" tabIndex={-1}>Crie sua primeira lista</h1><p>Pedido, compras, manutenção, o que for. Toda lista funciona igual, e você escolhe as colunas de cada uma.</p>
      <NovaLista />
    </main>
  );
}

/** Por que a lista do endereço não está na tela. Nunca mostra nada do que ela tinha. */
function SemLista({ id }: { id: string }) {
  const { confirmado, falhou } = useSituacaoListas();
  const conectado = useConectado();
  const recusada = useRef(false); // continua valendo depois que a pessoa dispensa o aviso
  if (useRecusas().some((op) => op.caminho.endsWith(`/listas/${id}`) && op.descricao.startsWith('Criação'))) recusada.current = true;
  const texto = recusada.current ? 'Esta lista não foi criada.' : confirmado ? 'Esta lista não existe ou você não tem acesso a ela.'
    : falhou ? 'Não foi possível carregar a lista. O app continua tentando.' : conectado ? 'Carregando a lista…' : 'Esta lista ainda não está neste aparelho. Ela abre quando a internet voltar.';
  return <main className="comeco"><h1 id="titulo" tabIndex={-1}>Lista</h1><p role="status">{texto}</p>{(confirmado || recusada.current) && <button type="button" className="b" onClick={() => irPara('/')}>Ver todas as listas</button>}</main>;
}
