import type { User } from 'firebase/auth';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { vigiarAvisos } from './dados/avisos';
import { vigiarCancelamentos } from './dados/cancelamentos';
import { abrirEmpresa, mostrarConvites, useSituacao, vigiarEmpresa, type EmpresaAtual, type Situacao } from './dados/empresa';
import { configFaltando } from './dados/firebase';
import { vigiarListas } from './dados/listas';
import { dispensarRecusas, usePendentes, useRecusas, vigiarAntigas } from './dados/pendentes';
import { useSessao, type Sessao } from './dados/sessao';
import { esquecerToque, toqueDoEndereco, useToque, type Toque } from './dados/toque';
import { nomeOuEmail } from './dominio/convite';
import { estaVazio } from './dominio/nome';
import { EditorLista } from './telas/editor-lista/EditorLista';
import { NovaLista } from './telas/editor-lista/NovaLista';
import { Lateral } from './telas/casca/Lateral';
import { Entrar } from './telas/entrar/Entrar';
import { AceitarConvite, NAO_VALE } from './telas/inicio/AceitarConvite';
import { CriarEmpresa } from './telas/inicio/CriarEmpresa';
import { Arquivadas } from './telas/inicio/Arquivadas';
import { CompartilharEspaco } from './telas/inicio/CompartilharEspaco';
import { Inicio } from './telas/inicio/Inicio';
import { Compartilhar } from './telas/lista/Compartilhar';
import { Duplicar } from './telas/lista/Duplicar';
import { TelaLista } from './telas/lista/Lista';
import { useAvisosDeCancelamento } from './telas/pessoas/Cancelamentos';
import { Pessoas } from './telas/pessoas/Pessoas';
import { Aviso } from './ui/Aviso';
import { AvisoRecusa } from './ui/AvisoRecusa';
import { AvisoVersao } from './ui/AvisoVersao';
import { BarraConexao } from './ui/BarraConexao';
import { Bloco } from './ui/Bloco';
import { Botao } from './ui/Botao';
import { BotaoSair } from './ui/BotaoSair';
import { Escolha } from './ui/Campo';
import { irPara, noMeioDeAlgo, podeSair, useRota } from './ui/rota';
import { useConectado } from './ui/useConectado';
import { useFocoDeVolta } from './ui/useFocoDeVolta';
import estilos from './App.module.css';

/** A empresa aberta ou, para quem não tem, como conseguir uma. */
function MinhaEmpresa({ situacao, email, aoEntrar, aoRecusar, aoEsconder, aoMostrar }: {
  situacao: Situacao; email: string; aoEntrar: (empresaId: string) => void;
  aoRecusar: (empresaId: string, botao: Element) => void; aoEsconder: (botao: Element) => void; aoMostrar: (botao: Element) => void;
}) {
  const { estado, atual, empresas, convites, escondidos, convidados, aberta, daCopia } = situacao;
  const conectado = useConectado();
  return (
    <>
      {/* Pessoa em uma empresa também pode ser convidada para outra. */}
      {convites.map((c) => <AceitarConvite key={c.empresaId} convite={c} email={email} aoEntrar={aoEntrar} aoRecusar={aoRecusar} aoEsconder={aoEsconder} />)}
      {escondidos > 0 && (
        <Bloco className={estilos.conteudo}><Botao onClick={(e) => aoMostrar(e.currentTarget)}>Mostrar convites escondidos</Botao></Bloco>
      )}
      {estado === 'sem-empresa' && <CriarEmpresa principal={convites.length === 0} escondido={escondidos > 0} email={email} />}
      {/* Fica na tela enquanto a outra empresa carrega: se sumisse, quem usa teclado perderia o lugar. */}
      {aberta && empresas.length > 1 && (
        <Bloco className={estilos.conteudo}>
          <Escolha rotulo="Empresa" valor={aberta} aoEscolher={abrirEmpresa}
            opcoes={empresas.map((e) => ({ id: e.id, nome: e.nome || 'Carregando…' }))} />
        </Bloco>
      )}
      {atual && (
        <>
          <h2 className={estilos.empresa}>{atual.empresa.nome}</h2>
          {/* Lado a lado no notebook; uma embaixo da outra onde não cabem as duas. */}
          <div className={estilos.colunas} data-largo>
            <div><Inicio key={`listas ${atual.empresa.id}`} eu={atual.eu} /></div>
            <div><Pessoas key={atual.empresa.id} atual={atual} convidados={convidados} incompleta={!conectado && daCopia} /></div>
          </div>
        </>
      )}
      {estado === 'procurando' && (
        <Bloco className={estilos.conteudo}>
          {/* A cópia vazia do aparelho não prova que não há empresa: sem internet, o app diz que não sabe. */}
          <p role="status">{conectado ? 'Procurando sua empresa…' : 'Sem internet, não dá para saber se você já está em uma empresa.'}</p>
        </Bloco>
      )}
      {estado === 'falhou' && (
        <Bloco className={estilos.conteudo}>
          <Parado texto="Não foi possível carregar sua empresa." />
        </Bloco>
      )}
    </>
  );
}

const Titulo = () => <h1 id="titulo" className={estilos.titulo} tabIndex={-1}>SmartList</h1>;

/** A tela de dentro que o endereço pede, ou null para o início. */
function telaDaRota(rota: string, atual: EmpresaAtual): ReactNode {
  const { eu } = atual;
  const { pathname, search } = new URL(rota, window.location.origin);
  const [, onde, id, parte] = pathname.split('/');
  if (onde === 'nova') return <NovaLista eu={eu} busca={search} />;
  if (onde === 'arquivadas') return <Arquivadas eu={eu} />;
  if (onde === 'espaco' && id && parte === 'compartilhar') return <CompartilharEspaco key={id} id={id} atual={atual} />;
  if (onde === 'lista' && id && parte === 'compartilhar') return <Compartilhar key={id} id={id} atual={atual} />;
  if (onde === 'lista' && id && parte === 'duplicar') return <Duplicar key={id} id={id} atual={atual} />;
  if (onde === 'lista' && id && parte === 'campos') return <EditorLista key={id} id={id} eu={eu} />;
  if (onde === 'lista' && id) return <TelaLista key={id} id={id} atual={atual} />;
  return null;
}

/** O que aparece para quem entrou. */
function Dentro({ usuario, pendentes }: { usuario: User; pendentes: number }) {
  const recusas = useRecusas();
  const situacao = useSituacao();
  const { estado, atual, empresas, convites } = situacao;
  const [aviso, setAviso] = useState<{ texto: string; saiuDe?: string } | null>(null); // `saiuDe`: o código da empresa
  const [recusado, setRecusado] = useState<string | null>(null); // a empresa do convite que o servidor não aceitou
  const [entrouEm, setEntrouEm] = useState<string | null>(null);
  const antes = useRef({ estado, atual });
  const sumindo = useFocoDeVolta(() => document.getElementById('titulo'));
  const cancelamentos = useAvisosDeCancelamento();
  const rota = useRota();
  const tela = atual && telaDaRota(rota, atual);

  useEffect(() => vigiarEmpresa(usuario), [usuario]);
  useEffect(() => vigiarListas(), [usuario]);
  useEffect(() => vigiarCancelamentos(), [usuario.uid]);
  useEffect(() => vigiarAvisos(), [usuario.uid]);

  // Toque num aviso do celular. A lista pode ser de outra empresa: aí ela abre primeiro, e a lista logo depois.
  const toque = useToque();
  const destino = useRef<Toque | null>(null);
  const [adiado, setAdiado] = useState<Toque | null>(null); // chegou no meio de algo que a pessoa perderia
  const participa = (t: Toque) => empresas.some((e) => e.id === t.empresaId);
  const irPeloToque = (t: Toque) => {
    setAdiado(null);
    if (!participa(t)) return setAviso({ texto: 'Você não faz mais parte da empresa desse aviso.' });
    if (t.empresaId === situacao.aberta) return irPara(`/lista/${t.listaId}`);
    destino.current = t;
    abrirEmpresa(t.empresaId);
  };
  useEffect(() => {
    if (!toque) return;
    if (!participa(toque)) {
      // O app ainda está abrindo: já pede a empresa certa, para não mostrar outra antes. Com uma na tela, só espera:
      // trocar sozinho depois poderia pegar a pessoa no meio de algo.
      if (!situacao.completas) return abrirEmpresa(situacao.aberta === null ? toque.empresaId : null);
      esquecerToque();
      abrirEmpresa(null);
      irPeloToque(toque);
      // O endereço veio do aviso, e na empresa aberta esta lista não existe.
      if (rota === `/lista/${toque.listaId}`) irPara('/', true);
      return;
    }
    esquecerToque();
    if (toque.empresaId === situacao.aberta && rota === `/lista/${toque.listaId}`) return; // já está nela
    if (noMeioDeAlgo()) setAdiado(toque);
    else irPeloToque(toque);
  }, [toque, empresas, situacao.completas, situacao.aberta]);
  // Foi para outro lugar por conta própria: o toque ficou para trás.
  const rotaAntes = useRef(rota);
  useEffect(() => {
    if (rotaAntes.current === rota) return;
    rotaAntes.current = rota;
    setAdiado(null);
    esquecerToque();
  }, [rota]);

  // A lista do endereço é da empresa que estava aberta: trocar de empresa, ou sair dela, leva ao início.
  const abertaAntes = useRef(situacao.aberta);
  useEffect(() => {
    const alvo = destino.current;
    if (alvo && alvo.empresaId === situacao.aberta) {
      destino.current = null;
      irPara(`/lista/${alvo.listaId}`, true);
    } else if (abertaAntes.current && abertaAntes.current !== situacao.aberta) irPara('/', true);
    abertaAntes.current = situacao.aberta;
  }, [situacao.aberta]);

  useEffect(() => {
    const { estado: estadoAntes, atual: era } = antes.current;
    if (estado === 'procurando') return; // ainda pode voltar a ser a mesma
    antes.current = { estado, atual };
    if (era && !empresas.some((e) => e.id === era.empresa.id)) setAviso({ texto: `Você não faz mais parte de ${era.empresa.nome}.`, saiuDe: era.empresa.id });
    // Trocou a tela inteira e o botão tocado sumiu com ela. Na abertura do app não há foco a recuperar.
    const trocou = estadoAntes !== 'procurando' && era?.empresa.id !== atual?.empresa.id;
    if (trocou && document.activeElement === document.body) document.getElementById('titulo')?.focus();
  }, [estado, atual, empresas]);

  // Voltou, por outro aparelho ou por outra aba.
  useEffect(() => { setAviso((a) => (a?.saiuDe && empresas.some((e) => e.id === a.saiuDe) ? null : a)); }, [empresas]);

  // Enquanto o convite está na tela, o motivo aparece nele.
  useEffect(() => {
    if (!recusado || convites.some((c) => c.empresaId === recusado)) return;
    setRecusado(null);
    if (!empresas.some((e) => e.id === recusado)) setAviso({ texto: NAO_VALE });
  }, [recusado, convites, empresas]);

  useEffect(() => {
    if (!atual || atual.empresa.id !== entrouEm) return;
    setEntrouEm(null);
    // O nome é o da própria empresa, lido agora: o do convite foi digitado por quem convidou. E as listas dependem de
    // o servidor aplicar o convite, o que pode demorar: o texto não diz que já estão liberadas.
    setAviso({ texto: `Você entrou em ${atual.empresa.nome}. As listas aparecem depois que o acesso for liberado.` });
  }, [atual, entrouEm]);

  useEffect(() => {
    // Pede ao navegador para não apagar os dados quando faltar espaço. Se ele negar, o app funciona igual.
    navigator.storage?.persist?.().catch(() => {});
    return vigiarAntigas();
  }, [usuario.uid]);

  return (
    <>
      {!tela && <Titulo />}
      <AvisoRecusa
        recusas={recusas}
        aoDispensar={(vistas) => {
          dispensarRecusas(vistas);
          // O botão tocado some; sem isto, quem usa teclado ou leitor de tela perderia o lugar na página.
          document.getElementById('titulo')?.focus();
        }}
      />
      {tela ?? (
        <>
          <MinhaEmpresa situacao={situacao} email={usuario.email ?? ''} aoEntrar={setEntrouEm}
            aoRecusar={(empresaId, botao) => { sumindo.current = botao; setRecusado(empresaId); }}
            aoEsconder={(botao) => {
              sumindo.current = botao;
              setAviso({ texto: 'Convite escondido só neste aparelho. Para ver de novo, toque em "Mostrar convites escondidos".' });
            }}
            aoMostrar={(botao) => {
              sumindo.current = botao;
              setAviso(null);
              mostrarConvites();
            }} />
          <Bloco className={`${estilos.conteudo} ${estilos.conta}`}>
            <p><span>{nomeOuEmail(usuario.displayName, usuario.email)}</span>{!estaVazio(usuario.displayName ?? '') && usuario.email && <small>{usuario.email}</small>}</p>
            <BotaoSair pendentes={pendentes} recusas={recusas} avisos={cancelamentos.textos} conferindo={cancelamentos.conferindo} />
          </Bloco>
        </>
      )}
      <Aviso texto={adiado && 'Você tocou em um aviso. Termine aqui e depois toque em Abrir para ver a lista dele.'}
        acao={{ rotulo: 'Abrir', aoTocar: () => { if (adiado && podeSair()) irPeloToque(adiado); } }} />
      <Aviso texto={aviso?.texto ?? null} acao={{ rotulo: 'Fechar', aoTocar: () => { setAviso(null); document.getElementById('titulo')?.focus(); } }} />
    </>
  );
}

/** O app não pode abrir sem misturar os dados de duas pessoas. Só tenta de novo quando a pessoa pede. */
function Parado({ texto }: { texto: string }) {
  return (
    <>
      <p role="alert">{texto}</p>
      <Botao onClick={() => window.location.reload()}>Tentar de novo</Botao>
    </>
  );
}

function Conteudo({ sessao }: { sessao: Exclude<Sessao, { estado: 'dentro' }> }) {
  switch (sessao.estado) {
    case 'fora':
      return <Entrar />;
    case 'saindo':
      return <p role="status">Saindo…</p>;
    case 'limpando':
      return <p role="status">Apagando os dados da conta anterior…</p>;
    case 'sobras':
      return (
        <Parado texto="Ainda há dados da conta anterior neste aparelho. Feche as outras abas do SmartList e tente de novo." />
      );
    case 'falhou':
      return (
        <Parado texto="Não foi possível preparar este aparelho para a sua conta. Veja se há espaço livre na memória e tente de novo." />
      );
    case 'carregando':
      return null; // não mostra nada, para a tela de entrar não piscar
  }
}

function Casca({ pendentes, lateral, children }: { pendentes: number; lateral?: ReactNode; children: ReactNode }) {
  return (
    <>
      {lateral}
      <BarraConexao pendentes={pendentes} />
      <main className={estilos.tela}>
        {children}
      </main>
      <AvisoVersao />
    </>
  );
}

toqueDoEndereco();

function AppConfigurado() {
  // A sessão fica aqui em cima porque a contagem é por pessoa: ela precisa ser refeita quando alguém entra.
  const sessao = useSessao();
  const pendentes = usePendentes();
  const estavaDentro = useRef(false);
  useEffect(() => {
    // A próxima pessoa começa no início, não na lista que a anterior tinha aberta.
    if (estavaDentro.current && sessao.estado !== 'dentro') irPara('/', true);
    estavaDentro.current = sessao.estado === 'dentro';
    if (sessao.estado === 'fora') esquecerToque(); // o aviso era de quem saiu
  }, [sessao.estado]);
  return (
    <Casca pendentes={pendentes} lateral={sessao.estado === 'dentro' && <Lateral />}>
      {sessao.estado === 'dentro'
        ? <Dentro usuario={sessao.usuario} pendentes={pendentes} />
        : <><Titulo /><Bloco className={estilos.conteudo}><Conteudo sessao={sessao} /></Bloco></>}
    </Casca>
  );
}

export function App() {
  if (configFaltando.length === 0) return <AppConfigurado />;
  return (
    <Casca pendentes={0}>
      <Titulo />
      <Bloco className={estilos.conteudo}>
        <p role="alert">O app ainda não foi configurado. Faltam: {configFaltando.join(', ')}.</p>
      </Bloco>
    </Casca>
  );
}
