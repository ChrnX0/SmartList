// As visões prontas, que juntam itens de todas as listas: Meu Dia, Importante, Planejado e Para mim. E o que a busca acha.
import { useMemo, useState, type DragEvent, type ReactNode } from 'react';
import { campoPrazo, diaDaFaixa, faixaDe, FAIXAS, IMPORTANTE, importante, prazoDe, sugerir, type Faixa } from '../../dominio/dia';
import type { Item, Valor } from '../../dominio/tipos';
import { diaDe, lugarDe } from '../../dominio/ver';
import { irPara } from '../../ui/rota';
import { useConectado } from '../../ui/useConectado';
import { useEscrito } from '../../ui/useEscrito';
import { useHoje } from '../../ui/useHoje';
import { Baixa, Cartao } from './Cartoes';
import { arrasto, pararArrasto, useMesa, type Mesa, type Pronta } from './contexto';
import { useUsos } from './Fontes';
import { Caixinha, contarItens, Folha, Ic, Marca } from './pecas';
import { RapidoNaVisao } from './Rapido';
import type { NomeIcone } from './tracos';
import type { Mais, Uso } from './useUso';
import { chave, MESES } from './valores';

export const PRONTAS: Record<Pronta, { nome: string; rota: string; icone: NomeIcone; explica: string; vazia: string; rotulo: string }> = {
  dia: { nome: 'Meu Dia', rota: '/dia', icone: 'sol', explica: '', vazia: '', rotulo: 'Adicionar ao Meu Dia' },
  importante: { nome: 'Importante', rota: '/importante', icone: 'estrela', explica: 'Tudo o que tem estrela, de qualquer lista.', vazia: 'Toque na estrela de um item e ele aparece aqui.', rotulo: 'Adicionar item importante' },
  planejado: { nome: 'Planejado', rota: '/planejado', icone: 'data', explica: 'Tudo o que tem prazo, dia por dia.', vazia: 'Dê um prazo a um item e ele aparece aqui, no dia certo.', rotulo: 'Adicionar item para hoje' },
  mim: { nome: 'Para mim', rota: '/para-mim', icone: 'pessoa', explica: 'Tudo o que está com o seu nome.', vazia: 'Quando um item estiver com o seu nome, ele aparece aqui.', rotulo: 'Adicionar item para mim' },
};
export const prontaDaRota = (onde: string | undefined): Pronta | undefined => (Object.keys(PRONTAS) as Pronta[]).find((p) => PRONTAS[p].rota === `/${onde}`);

export interface Linha { i: Item; uso: Uso; motivo?: string }
const pessoasDe = (uso: Uso) => uso.lista.campos.filter((c) => c.tipo === 'pessoa' && !c.removido);
const ehMeu = (uso: Uso, i: Item, eu: string) => pessoasDe(uso).some((c) => i.valores[c.id] === eu);

/** O que está em aberto numa visão, sem ordem. */
function daVisao(qual: Pronta, usos: Uso[], { dia, atual }: Pick<Mesa, 'dia' | 'atual'>, hoje: string): Linha[] {
  const entra = (uso: Uso, i: Item) => qual === 'dia' ? dia.itens[i.id]?.d === hoje : qual === 'importante' ? importante(i) : uso.comBaixa && (qual === 'planejado' ? !!prazoDe(i, uso.lista) : ehMeu(uso, i, atual.eu.uid));
  return usos.flatMap((uso) => uso.abertos.filter((i) => entra(uso, i)).map((i) => ({ i, uso })));
}
/** Quantos faltam em cada uma, para o menu. O que acabou de sair não conta. */
export function useContagens(): Record<Pronta, number> {
  const usos = useUsos();
  const mesa = useMesa();
  const hoje = diaDe(useHoje());
  return useMemo(() => Object.fromEntries((Object.keys(PRONTAS) as Pronta[]).map((q) => [q, daVisao(q, usos, mesa, hoje).filter(({ i, uso }) => !uso.paradas.has(i.id)).length])) as Record<Pronta, number>, [usos, mesa.dia, mesa.atual, hoje]);
}
/** "Para mim" só existe se alguma lista tem uma coluna de pessoa. */
export const useTemPessoa = () => useMesa().listas.some((l) => l.campos.some((c) => c.tipo === 'pessoa' && !c.removido));

/** O que um item novo já traz da visão onde foi escrito. */
export function comecaDe(qual: Pronta, uso: Uso, eu: string): Record<string, string> {
  const c = qual === 'planejado' ? campoPrazo(uso.lista) : qual === 'mim' ? pessoasDe(uso)[0] : undefined;
  return c ? { [c.id]: qual === 'mim' ? eu : uso.hoje } : {};
}
export const maisDe = (qual: Pronta, uso: Uso, dia: Mesa['dia']): Mais =>
  qual === 'importante' ? { valores: { [IMPORTANTE]: true } } : qual === 'dia' ? { depois: (id, nome) => dia.por(uso.lista.id, id, nome) } : {};
/** As listas que podem receber um item escrito nesta visão. */
export const recebem = (qual: Pronta, usos: Uso[]): Uso[] =>
  usos.filter((u) => u.edita && u.oNome && (qual === 'importante' || (u.comBaixa && (qual === 'dia' || (qual === 'planejado' ? !!campoPrazo(u.lista) : pessoasDe(u).length > 0)))));

type Ordem = '' | 'prazo' | 'estrela' | 'nome' | 'lista';
const ORDENS: { id: Ordem; nome: string }[] = [{ id: '', nome: 'Mais novos em cima' }, { id: 'prazo', nome: 'Prazo' }, { id: 'estrela', nome: 'Importantes primeiro' }, { id: 'nome', nome: 'Nome' }, { id: 'lista', nome: 'Lista' }];
function ordenar(linhas: Linha[], ordem: Ordem, dia: Mesa['dia'], usos: Uso[]): Linha[] {
  const novo = (a: Linha, b: Linha) => (dia.itens[b.i.id]?.t ?? 0) - (dia.itens[a.i.id]?.t ?? 0) || lugarDe(b.i) - lugarDe(a.i) || (a.i.id < b.i.id ? -1 : 1);
  const prazo = (l: Linha) => prazoDe(l.i, l.uso.lista) ?? '9999';
  const por = (a: Linha, b: Linha) => ordem === 'prazo' ? prazo(a).localeCompare(prazo(b)) : ordem === 'estrela' ? Number(importante(b.i)) - Number(importante(a.i))
    : ordem === 'nome' ? a.uso.nome(a.i).localeCompare(b.uso.nome(b.i), 'pt-BR', { numeric: true }) : ordem === 'lista' ? usos.indexOf(a.uso) - usos.indexOf(b.uso) : 0;
  return [...linhas].sort((a, b) => por(a, b) || novo(a, b));
}

const colunasDe = (uso: Uso, sem: 'prazo' | 'pessoa' | null) => [campoPrazo(uso.lista), pessoasDe(uso)[0]].filter((c) => c !== undefined && !(sem === 'prazo' && c.tipo === 'data') && !(sem === 'pessoa' && c.tipo === 'pessoa'));
const Cartoes = ({ linhas, sem = null, semSol = false }: { linhas: Linha[]; sem?: 'prazo' | 'pessoa' | null; semSol?: boolean }) => (
  <ul className="cartoes">{linhas.map(({ i, uso }) => <Cartao key={`${uso.lista.id} ${i.id}`} i={i} uso={uso} colunas={colunasDe(uso, sem) as never} origem semSol={semSol} />)}</ul>
);

/** Uma folha de calendário de parede, com o dia de hoje. */
function Folhinha({ hoje }: { hoje: string }) {
  const [, mes, dia] = hoje.split('-').map(Number);
  return <span className="folhinha" aria-hidden="true"><i>{MESES[mes! - 1]!.slice(0, 3)}</i><b>{dia}</b></span>;
}

export function VisaoPronta({ qual }: { qual: Pronta }) {
  const mesa = useMesa();
  const { cel, dia, atual: { eu } } = mesa;
  const usos = useUsos();
  const data = useHoje();
  const hoje = diaDe(data);
  const conectado = useConectado();
  const [ordem, setOrdem] = useEscrito<Ordem>(`${eu.uid} ordem ${qual}`, qual === 'mim' ? 'prazo' : '');
  const [de, setDe] = useState<HTMLElement | null>(null);
  const [escrevendo, setEscrevendo] = useState(false);
  const p = PRONTAS[qual];
  const linhas = useMemo(() => ordenar(daVisao(qual, usos, mesa, hoje), ordem, dia, usos), [qual, usos, dia, hoje, ordem]);
  const usaveis = recebem(qual, usos);
  const carregando = usos.length === 0 || (linhas.length === 0 && usos.some((u) => u.dados.situacao === 'carregando' || u.dados.esperandoNomes));
  const falhou = usos.some((u) => u.dados.situacao === 'falhou');
  const feitos = qual === 'dia' ? usos.flatMap((uso) => uso.concluidos.filter((i) => dia.itens[i.id]?.d === hoje).map((i) => ({ i, uso }))) : [];
  const parados = linhas.filter(({ i, uso }) => uso.paradas.has(i.id)).length;
  const [prontos, total] = [feitos.length + parados, linhas.length + feitos.length];
  const semData = qual === 'planejado' && !usos.some((u) => u.comBaixa && campoPrazo(u.lista));
  const tocar = { onPointerDownCapture: () => usos.forEach((u) => u.parada.aoEncostar()), onClickCapture: (e: React.MouseEvent) => usos.forEach((u) => u.parada.aoTocar(e as never)) };

  const recado = carregando ? (conectado ? 'Carregando os itens…' : 'Os itens ainda não estão neste aparelho. Eles aparecem quando a internet voltar.') : falhou ? 'Não foi possível atualizar tudo. O app continua tentando.' : null;
  const vazio = !carregando && linhas.length === 0 && !semData && (
    <div className="convite">
      {qual === 'dia' ? (prontos > 0 ? <><Ic n="check" g={30} /><h2>Dia feito</h2><p>Você terminou tudo o que separou para hoje.</p></> : <><Ic n="sol" g={30} /><h2>O que você quer fazer hoje?</h2><p>Escreva acima ou escolha uma das sugestões. Amanhã esta tela começa vazia de novo, e nada sai das listas.</p></>)
        : <><Ic n={p.icone} g={30} /><h2>Nada por aqui</h2><p>{p.vazia}</p></>}
    </div>
  );
  const rapido = (curto?: () => void) => <RapidoNaVisao curto={curto} qual={qual} usos={usaveis} rotulo={p.rotulo} comeca={(u) => comecaDe(qual, u, eu.uid)} mais={(u) => maisDe(qual, u, dia)} />;
  const sair = () => setEscrevendo(false);
  return (
    <main className={`tela visao v-${qual}`} {...tocar}>
      <div className="cabeca">
        <header className="topo">
          {qual === 'dia' ? <Folhinha hoje={hoje} /> : <span className="marca-visao" aria-hidden="true"><Ic n={p.icone} g={24} /></span>}
          <div className="nome-visao">
            <h1 id="titulo" tabIndex={-1}>{p.nome}</h1>
            <p>{qual === 'dia' ? <>{new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(data).replace(/^./, (x) => x.toLocaleUpperCase('pt-BR'))}{total > 0 && <span className="placar"><span className="barrinha" style={{ '--p': prontos / total } as never} aria-hidden="true" />{prontos} de {total} {total === 1 ? 'feito' : 'feitos'}</span>}</> : p.explica}</p>
          </div>
          {qual !== 'planejado' && linhas.length > 1 && <button type="button" className={`b claro ${ordem ? 'ligado' : ''}`} aria-haspopup="dialog" aria-expanded={!!de} aria-label="Ordenar" onClick={(e) => setDe(de ? null : e.currentTarget)}><Ic n="grupos" g={18} /><span>Ordenar</span></button>}
          {de && <Caixinha de={de} titulo="Ordenar" aoFechar={() => setDe(null)}><div className="blocos menu">{ORDENS.map((o) => <button type="button" key={o.id} aria-pressed={o.id === ordem} onClick={() => { setOrdem(o.id); setDe(null); }}>{o.nome}{o.id === ordem && <Ic n="check" g={18} />}</button>)}</div></Caixinha>}
        </header>
      </div>
      <div className="conteudo">
        <div className={qual === 'dia' ? 'duas' : ''}>
          <div className="linhas">
            {!cel && !semData && rapido()}
            {recado && <p className="ajuda solto" role="status">{recado}</p>}
            {semData && !carregando ? <SemPrazo usos={usos} /> : qual === 'planejado' ? <PorFaixa linhas={linhas} hoje={hoje} /> : <Cartoes linhas={linhas} sem={qual === 'mim' ? 'pessoa' : null} semSol={qual === 'dia'} />}
            {vazio}
            {feitos.length > 0 && <Feitos linhas={feitos} />}
          </div>
          {qual === 'dia' && !carregando && <Sugestoes usos={usos} hoje={hoje} />}
        </div>
      </div>
      {cel && usaveis.length > 0 && !semData && <div className="pe"><button type="button" className="b cheio grande" onClick={() => setEscrevendo(true)}><Ic n="mais" />{p.rotulo}</button></div>}
      {escrevendo && <Folha titulo={p.rotulo} aoFechar={sair}>{rapido(sair)}</Folha>}
    </main>
  );
}

function Feitos({ linhas, origem = false }: { linhas: Linha[]; origem?: boolean }) {
  const { abrirJan } = useMesa();
  const [aberto, setAberto] = useState(true);
  return (
    <section className="feitos-dia">
      <button type="button" className="grupo" aria-expanded={aberto} onClick={() => setAberto(!aberto)}><Ic n="seta" g={18} /><b>Feitos</b><span className="conta">{contarItens(linhas.length)}</span></button>
      {aberto && <ul className="feitos">{linhas.map(({ i, uso }) => <li key={i.id}><Baixa i={i} uso={uso} feito /><button type="button" className="nome" onClick={() => abrirJan({ qual: 'item', lista: uso.lista.id, id: i.id })}>{uso.nome(i)}{origem && <small>{uso.lista.nome}</small>}</button></li>)}</ul>}
    </section>
  );
}

/** Por dia. Soltar um item numa faixa muda o prazo dele. */
function PorFaixa({ linhas, hoje }: { linhas: Linha[]; hoje: string }) {
  const [sobre, setSobre] = useState<Faixa | null>(null);
  const [fechadas, setFechadas] = useEscrito<Faixa[]>('faixas fechadas', []);
  const pegando = (f: Faixa) => { const a = arrasto.agora; return a?.tipo === 'item' && a.uso.edita && diaDaFaixa(f, hoje) && campoPrazo(a.uso.lista) ? a : null; };
  function soltar(f: Faixa) {
    const a = pegando(f);
    setSobre(null);
    if (!a) return;
    pararArrasto();
    const c = campoPrazo(a.uso.lista)!;
    const agora = prazoDe(a.item, a.uso.lista);
    if (!agora || faixaDe(agora, hoje) !== f) a.uso.mudarItem(a.item, { valores: { [c.id]: diaDaFaixa(f, hoje) as Valor } }, `${a.uso.nome(a.item)}: ${c.nome} mudou`);
  }
  return FAIXAS.map(({ id, nome }) => {
    const dela = linhas.filter(({ i, uso }) => faixaDe(prazoDe(i, uso.lista)!, hoje) === id).sort((a, b) => prazoDe(a.i, a.uso.lista)!.localeCompare(prazoDe(b.i, b.uso.lista)!));
    if (dela.length === 0 && (id === 'atrasado' || linhas.length === 0)) return null;
    const aberta = !fechadas.includes(id);
    return (
      <section key={id} className={`faixa-dia fx-${id} ${sobre === id ? 'recebe' : ''}`} aria-label={nome}
        onDragOver={(e: DragEvent) => { if (pegando(id)) { e.preventDefault(); if (sobre !== id) setSobre(id); } }} onDragLeave={(e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setSobre(null); }} onDrop={() => soltar(id)}>
        <button type="button" className="grupo" aria-expanded={aberta} onClick={() => setFechadas((x) => (aberta ? [...x, id] : x.filter((y) => y !== id)))}><Ic n="seta" g={18} /><b>{nome}</b><span className="conta">{dela.length > 0 ? contarItens(dela.length) : 'livre'}</span></button>
        {aberta && dela.length > 0 && <Cartoes linhas={dela} sem={id === 'hoje' || id === 'amanha' ? 'prazo' : null} />}
      </section>
    );
  });
}
function SemPrazo({ usos }: { usos: Uso[] }) {
  const pode = usos.filter((u) => u.configura && u.comBaixa).slice(0, 6);
  return (
    <div className="convite">
      <Ic n="data" g={30} /><h2>Nenhuma lista tem prazo ainda</h2>
      <p>{pode.length > 0 ? 'O Planejado mostra os itens pelo dia. Escolha em qual lista criar a coluna Prazo:' : 'O Planejado mostra os itens pelo dia. Quem organiza a empresa pode criar a coluna Prazo numa lista.'}</p>
      <div className="lado">{pode.map((u) => <button type="button" key={u.lista.id} className="b" onClick={() => u.novoCampo({ nome: 'Prazo', tipo: 'data' }, `Coluna Prazo criada em ${u.lista.nome}`)}><Marca lista={u.lista} g={22} />{u.lista.nome}</button>)}</div>
    </div>
  );
}

const POUCAS = 5;
function Sugestoes({ usos, hoje }: { usos: Uso[]; hoje: string }) {
  const { dia, abrirJan, avisar, atual: { eu } } = useMesa();
  const [todas, setTodas] = useState(false);
  const linhas = useMemo(() => usos.flatMap((uso) => uso.abertos.flatMap((i) => {
    const no = dia.itens[i.id];
    if (no?.d === hoje || uso.paradas.has(i.id)) return [];
    const s = sugerir(i, uso.lista, { hoje, eu: eu.uid, ficouDe: no?.d });
    return s ? [{ i, uso, ...s }] : [];
  })).sort((a, b) => a.peso - b.peso || (prazoDe(a.i, a.uso.lista) ?? '9').localeCompare(prazoDe(b.i, b.uso.lista) ?? '9')), [usos, dia, hoje, eu.uid]);
  if (linhas.length === 0) return null;
  const mostra = todas ? linhas : linhas.slice(0, POUCAS);
  const por = (l: Linha) => dia.por(l.uso.lista.id, l.i.id, l.uso.nome(l.i));
  function porTodas() {
    mostra.forEach(por);
    avisar(`${contarItens(mostra.length)} no Meu Dia`, { rotulo: 'Desfazer', fazer: () => mostra.forEach((l) => dia.tirar(l.i.id, l.uso.nome(l.i))) });
  }
  return (
    <aside className="sugestoes-dia" aria-label="Sugestões">
      <header><h2><Ic n="lampada" g={19} />Sugestões</h2>{mostra.length > 1 && <button type="button" className="limpa" onClick={porTodas}>Pôr {mostra.length === 2 ? 'as duas' : `as ${mostra.length}`}</button>}</header>
      <ul>
        {mostra.map((l) => (
          <li key={`${l.uso.lista.id} ${l.i.id}`} className={l.peso < 2 ? 'urge' : ''}>
            <Marca lista={l.uso.lista} g={28} />
            <button type="button" className="nome" onClick={() => abrirJan({ qual: 'item', lista: l.uso.lista.id, id: l.i.id })}>{l.uso.nome(l.i)}<small>{l.motivo}<span className="so-leitor">, em {l.uso.lista.nome}</span></small></button>
            <button type="button" className="icone peq por" aria-label={`Pôr ${l.uso.nome(l.i)} no Meu Dia`} title="Pôr no Meu Dia" onClick={() => por(l)}><Ic n="mais" g={20} /></button>
          </li>
        ))}
      </ul>
      {linhas.length > POUCAS && <button type="button" className="link" onClick={() => setTodas(!todas)}>{todas ? 'Mostrar menos' : `Ver mais ${linhas.length - POUCAS}`}</button>}
    </aside>
  );
}

/** O que a busca do menu acha: listas pelo nome, e itens em aberto por qualquer coisa escrita neles. */
export function Achados() {
  const { busca, setBusca, listas, cel } = useMesa();
  const usos = useUsos();
  const q = chave(busca);
  const nomes = listas.filter((l) => chave(l.nome).includes(q));
  const grupos = usos.map((uso) => ({ uso, itens: uso.abertos.filter((i) => uso.casaCom(i, q)) })).filter((g) => g.itens.length > 0);
  const n = grupos.reduce((s, g) => s + g.itens.length, 0);
  const feitos = usos.flatMap((uso) => uso.concluidos.filter((i) => uso.casaCom(i, q)).map((i) => ({ i, uso })));
  const vazio: ReactNode = nomes.length + n + feitos.length === 0 && <div className="convite"><Ic n="busca" g={28} /><h2>Nada com “{busca.trim()}”</h2><p>A busca olha o nome das listas, os itens em aberto e os feitos mais recentes de todas elas.</p><button type="button" className="b" onClick={() => setBusca('')}>Limpar a busca</button></div>;
  const miolo = (
    <div className="linhas">
      {nomes.length > 0 && <section><h2 className="grupo"><b>Listas</b></h2><div className="achadas">{nomes.map((l) => <button type="button" key={l.id} className="b" onClick={() => { setBusca(''); irPara(`/lista/${l.id}`); }}><Marca lista={l} g={24} />{l.nome}</button>)}</div></section>}
      {grupos.map(({ uso, itens }) => <section key={uso.lista.id}><h2 className="grupo"><Marca lista={uso.lista} g={22} /><b>{uso.lista.nome}</b><span className="conta">{contarItens(itens.length)}</span></h2><ul className="cartoes">{itens.slice(0, 20).map((i) => <Cartao key={i.id} i={i} uso={uso} colunas={uso.colunas} />)}</ul>{itens.length > 20 && <button type="button" className="link" onClick={() => { setBusca(''); irPara(`/lista/${uso.lista.id}`); }}>Mais {itens.length - 20}. Abrir a lista</button>}</section>)}
      {feitos.length > 0 && <Feitos key={q} linhas={feitos.slice(0, 30)} origem />}
      {vazio}
    </div>
  );
  if (cel) return <div className="visao v-busca" role="region" aria-label="Resultado da busca">{miolo}</div>;
  return (
    <main className="tela visao v-busca">
      <div className="cabeca"><header className="topo"><span className="marca-visao" aria-hidden="true"><Ic n="busca" g={24} /></span><div className="nome-visao"><h1 id="titulo" tabIndex={-1}>Busca</h1><p role="status">{contarItens(n)} em aberto{feitos.length > 0 && ` e ${feitos.length} ${feitos.length === 1 ? 'feito' : 'feitos'}`} com “{busca.trim()}”</p></div><button type="button" className="b claro" onClick={() => setBusca('')}>Limpar</button></header></div>
      <div className="conteudo">{miolo}</div>
    </main>
  );
}
