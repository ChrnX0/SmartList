// Uma lista aberta: em tabela, quadro, galeria ou calendário, com os filtros e as visões dela.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Lista, Modo } from '../../dominio/tipos';
import { mesmoVer, quantosFiltros } from '../../dominio/ver';
import { apagarVisao, mudarVisao } from '../../dados/visoes';
import { podeApagarVisao, podeMudarVisao } from '../../dominio/permissao';
import { irPara } from '../../ui/rota';
import { Foto } from '../../ui/Foto';
import { useConectado } from '../../ui/useConectado';
import { mostrarQuando } from '../lista/textos';
import { Calendario } from './Calendario';
import { Baixa, Linhas, Raias } from './Cartoes';
import { CtxUso, useMesa, useUso } from './contexto';
import { nomeDaMarca } from './filtros';
import { JanelasDaLista } from './Janelas';
import { Caixinha, EscolherNoCampo, Folha, Ic, Marca, useAbrePop } from './pecas';
import { Popups } from './Popups';
import { porQueFaltam, recadoDosItens } from './recados';
import { Tabela } from './Tabela';
import { Rapido } from './Rapido';
import { useUsoDaLista } from './useUso';
import { lerValor } from './valores';
import { arquivarLista } from '../../dados/listas';
import type { NomeIcone } from './tracos';

const MODOS: { modo: Modo; nome: string; icone: NomeIcone }[] = [
  { modo: 'lista', nome: 'Lista', icone: 'lista' }, { modo: 'tabela', nome: 'Tabela', icone: 'tabela' }, { modo: 'quadro', nome: 'Quadro', icone: 'quadro' }, { modo: 'galeria', nome: 'Galeria', icone: 'galeria' }, { modo: 'calendario', nome: 'Calendário', icone: 'calendario' },
];

export function Tela({ lista }: { lista: Lista }) {
  const raiz = useRef<HTMLElement>(null);
  const uso = useUsoDaLista(lista, raiz, true);
  const mesa = useMesa();
  const { cel, faixa, abrirJan, jan, pop, listas } = mesa;
  const conectado = useConectado();
  const abre = useAbrePop();
  const [buscando, setBuscando] = useState(false);
  const [escrevendo, setEscrevendo] = useState(false);
  const { ver, setVer } = uso;
  const larga = faixa === 'notebook' || faixa === 'monitor';
  // No celular as colunas não cabem lado a lado: a tabela é a própria lista.
  const modo = (cel && ver.modo === 'tabela' ? 'lista' : ver.modo) ?? 'lista';
  const nf = quantosFiltros(ver);
  const recado = recadoDosItens(uso, conectado);
  const faltas = porQueFaltam(uso);
  const aba = useRef<HTMLButtonElement>(null);
  useEffect(() => { aba.current?.scrollIntoView?.({ inline: 'center', block: 'nearest' }); }, []);
  const gente = [...new Set([...Object.keys(lista.papeis), ...Object.keys(lista.papeisEspaco)])].filter((u) => mesa.atual.membros.has(u));
  const agrupa = uso.vista.agrupamento.length > 0 || !!ver.ordem;
  const seletor = (
    <div className="modos" role="group" aria-label="Ver esta lista como">
      {MODOS.filter((m) => !cel || m.modo !== 'tabela').map((m) => <button type="button" key={m.modo} aria-pressed={modo === m.modo} aria-label={m.nome} title={m.nome} onClick={() => { if (modo !== m.modo) setVer({ ...ver, modo: m.modo }); }}><Ic n={m.icone} g={18} /><span>{m.nome}</span></button>)}
    </div>
  );
  const fim = <Fim />;
  const corpo = modo === 'quadro' ? <><Raias />{fim}</> : modo === 'calendario' ? <><Calendario />{fim}</> : modo === 'galeria' ? <><Linhas galeria />{fim}</> : modo === 'tabela' ? <Tabela>{fim}</Tabela> : <>{!cel && uso.edita && !uso.busca && <Rapido onde="rapido" />}<Linhas />{fim}</>;
  return (
    <CtxUso.Provider value={uso}>
      <main ref={raiz} className={`tela m-${modo} ${modo === 'tabela' ? 'em-tabela' : ''}`} onPointerDownCapture={uso.parada.aoEncostar} onClickCapture={uso.parada.aoTocar}>
        <div className="cabeca">
          {cel ? (
            <nav className="alto" aria-label="Trocar de lista">
              <button type="button" className="icone" aria-label="Todas as listas" onClick={() => irPara('/')}><Ic n="voltar" /></button>
              <div className="trilho">
                {[...(listas.some((l) => l.id === lista.id) ? [] : [lista]), ...listas].map((l) => (l.id === lista.id
                  ? <h1 key={l.id} id="titulo" tabIndex={-1}><button type="button" ref={aba} className="titulo" aria-haspopup="dialog" aria-expanded={pop?.qual === 'lista'} onClick={abre({ qual: 'lista', lista: lista.id } as never)}><Marca lista={l} g={28} /><span>{l.nome}</span><Ic n="seta" g={18} /></button></h1>
                  : <button type="button" key={l.id} onClick={() => irPara(`/lista/${l.id}`, true)}>{l.nome}</button>))}
              </div>
              <button type="button" className="icone" aria-label="Mais opções: planilha, formulário, compartilhar" aria-haspopup="dialog" onClick={abre({ qual: 'lista', lista: lista.id, so: 'acoes' } as never)}><Ic n="pontos" /></button>
            </nav>
          ) : (
            <header className="topo">
              <h1 id="titulo" tabIndex={-1}><button type="button" className="titulo" aria-haspopup="dialog" aria-expanded={pop?.qual === 'lista'} title="Opções desta lista: nome, cor, ícone, pasta e mais" onClick={abre({ qual: 'lista', lista: lista.id } as never)}><Marca lista={lista} g={36} /><span>{lista.nome}</span><Ic n="seta" /></button></h1>
              {larga && !lista.arquivada && uso.edita && <><button type="button" className="b claro com-lugar" title="Trazer itens de uma planilha ou baixar os da lista" onClick={() => abrirJan({ qual: 'planilha', lista: lista.id })}><Ic n="tabela" g={18} />Planilha</button>
                <button type="button" className="b claro com-lugar" title="A lista como um formulário, para o balcão ou para mandar o link" onClick={() => irPara(`/lista/${lista.id}/formulario`)}><Ic n="lapis" g={18} />Formulário</button></>}
              {!lista.arquivada && uso.edita && <button type="button" className={`icone ${larga ? 'sem-lugar' : ''}`} aria-label="Mais opções: planilha, formulário" title="Planilha e formulário" aria-haspopup="dialog" onClick={abre({ qual: 'lista', lista: lista.id, so: 'acoes' } as never)}><Ic n="pontos" /></button>}
              {uso.configura && <button type="button" className="b compartilhar" onClick={() => abrirJan({ qual: 'gente', lista: lista.id })}><span className="fotos">{gente.slice(0, 3).map((u) => <Foto key={u} membro={uso.quem(u)} />)}</span>Compartilhar</button>}
              {uso.edita && modo !== 'lista' && <button type="button" className="b cheio" onClick={() => abrirJan({ qual: 'item', lista: lista.id, id: null })}><Ic n="mais" />Novo item</button>}
            </header>
          )}
          {lista.arquivada && <p className="faixa">Lista arquivada: só para leitura. {(mesa.atual.eu.organizador || lista.criadoPor === mesa.atual.eu.uid) && <button type="button" className="limpa" onClick={() => arquivarLista(lista, false)}>Trazer de volta</button>}</p>}
          <div className="barra" role="toolbar" aria-label="Como ver esta lista">
            {seletor}
            <span className="ferramentas">
              <button type="button" className={`b claro ${nf ? 'ligado' : ''}`} aria-expanded={pop?.qual === 'filtrar'} onClick={abre({ qual: 'filtrar', lista: lista.id } as never)}><Ic n="funil" g={18} /><span>Filtrar{nf > 0 && ` (${nf})`}</span></button>
              <button type="button" className={`b claro ${agrupa ? 'ligado' : ''}`} aria-expanded={pop?.qual === 'organizar'} onClick={abre({ qual: 'organizar', lista: lista.id } as never)}><Ic n="grupos" g={18} /><span>Organizar</span></button>
              <button type="button" className="b claro" onClick={() => abrirJan({ qual: 'colunas', lista: lista.id })}><Ic n="colunas" g={18} /><span>Colunas</span></button>
              {cel && !buscando && !uso.busca ? <button type="button" className="b claro so-icone" aria-label="Buscar item" onClick={() => setBuscando(true)}><Ic n="busca" g={19} /></button> : (
                <label className="busca"><Ic n="busca" g={18} /><input type="search" autoFocus={buscando} aria-label="Buscar item" placeholder="Buscar item" value={uso.busca} onChange={(e) => uso.setBusca(e.target.value)} onBlur={() => setBuscando(false)} onKeyDown={(e) => { if (e.key === 'Escape') uso.setBusca(''); }} /></label>
              )}
            </span>
          </div>
          <FaixaDeVisoes />
          {(recado || faltas.length > 0) && <div className="recados" role="status">{recado && <p>{recado}</p>}{faltas.map((f) => <p key={f}>{f}</p>)}</div>}
        </div>
        <div className="conteudo">
          {!recado || uso.itens.length > 0 ? corpo : null}
        </div>
        {uso.selecao ? <BarraDaSelecao /> : cel && uso.edita && <div className="pe"><button type="button" className="b cheio grande" onClick={() => (uso.oNome?.tipo === 'texto' ? setEscrevendo(true) : abrirJan({ qual: 'item', lista: lista.id, id: null }))}><Ic n="mais" />Novo item</button></div>}
      </main>
      {escrevendo && cel && <Folha titulo={`Novo item em ${lista.nome}`} aoFechar={() => setEscrevendo(false)}><Rapido onde="rapido" curto={() => setEscrevendo(false)} /></Folha>}
      {jan && 'lista' in jan && jan.lista === lista.id && <JanelasDaLista jan={jan} />}
      {pop && 'lista' in pop && pop.lista === lista.id && <Popups pop={pop} />}
    </CtxUso.Provider>
  );
}

/** As visões guardadas, os filtros ligados e como guardar o que está na tela. Vazia, não ocupa lugar. */
function FaixaDeVisoes() {
  const uso = useUso();
  const { atual: { eu } } = useMesa();
  const abre = useAbrePop();
  const { ver, setVer, visao, mexida, lista } = uso;
  const filtros = Object.entries(ver.so).flatMap(([id, marcas]) => { const c = lista.campos.find((x) => x.id === id); return c ? marcas.map((m) => ({ c, m })) : []; });
  if (uso.visoes.length === 0 && filtros.length === 0 && !mexida) return null;
  // Só trocou entre tabela, quadro, galeria e calendário: os próprios botões voltam. Quem organiza pode deixar assim para todos.
  const base = uso.verBase;
  const soModo = mexida && !visao && mesmoVer({ ...ver, modo: base.modo, raia: base.raia, dia: base.dia }, base);
  if (soModo && uso.visoes.length === 0 && !uso.configura) return null;
  const nomeDoModo = MODOS.find((m) => m.modo === (ver.modo ?? 'lista'))!.nome.toLowerCase();
  function sempreAssim() {
    const { modo = null, raia = null, dia = null } = lista.jeito ?? {};
    uso.mudarCara({ modo: ver.modo ?? null, raia: ver.raia ?? null, dia: ver.dia ?? null });
    uso.abrirVisao(null);
    uso.avisar(`${lista.nome} agora abre em ${nomeDoModo} para todos`, { rotulo: 'Desfazer', fazer: () => uso.mudarCara({ modo, raia, dia }) });
  }
  const muda = !!visao && !lista.arquivada && podeMudarVisao(visao, eu, uso.edita);
  return (
    <div className="visoes">
      {uso.visoes.length > 0 && (
        <div className="abas" role="group" aria-label="Jeitos de ver guardados">
          <button type="button" aria-pressed={!visao} onClick={() => uso.abrirVisao(null)}>Todos os itens</button>
          {uso.visoes.map((v) => <button type="button" key={v.id} aria-pressed={v.id === visao?.id} title={v.equipe ? 'Para todos que veem a lista' : 'Só para você'} onClick={() => uso.abrirVisao(v)}>{!v.equipe && <Ic n="cadeado" g={14} />}{v.nome}</button>)}
        </div>
      )}
      {filtros.map(({ c, m }) => {
        const nome = nomeDaMarca(uso, c, m);
        return <button type="button" key={c.id + m} className="tirar" aria-label={`Tirar o filtro ${c.nome}: ${nome}`} onClick={() => setVer({ ...ver, so: { ...ver.so, [c.id]: ver.so[c.id]!.filter((x) => x !== m) } })}>{c.nome}: <b>{nome}</b><Ic n="fechar" g={15} /></button>;
      })}
      {mexida && (!soModo || uso.configura) && (
        <span className="guardar">
          {soModo && <button type="button" className="link" onClick={sempreAssim}><Ic n="check" g={16} />Sempre abrir em {nomeDoModo}</button>}
          {muda && <button type="button" className="link" onClick={() => { mudarVisao(uso.base, visao, { ver }); uso.guardada(visao.id, false); uso.avisar(`${visao.nome} atualizada${visao.equipe ? ' para todos' : ''}`); }}>Salvar em {visao.nome}</button>}
          <button type="button" className="link" aria-haspopup="dialog" onClick={abre({ qual: 'visao', lista: lista.id } as never)}><Ic n="guardar" g={16} />Guardar como aba</button>
          {!soModo && <button type="button" className="link cinza" onClick={() => uso.abrirVisao(visao)}>Voltar ao normal</button>}
        </span>
      )}
      {visao && !mexida && podeApagarVisao(visao, eu) && <button type="button" className="link cinza" onClick={() => { apagarVisao(uso.base, visao); uso.abrirVisao(null); uso.avisar(`${visao.nome} apagada. Os itens continuam na lista.`); }}>Apagar “{visao.nome}”</button>}
    </div>
  );
}

/** Depois dos itens: nada encontrado, o começo de uma lista nova, os feitos e os excluídos. */
function Fim(): ReactNode {
  const uso = useUso();
  const { abrirJan } = useMesa();
  const { ver, lista } = uso;
  const nf = quantosFiltros(ver);
  const filtrada = !!uso.busca || nf > 0;
  const conectado = useConectado();
  const naTabela = !ver.modo || ver.modo === 'lista' || ver.modo === 'tabela';
  return (
    <div className="fim">
      {filtrada && uso.vistos.length === 0 && <p className="solto">Nenhum item em aberto {uso.busca ? `com “${uso.busca}”` : 'com este filtro'}. <button type="button" className="limpa" onClick={() => { uso.setBusca(''); uso.setVer({ ...ver, so: {} }); }}>Mostrar tudo</button></p>}
      {!filtrada && uso.itens.length === 0 && naTabela && <p className="ajuda solto">{uso.edita ? 'A lista está vazia. Escreva o primeiro item, ou cole várias linhas de uma planilha.' : 'A lista está vazia.'} {uso.edita && <button type="button" className="limpa" onClick={() => abrirJan({ qual: 'planilha', lista: lista.id })}>Trazer de uma planilha</button>}</p>}
      {!filtrada && uso.tudoFeito && <p className="tudo-feito"><Ic n="check" g={18} />Tudo feito{uso.concluidaEm && `, ${mostrarQuando(uso.concluidaEm)}`}.</p>}
      <Sugestoes />
      {uso.feitos.length > 0 && (
        <section className="feitos-sec">
          <button type="button" className="grupo" aria-expanded={uso.verFeitos} onClick={() => uso.setVerFeitos(!uso.verFeitos)}><Ic n="seta" g={18} /><b>Feitos</b><span className="conta">{uso.feitos.length}{uso.haMais && ' ou mais'}</span></button>
          {uso.verFeitos && (
            <ul className="feitos">
              {uso.feitos.map((i) => (
                <li key={i.id} data-outro={i.id}><Baixa i={i} uso={uso} feito /><button type="button" className="nome" onClick={() => abrirJan({ qual: 'item', lista: lista.id, id: i.id })}>{uso.nome(i)}<small>{uso.quem(i.ultimo.uid).nome.split(' ')[0]}, {mostrarQuando(i.ultimo.em.toDate())}</small></button>
                  {uso.edita && <button type="button" className="link" onClick={() => uso.voltar(i)}>Voltar para a lista</button>}</li>
              ))}
              {uso.haMais && <li><button type="button" className="link" onClick={uso.dados.buscarMais}>Ver mais antigos</button></li>}
            </ul>
          )}
        </section>
      )}
      {uso.edita && uso.itens.length + uso.dados.excluidos.length > 0 && (
        <section className="feitos-sec">
          <button type="button" className="grupo fraco" aria-expanded={uso.verExcluidos} onClick={() => uso.setVerExcluidos(!uso.verExcluidos)}><Ic n="seta" g={18} /><b>Excluídos</b></button>
          {uso.verExcluidos && (uso.dados.excluidos.length > 0
            ? <ul className="feitos">{uso.dados.excluidos.map((i) => <li key={i.id} data-outro={i.id}><span className="nome">{uso.nome(i)}<small>{uso.quem(i.ultimo.uid).nome.split(' ')[0]}, {mostrarQuando(i.ultimo.em.toDate())}</small></span><button type="button" className="link" onClick={() => uso.recuperar(i)}>Recuperar</button></li>)}</ul>
            : <p className="ajuda solto" role="status">{uso.dados.situacaoExcluidos === 'pronta' ? 'Nenhum item excluído.' : conectado ? 'Carregando…' : 'Sem internet, pode faltar algum que ainda não está neste aparelho.'}</p>)}
        </section>
      )}
    </div>
  );
}

const COMUNS: { nome: string; tipo: 'quantidade' | 'escolha' | 'pessoa' | 'data' }[] = [
  { nome: 'Quantidade', tipo: 'quantidade' }, { nome: 'Tipo', tipo: 'escolha' }, { nome: 'Subtipo', tipo: 'escolha' }, { nome: 'Fornecedor', tipo: 'escolha' }, { nome: 'Responsável', tipo: 'pessoa' }, { nome: 'Prazo', tipo: 'data' },
];
/** Lista nova: as colunas mais comuns a um toque. Os botões não mudam de lugar enquanto a pessoa toca. */
function Sugestoes() {
  const uso = useUso();
  const { abrirJan } = useMesa();
  const [some, setSome] = useState(false);
  const [comecou] = useState(uso.todas.length === 1);
  if (!comecou || some || !uso.configura) return null;
  return (
    <aside className="sugestoes">
      <h2>O que mais esta lista precisa guardar?</h2><p>Cada toque cria uma coluna. Dá para mudar ou apagar depois.</p>
      <div>
        {COMUNS.map(({ nome, tipo }) => {
          const tem = uso.todas.some((c) => c.nome === nome);
          return <button type="button" key={nome} className="b claro" aria-pressed={tem} disabled={tem || (tipo === 'quantidade' && uso.lista.temQuantidade)}
            onClick={() => { const id = uso.novoCampo({ nome, tipo, ...(tipo === 'escolha' && { opcoes: [] }) }); if (id && tipo === 'escolha') abrirJan({ qual: 'coluna', lista: uso.lista.id, id }); }}><Ic n={tem ? 'check' : tipo} g={18} />{nome}</button>;
        })}
        <button type="button" className="b claro" onClick={() => abrirJan({ qual: 'coluna', lista: uso.lista.id, id: null })}><Ic n="mais" g={18} />Outra coluna</button>
        <button type="button" className="link cinza" onClick={() => setSome(true)}>Está bom assim</button>
      </div>
    </aside>
  );
}

/** Com vários marcados: o que fazer com todos de uma vez. */
function BarraDaSelecao() {
  const uso = useUso();
  const { selecionados, emTodos } = uso;
  const [mudando, setMudando] = useState<{ el: HTMLElement; id: string } | null>(null);
  const campos = uso.colunas.filter((c) => ['escolha', 'pessoa', 'data', 'marcacao', 'referencia'].includes(c.tipo));
  const c = campos.find((x) => x.id === mudando?.id);
  const n = selecionados.length;
  return (
    <div className="selecao" role="toolbar" aria-label="Com os selecionados">
      <b role="status">{n === 0 ? 'Toque nos itens' : n === 1 ? '1 selecionado' : `${n} selecionados`}</b>
      <button type="button" className="b mini claro" onClick={() => uso.vistos.forEach((i) => { if (!uso.selecao!.has(i.id)) uso.selecionar(i.id); })}>Todos</button>
      <button type="button" className="b mini claro" disabled={n === 0 || !uso.comBaixa} onClick={emTodos.baixar}><Ic n="check" g={16} />Dar baixa</button>
      {campos.map((x) => <button type="button" key={x.id} className="b mini claro" disabled={n === 0} onClick={(e) => setMudando({ el: e.currentTarget, id: x.id })}><Ic n={x.tipo} g={16} />{x.nome}</button>)}
      <button type="button" className="b mini claro" disabled={n === 0} onClick={emTodos.excluir}><Ic n="lixo" g={16} />Excluir</button>
      <button type="button" className="b mini" onClick={() => uso.setSelecao(null)}>Pronto</button>
      {mudando && c && (
        <Caixinha de={mudando.el} titulo={`${c.nome} para ${n === 1 ? '1 item' : `${n} itens`}`} aoFechar={() => setMudando(null)}>
          {c.tipo === 'data' ? <div className="campo"><label htmlFor="sd">{c.nome}</label><input id="sd" type="date" onChange={(e) => { if (e.target.value) { emTodos.mudar(c, e.target.value); setMudando(null); } }} /></div>
            : <EscolherNoCampo c={c} valor="" preenchido={{}} aoEscolher={(t) => { emTodos.mudar(c, lerValor(c, t)); setMudando(null); }} />}
        </Caixinha>
      )}
    </div>
  );
}
