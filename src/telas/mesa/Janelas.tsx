// As janelas de uma lista: o item, as colunas, uma coluna, compartilhar, duplicar e levar para outra lista.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { comPrazo } from '../../dados/controle';
import { convidar, membroComEmail, useSituacao } from '../../dados/empresa';
import { lerEmail } from '../../dominio/convite';
import { buscarItens, itensDoAparelho } from '../../dados/itens';
import { definirPapel, duplicarLista, repetidosNoBanco, useEspacos, useListas } from '../../dados/listas';
import { useHistorico } from '../../dados/useItens';
import { ativos, cabeOutroCampo, configurarCampo, incluirCampo, levarCampo, LISTA_CHEIA, mudarCampos, puxarProdutos, referenciasDe, referenciaSuspensa, removerCampo, servemDeOrigem, trazerDeVolta, type MudancaCampo } from '../../dominio/estrutura';
import { horaExibida, podeDesfazer, situacao, tituloItem } from '../../dominio/item';
import { erroNoNome, estaVazio, NOME_MAXIMO } from '../../dominio/nome';
import { corDaOpcao, coresFirmes } from '../../dominio/opcoes';
import { nomeDoPapel, PAPEIS } from '../../dominio/permissao';
import { lerNumero, lerQuantidade, mostrarQuantidade } from '../../dominio/quantidade';
import type { Campo, Espaco, Item, Lista, Papel, TipoCampo } from '../../dominio/tipos';
import { resumo } from '../../dominio/ver';
import { compartilhar } from '../../ui/compartilhar';
import { irPara } from '../../ui/rota';
import { Foto } from '../../ui/Foto';
import { useConectado } from '../../ui/useConectado';
import { contarHistorico, emTexto, mostrarHora } from '../lista/textos';
import { nomeDe, porNome } from '../pessoas/Papeis';
import { useMesa, useUso, type Jan, type Leva, type Pronta, type RascunhoDeColuna } from './contexto';
import { Contador, Cores, EscolherNoCampo, Folha, Ic, uns, Valor } from './pecas';
import { Planilha } from './Planilha';
import { BaixaEmParte, esconder, Pinta, PINTAM } from './Popups';
import { chave, COMO_ESCREVI, DATA, ehDinheiro, EU, HOJE, lerValor, nomeDoTipo, novoId, palpite, PEDIDA, TIPOS, UNIDADE, UNIDADES } from './valores';
import { esquecerEscritos, useEscrito } from '../../ui/useEscrito';
import { campoPrazo } from '../../dominio/dia';
import { Baixa } from './Cartoes';
import { Atalhos, BotaoDoDia, Estrela, Etapas, Nota, useDestinos, useMudarDeLista } from './Detalhe';
import { useUsos } from './Fontes';
import { comecaDe, maisDe, recebem } from './Prontas';
import { useDestino } from './Rapido';

export function JanelasDaLista({ jan }: { jan: Extract<Jan, { lista: string }> }) {
  if (jan.qual === 'item') return <JanItem key={jan.id ?? 'novo'} jan={jan} />;
  if (jan.qual === 'colunas') return <JanColunas />;
  if (jan.qual === 'coluna') return <JanColuna key={jan.id ?? 'nova'} jan={jan} />;
  if (jan.qual === 'gente') return <JanGente />;
  if (jan.qual === 'duplicar') return <JanDuplicar />;
  if (jan.qual === 'planilha') return <Planilha />;
  return <JanLevar leva={jan.leva} />;
}

// ---------- Um item ----------

function JanItem({ jan }: { jan: Extract<Jan, { qual: 'item' }> }) {
  const uso = useUso();
  const { abrirJan } = useMesa();
  const ultimo = useRef<Item | null>(null);
  const achado = jan.id ? uso.porId.get(jan.id) : undefined;
  if (achado) ultimo.current = achado;
  const fechar = () => abrirJan(null);
  if (!jan.id) return <NovoItem comeca={jan.comeca ?? {}} vem={jan.vem} aoFechar={fechar} />;
  const i = achado ?? ultimo.current;
  if (!i || i.excluidoEm) return <Folha titulo="Item" prender aoFechar={fechar}><p role="status">{uso.dados.situacao === 'carregando' ? 'Carregando o item…' : 'Este item não está mais na lista. Alguém pode ter excluído.'}</p></Folha>;
  return <ItemAberto i={i} aoFechar={fechar} />;
}

/** Tudo o que se muda aqui é gravado na hora, como na tabela: não há o que esquecer de salvar. */
function ItemAberto({ i, aoFechar }: { i: Item; aoFechar: () => void }) {
  const uso = useUso();
  const { abrirJan } = useMesa();
  const { lista, edita, oNome } = uso;
  const prazo = campoPrazo(lista);
  const comBaixa = uso.baixa && uso.comBaixa;
  const feito = situacao(i).concluido;
  const preenchido = Object.fromEntries(Object.entries(i.valores).map(([k, v]) => [k, emTexto(v)]));
  const gravar = (c: Campo, t: string): string | null => {
    try {
      const valor = lerValor(c, t);
      if (valor === null && (c === oNome || c.obrigatorio)) return `${c.nome} não pode ficar vazio.`;
      uso.mudarItem(i, { valores: { [c.id]: valor } });
      return null;
    } catch (erro) { return (erro as Error).message; }
  };
  const destinos = useDestinos();
  const mudarDeLista = useMudarDeLista(i, aoFechar);
  // O nome se muda no próprio título, e não de novo num campo embaixo.
  const noTitulo = edita && oNome?.tipo === 'texto' ? oNome : undefined;
  return (
    <Folha titulo={uso.nome(i)} prender mudo={!!noTitulo} aoFechar={aoFechar} antes={<><Baixa i={i} uso={uso} feito={feito} />{noTitulo && <div className="nome-no-alto"><Entrada titulo id={`f-${noTitulo.id}`} c={noTitulo} valor={emTexto(i.valores[noTitulo.id])} aoGravar={(t) => gravar(noTitulo, t)} /></div>}</>} depois={<Estrela i={i} uso={uso} g={22} />} pe={
      <>
        {comBaixa && !lista.temQuantidade && !feito && <button type="button" className="b cheio" onClick={() => { uso.baixar(i, 'tudo'); aoFechar(); }}><Ic n="check" />Dar baixa</button>}
        {feito && edita && <button type="button" className="b" onClick={() => uso.voltar(i)}><Ic n="voltaUma" />Voltar para a lista</button>}
        <button type="button" className={`b ${comBaixa && !lista.temQuantidade && !feito ? '' : 'cheio'}`} onClick={aoFechar}>Pronto</button>
        {edita && <button type="button" className="icone" aria-label="Excluir item" title="Excluir item" onClick={() => { uso.excluir(i); aoFechar(); }}><Ic n="lixo" /></button>}
      </>
    }>
      {lista.temQuantidade && comBaixa && <BaixaEmParte i={i} />}
      <Etapas i={i} />
      {!feito && <BotaoDoDia i={i} />}
      {!edita ? (
        <dl className="so-ler">{uso.todas.map((c) => <div key={c.id}><dt>{c.nome}</dt><dd>{c.tipo === 'quantidade' ? `${mostrarQuantidade(i.pedida)} ${i.unidade}` : c === oNome ? uso.nome(i) : uso.texto(i, c) ? <Valor c={c} i={i} uso={uso} /> : 'Vazio'}</dd></div>)}</dl>
      ) : (
        <>
          <p className="ajuda na-hora">O que você muda aqui já fica salvo.</p>
          {uso.todas.filter((c) => c !== noTitulo).map((c) => (
            <div className="campo" key={c.id}>
              {c.tipo === 'marcacao' ? <label className="caixa"><input type="checkbox" checked={i.valores[c.id] === true} onChange={(e) => uso.mudarItem(i, { valores: { [c.id]: e.target.checked } })} />{c.nome}</label> : (
                <>
                  <label htmlFor={`f-${c.id}`}>{c.nome}</label>
                  {c.tipo === 'quantidade' ? <Pedido i={i} c={c} />
                    : c.tipo === 'escolha' || c.tipo === 'pessoa' || c.tipo === 'referencia' ? <EscolherNoCampo c={c} valor={emTexto(i.valores[c.id])} preenchido={preenchido} aoEscolher={(t) => { const erro = gravar(c, t); if (erro) uso.avisar(erro); }} />
                    : <Entrada id={`f-${c.id}`} c={c} valor={emTexto(i.valores[c.id])} aoGravar={(t) => gravar(c, t)} />}
                  {c.id === prazo?.id && uso.comBaixa && <Atalhos i={i} c={c} uso={uso} />}
                </>
              )}
              {c.ajuda && <p className="ajuda dica">{c.ajuda}</p>}
            </div>
          ))}
          <Nota i={i} />
          {lista.temQuantidade && <div className="campo"><label htmlFor="f-data">Data do pedido</label><input id="f-data" type="date" max="9999-12-31" value={i.dataPedido} onChange={(e) => { if (e.target.value) uso.mudarItem(i, { dataPedido: e.target.value }); }} /></div>}
          {destinos.length > 0 && <div className="campo"><label htmlFor="mv">Está na lista</label><select id="mv" value={lista.id} onChange={(e) => mudarDeLista(destinos.find((l) => l.id === e.target.value))}><option value={lista.id}>{lista.nome}</option>{destinos.map((l) => <option key={l.id} value={l.id}>Mover para {l.nome}</option>)}</select></div>}
          {uso.configura && <button type="button" className="link" onClick={() => abrirJan({ qual: 'coluna', lista: lista.id, id: null, volta: { qual: 'item', lista: lista.id, id: i.id } })}><Ic n="mais" g={18} />Falta algum dado? Criar coluna</button>}
        </>
      )}
      {!edita && <Nota i={i} />}
      <Historia i={i} />
    </Folha>
  );
}

/** Texto, número ou data. Grava ao sair do campo. */
function Entrada({ id, c, valor, aoGravar, titulo = false }: { titulo?: boolean; id: string; c: Campo; valor: string; aoGravar: (t: string) => string | null }) {
  const [t, setT] = useState(valor);
  const [erro, setErro] = useState<string | null>(null);
  const escrevendo = useRef(false);
  useEffect(() => { if (!escrevendo.current) setT(valor); }, [valor]); // sem tocar, acompanha o que outra pessoa mudar
  const sair = () => { escrevendo.current = false; if (t.trim() === valor.trim()) return setT(valor); const falha = aoGravar(t); setErro(falha); };
  // Fechar a janela com o cursor no campo também vale como sair dele.
  const agora = useRef(sair);
  useEffect(() => { agora.current = sair; });
  useEffect(() => () => { if (escrevendo.current) agora.current(); }, []);
  if (titulo) return (
    <>
      <textarea id={id} rows={1} aria-label={c.nome} title={c.ajuda || `Mudar: ${c.nome}`} enterKeyHint="done" value={t} aria-invalid={!!erro} onChange={(e) => { escrevendo.current = true; setT(e.target.value.replace(/\n/g, ' ')); setErro(null); }} onBlur={sair} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }} />
      {erro && <p className="erro" role="alert">{erro}</p>}
    </>
  );
  return (
    <>
      <input id={id} type={c.tipo === 'data' ? 'date' : 'text'} max="9999-12-31" inputMode={c.tipo === 'numero' ? 'decimal' : undefined} enterKeyHint="done" value={t} aria-invalid={!!erro}
        onChange={(e) => { escrevendo.current = true; setT(e.target.value); setErro(null); if (c.tipo === 'data' && e.target.value) { escrevendo.current = false; setErro(aoGravar(e.target.value)); } }}
        onBlur={sair} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
      {erro && <p className="erro" role="alert">{erro}</p>}
    </>
  );
}

/** Quanto foi pedido e em que unidade. Vários toques em [−] e [+] viram uma mudança só. */
function Pedido({ i, c }: { i: Item; c: Campo }) {
  const uso = useUso();
  const [n, setN] = useState(i.pedida);
  const [visto, setVisto] = useState(i.pedida);
  if (visto !== i.pedida) { setVisto(i.pedida); setN(i.pedida); }
  const gravar = useRef(() => {});
  useEffect(() => { gravar.current = () => { if (n !== i.pedida) uso.mudarItem(i, { pedida: n }); }; });
  useEffect(() => { if (n === i.pedida) return; const relogio = setTimeout(() => gravar.current(), 800); return () => clearTimeout(relogio); }, [n]);
  useEffect(() => () => gravar.current(), []);
  return (
    <div className="lado">
      <Contador id={`f-${c.id}`} rotulo={c.nome} valor={n} aoMudar={setN} />
      <Unidades valor={i.unidade} aoMudar={(unidade) => uso.mudarItem(i, { unidade })} />
    </div>
  );
}
function Unidades({ valor, aoMudar }: { valor: string; aoMudar: (u: string) => void }) {
  const { lista } = useUso();
  const todas = [...new Set([...lista.unidades, valor])].filter(Boolean);
  return <div className="unidades" role="group" aria-label="Unidade">{todas.map((u) => <button type="button" key={u} aria-pressed={u === valor} onClick={() => aoMudar(u)}>{u}</button>)}</div>;
}

function Historia({ i }: { i: Item }) {
  const uso = useUso();
  const { atual: { eu } } = useMesa();
  const { registros, haMais, buscarMais, situacao: s } = useHistorico(uso.base, i.id);
  const conectado = useConectado();
  const [desfeitas, setDesfeitas] = useState<ReadonlySet<string>>(new Set());
  const estornadas = new Set([...desfeitas, ...registros.flatMap((h) => (h.tipo === 'estorno' && h.alvo ? [h.alvo] : []))]);
  return (
    <section className="historia">
      <h3>O que já aconteceu</h3>
      {registros.length === 0 && <p className="ajuda" role="status">{s === 'pronta' ? 'Nada registrado ainda.' : s === 'negada' ? 'Você não tem acesso ao histórico.' : conectado ? 'Carregando…' : 'Sem internet, o histórico pode não aparecer.'}</p>}
      <ul>
        {registros.map((h) => (
          <li key={h.id}>
            <Foto membro={uso.quem(h.uid)} />
            <span>{contarHistorico(h, uso.nomes).map((f, k) => <span key={k}>{f}</span>)}<small>{mostrarHora(horaExibida(h))}</small></span>
            {!i.excluidoEm && podeDesfazer(h, i, eu.uid, uso.papel, estornadas) && <button type="button" className="b mini" onClick={() => { setDesfeitas(new Set([...desfeitas, h.id])); uso.desfazer(i, h); }}>Desfazer</button>}
          </li>
        ))}
      </ul>
      {haMais && <button type="button" className="link" onClick={buscarMais}>Ver mais antigos</button>}
      {i.criadoEm && <p className="ajuda">Criado em {mostrarHora(i.criadoEm.toDate())}</p>}
    </section>
  );
}

/** A janela fica aberta para incluir vários. O grupo, a unidade e a data ficam para o próximo, porque quase sempre se repetem. */
/** `vem`: a visão de onde se abriu, que pode ter mandado estrela ou Meu Dia junto e deixa escolher a lista. */
export function NovoItem({ comeca, aoFechar, vem, pagina = false }: { comeca: Record<string, string>; aoFechar: () => void; vem?: Pronta; pagina?: boolean }) {
  const uso = useUso();
  const { abrirJan, atual, dia } = useMesa();
  const usos = useUsos();
  const [, setDestino] = useDestino(usos);
  const { lista, oNome } = uso;
  const meus = `${atual.eu.uid} item ${lista.id} ${pagina ? 'formulário' : ''}`;
  const filtro = () => Object.fromEntries(Object.entries(uso.ver.so).flatMap(([id, marcas]) => {
    const c = lista.campos.find((x) => x.id === id);
    const o = marcas.length === 1 && c?.tipo === 'escolha' ? marcasIguais(uso, c, marcas[0]!) : undefined;
    return o ? [[id, o]] : [];
  }));
  const [partida] = useState<Record<string, string>>(() => ({ ...filtro(), ...comeca }));
  const [v, setV] = useEscrito(meus + JSON.stringify(partida), partida);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [entraram, setEntraram] = useState<string[]>([]);
  const [verData, setVerData] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const focar = () => caixa.current?.querySelector<HTMLElement>('[data-nome] input, [data-nome] button')?.focus();
  useEffect(() => { if (oNome?.tipo === 'texto') focar(); }, []);
  useEffect(() => { if (Object.keys(erros).length > 0) (caixa.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? caixa.current?.querySelector<HTMLElement>('.erro'))?.scrollIntoView({ block: 'center' }); }, [erros]);
  const lido = uso.entender(v);
  const textos = { ...uso.jaVeio(), ...lido };
  const niveis = lista.agrupamento.filter((n) => !n.campoRefId).map((n) => n.campoId);
  function por(id: string, t: string) {
    // Trocou o Tipo: o Subtipo que veio do item anterior era do outro tipo.
    const dentro = niveis.includes(id) ? niveis.slice(niveis.indexOf(id) + 1) : [];
    setV((x) => ({ ...(id === PEDIDA || id === UNIDADE ? uso.entender(x) : x), ...(entraram.length > 0 && Object.fromEntries(dentro.map((k) => [k, '']))), [id]: t }));
    setErros(({ [id]: _, ...resto }) => resto);
  }
  const suja = !!oNome && !estaVazio(v[oNome.id] ?? '') && v[oNome.id] !== comeca[oNome.id];
  function fechar() {
    if (!suja) esquecerEscritos(meus);
    else uso.avisar(`O item que você escrevia em ${lista.nome} está guardado, mas não foi incluído.`, { rotulo: 'Continuar', fazer: () => abrirJan({ qual: 'item', lista: lista.id, id: null, comeca, vem }) });
    aoFechar();
  }
  function incluir() {
    const faltam = uso.incluirEscrito(v, vem && maisDe(vem, uso, dia));
    if (faltam) return setErros(faltam);
    const nome = uso.nome({ valores: { [oNome!.id]: textos[oNome!.id]! } });
    setEntraram([nome, ...entraram]);
    setErros({});
    esquecerEscritos(meus);
    setV(Object.fromEntries(Object.entries(v).filter(([id]) => [UNIDADE, DATA, ...niveis].includes(id))));
    focar();
  }
  /** Outra lista, com o nome que já estava escrito. */
  function trocarDeLista(id: string) {
    const para = usos.find((u) => u.lista.id === id);
    if (!para || !vem) return;
    const nome = oNome?.tipo === 'texto' && para.oNome?.tipo === 'texto' && v[oNome.id];
    esquecerEscritos(meus);
    setDestino(para);
    abrirJan({ qual: 'item', lista: id, id: null, vem, comeca: { ...comecaDe(vem, para, atual.eu.uid), ...(nome && { [para.oNome!.id]: nome }) } });
  }
  const enter = (e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); incluir(); } };
  const miolo = (
      <div ref={caixa}>
        <p className="postos" role="status" hidden={entraram.length === 0}>{entraram.length > 0 && <><Ic n="check" g={18} />{entraram.length === 1 ? `${entraram[0]} entrou na lista` : `${entraram.length} entraram. Último: ${entraram[0]}`}</>}</p>
        {vem && <div className="campo"><label htmlFor="f-lista">Lista</label><select id="f-lista" value={lista.id} onChange={(e) => trocarDeLista(e.target.value)}>{recebem(vem, usos).map((u) => <option key={u.lista.id} value={u.lista.id}>{u.lista.nome}</option>)}</select></div>}
        {uso.todas.map((c) => {
          const erro = erros[c.tipo === 'quantidade' ? PEDIDA : c.id];
          return (
            <div className="campo" key={c.id} data-nome={c === oNome || undefined}>
              {c.tipo === 'marcacao' ? <label className="caixa"><input type="checkbox" checked={textos[c.id] === 'sim'} onChange={(e) => por(c.id, e.target.checked ? 'sim' : '')} />{c.nome}</label> : (
                <>
                  <label htmlFor={`f-${c.id}`}>{c.nome}{c.obrigatorio && c !== oNome && <small> obrigatório</small>}</label>
                  {c.tipo === 'quantidade' ? (
                    <div className="lado"><Contador id={`f-${c.id}`} rotulo={c.nome} valor={lerQuantidade(textos[PEDIDA]!) ?? 1000} aoMudar={(n) => por(PEDIDA, mostrarQuantidade(n))} /><Unidades valor={textos[UNIDADE]!} aoMudar={(u) => por(UNIDADE, u)} /></div>
                  ) : c.tipo === 'escolha' || c.tipo === 'pessoa' || c.tipo === 'referencia' ? <EscolherNoCampo c={c} valor={textos[c.id] ?? ''} preenchido={textos} aoEscolher={(t) => por(c.id, t)} />
                    : <input id={`f-${c.id}`} type={c.tipo === 'data' ? 'date' : 'text'} max="9999-12-31" inputMode={c.tipo === 'numero' ? 'decimal' : undefined} enterKeyHint="done" autoComplete="off" value={(c === oNome ? v[c.id] : textos[c.id]) ?? ''} aria-invalid={!!erro}
                      onChange={(e) => por(c.id, e.target.value)} onKeyDown={enter} onPaste={c === oNome ? (e) => { if (uso.colarVarios(e, v)) { setV({}); aoFechar(); } } : undefined} />}
                </>
              )}
              {c === oNome && lido !== v && <p className="entendi"><span className="so-leitor" role="status">Entra como </span><b>{lido[c.id]}</b><span>{lido[PEDIDA]} {uns(lerQuantidade(lido[PEDIDA]!) ?? 0, lido[UNIDADE]!)}</span><button type="button" className="limpa" onClick={() => por(COMO_ESCREVI, 'sim')}>Deixar no nome</button></p>}
              {c.ajuda && <p className="ajuda dica">{c.ajuda}</p>}
              {erro && <p className="erro" role="alert">{erro}</p>}
            </div>
          );
        })}
        {!lista.temQuantidade ? null : verData || textos[DATA] !== uso.hoje ? <div className="campo"><label htmlFor="f-data">Data do pedido</label><input id="f-data" type="date" max="9999-12-31" value={textos[DATA]} onChange={(e) => por(DATA, e.target.value)} /></div>
          : <button type="button" className="link cinza" onClick={() => setVerData(true)}><Ic n="data" g={18} />Pedido de hoje. Mudar a data</button>}
        {uso.configura && !pagina && <button type="button" className="link" onClick={() => abrirJan({ qual: 'coluna', lista: lista.id, id: null, volta: { qual: 'item', lista: lista.id, id: null, comeca: v, vem } })}><Ic n="mais" g={18} />Falta algum dado? Criar coluna</button>}
      </div>
  );
  if (pagina) return <>{miolo}<button type="button" className="b cheio grande" onClick={incluir}>Incluir</button></>;
  return <Folha titulo={`Novo item em ${lista.nome}`} prender aoFechar={fechar} pe={<><button type="button" className="b cheio" onClick={incluir}>Incluir</button>{entraram.length > 0 && <button type="button" className="b" onClick={fechar}>Pronto</button>}</>}>{miolo}</Folha>;
}
/** A opção de que o filtro é o resumo. */
const marcasIguais = (uso: ReturnType<typeof useUso>, c: Campo, marca: string) => uso.opcoes(c).find((o) => resumo(o.id) === marca)?.id;

// ---------- Colunas ----------

function JanColunas() {
  const uso = useUso();
  const { abrirJan } = useMesa();
  const { lista, configura, todas, oNome } = uso;
  const outras = todas.filter((c) => c !== oNome);
  const apagadas = lista.campos.filter((c) => c.removido);
  const [ver, setVer] = useState(false);
  const cabe = cabeOutroCampo(lista, repetidosNoBanco(lista.id));
  const volta: Jan = { qual: 'colunas', lista: lista.id };
  const some = (c: Campo) => c.escondido || uso.ver.esconde.includes(c.id);
  function virar(c: Campo) {
    if (!some(c)) return esconder(uso, c);
    if (c.escondido && configura) uso.mudarLista((e) => mudarCampos(e, (k) => (k.id === c.id ? configurarCampo(k, { escondido: false }) : k)));
    if (uso.ver.esconde.includes(c.id)) uso.setVer({ ...uso.ver, esconde: uso.ver.esconde.filter((x) => x !== c.id) });
  }
  return (
    <Folha titulo="Colunas desta lista" prender aoFechar={() => abrirJan(null)} pe={configura && (cabe ? <button type="button" className="b cheio" onClick={() => abrirJan({ qual: 'coluna', lista: lista.id, id: null, volta })}><Ic n="mais" />Nova coluna</button> : <p className="ajuda">{LISTA_CHEIA}</p>)}>
      <p className="ajuda">{configura ? 'Colunas são os dados que cada item guarda. Mudar aqui não mexe nas outras listas.' : 'Escolha o que aparece para você. Criar e mudar colunas é com quem organiza a empresa.'}</p>
      <ul className="cols">
        {todas.map((c) => {
          const n = outras.indexOf(c);
          return (
            <li key={c.id} className={some(c) ? 'off' : ''}>
              <button type="button" className="col" disabled={!configura} onClick={() => abrirJan({ qual: 'coluna', lista: lista.id, id: c.id, volta })}><Ic n={c.tipo} /><span>{c.nome}<small>{nomeDoTipo(c.tipo)}{c.tipo === 'referencia' && c.listaRefNome ? ` ${c.listaRefNome}` : ''}{c === oNome ? ', é o nome do item' : some(c) ? ', escondida' : c.obrigatorio ? ', obrigatória' : ''}</small></span></button>
              {c !== oNome && (
                <>
                  {configura && <><button type="button" className="icone peq" aria-label={`Subir ${c.nome}`} disabled={n < 1} onClick={() => uso.mudarLista((e) => levarCampo(e, c.id, outras[n - 1]!.id))}><Ic n="sobe" g={18} /></button>
                    <button type="button" className="icone peq" aria-label={`Descer ${c.nome}`} disabled={n === outras.length - 1} onClick={() => uso.mudarLista((e) => levarCampo(e, c.id, outras[n + 2]?.id ?? null))}><Ic n="desce" g={18} /></button></>}
                  <button type="button" className="icone peq" aria-label={some(c) ? `Mostrar ${c.nome}` : `Esconder ${c.nome}`} disabled={c.escondido && !configura} onClick={() => virar(c)}><Ic n={some(c) ? 'olhoNao' : 'olho'} g={19} /></button>
                </>
              )}
            </li>
          );
        })}
      </ul>
      {configura && apagadas.length > 0 && (
        <section className="apagadas">
          <button type="button" className="grupo" aria-expanded={ver} onClick={() => setVer(!ver)}><Ic n="seta" g={18} /><b>Colunas apagadas</b><span className="conta">{apagadas.length}</span></button>
          {ver && <ul className="cols">{apagadas.map((c) => <li key={c.id}><span className="col"><Ic n={c.tipo} /><span>{c.nome}<small>O que estava preenchido continua guardado</small></span></span>{(c.tipo !== 'referencia' || c.listaRef) && <button type="button" className="b mini" onClick={() => uso.mudarLista((e) => trazerDeVolta(e, c.id), `${c.nome} voltou`)}>Trazer de volta</button>}</li>)}</ul>}
        </section>
      )}
    </Folha>
  );
}

function JanColuna({ jan }: { jan: Extract<Jan, { qual: 'coluna' }> }) {
  // Coluna criada agora, pelas sugestões: o banco leva um instante para devolvê-la. Antes disso a janela abriria vazia.
  const existe = !jan.id || !!useUso().lista.campos.some((c) => c.id === jan.id);
  const [pronta, setPronta] = useState(existe);
  if (existe && !pronta) setPronta(true);
  return pronta ? <EditarColuna jan={jan} /> : null;
}
function EditarColuna({ jan }: { jan: Extract<Jan, { qual: 'coluna' }> }) {
  const uso = useUso();
  const { abrirJan } = useMesa();
  const listas = useListas();
  const { lista } = uso;
  const ja = lista.campos.find((c) => c.id === jan.id && !c.removido) ?? null;
  const [inicio] = useState<RascunhoDeColuna>(() => ({ c: ja ?? { id: jan.rascunho?.c.id ?? novoId(), nome: '', tipo: 'texto' }, unidades: lista.unidades.length > 0 ? lista.unidades : UNIDADES, trocas: {}, nova: '' }));
  const comeca = jan.rascunho ?? inicio;
  const [c, setC] = useState<Campo>(comeca.c);
  const [unidades, setUnidades] = useState(comeca.unidades);
  const [trocas, setTrocas] = useState(comeca.trocas); // opção de antes → nome novo; vazio: sai dos itens
  const [tocou, setTocou] = useState(!!ja || !!jan.rascunho);
  const [nova, setNova] = useState(comeca.nova);
  const [mudaTipo, setMudaTipo] = useState(!ja);
  const [erroOp, setErroOp] = useState(''); // na opção aberta
  const [aberta, setAberta] = useState<string | null>(null); // a opção sendo mudada
  const [erro, setErro] = useState('');
  const ehNome = !!ja && ja === uso.oNome;
  const outraQtd = ativos(lista.campos).some((x) => x.tipo === 'quantidade' && x.id !== c.id);
  const origens = servemDeOrigem(listas, lista.id);
  const por = (m: Partial<Campo>) => { setC((x) => ({ ...x, ...m })); setErro(''); };
  const tipo = (t: TipoCampo) => por({ tipo: t, padrao: undefined, ...(t === 'referencia' && !c.listaRef && { listaRef: origens[0]?.id, listaRefNome: origens[0]?.nome }) });
  /** As opções como estão na tela: as do campo e as que só os itens usam. */
  const usadas = ja ? uso.opcoes(ja).map((o) => o.id) : [];
  const opcoes = [...new Set([...(c.opcoes ?? []), ...(ja?.tipo === 'escolha' && c.opcoes === ja.opcoes ? usadas : [])])];
  const ehEscolha = c.tipo === 'escolha';
  const lista_ = ehEscolha ? opcoes : unidades;
  const quantos = (o: string) => uso.itens.filter((i) => { const v = ehEscolha ? i.valores[c.id] : i.unidade; return (typeof v === 'string' && Object.hasOwn(trocas, v) ? trocas[v] : v) === o; }).length;
  // Com valores guardados, só texto e opções trocam entre si: os dois guardam o mesmo texto.
  const vazia = !!ja && !uso.itens.some((i) => i.valores[ja.id] !== null && i.valores[ja.id] !== undefined && i.valores[ja.id] !== false);
  const podeVirar = (t: TipoCampo) => !ja || (ehNome && vazia) || t === ja.tipo || (vazia && ja.tipo !== 'quantidade' && ja.tipo !== 'referencia') || (['texto', 'escolha'].includes(ja.tipo) && ['texto', 'escolha'].includes(t));
  const guardarLista = (l: string[]) => (ehEscolha ? por({ opcoes: l, cores: coresFirmes({ ...c, opcoes }, l, opcoes) }) : setUnidades(l));
  const mais = () => {
    const t = nova.trim();
    setNova('');
    if (!t || lista_.some((o) => chave(o) === chave(t))) return;
    if (ehEscolha) por({ opcoes: [...opcoes, t], cores: { ...coresFirmes({ ...c, opcoes }, opcoes, opcoes), [t]: corDaOpcao({ ...c, opcoes }, t) } }); else setUnidades([...unidades, t]);
  };
  const voltar = () => abrirJan(jan.volta ?? null);
  /** Fechar sem salvar não joga nada fora: o aviso traz tudo de volta. */
  function fechar() {
    const agora: RascunhoDeColuna = { c, unidades, trocas, nova };
    if (JSON.stringify(agora) !== JSON.stringify(inicio)) uso.avisar(ja ? `As mudanças em ${ja.nome} não foram salvas.` : 'A coluna nova não foi criada.', { rotulo: 'Continuar', fazer: () => abrirJan({ ...jan, rascunho: agora }) });
    voltar();
  }
  /** Guarda o caminho desde o nome que está nos itens: A virou B, que virou C, é A que virou C. */
  const trocar = (de: string, para: string) => setTrocas((x) => {
    const n = Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v === de ? para : v]));
    if (!Object.hasOwn(x, de)) n[de] = para;
    return Object.fromEntries(Object.entries(n).filter(([k, v]) => k !== v));
  });
  function renomear(o: string, para: string) {
    const t = para.trim();
    if (!t || t === o) return setErroOp('');
    if (lista_.some((x) => x !== o && chave(x) === chave(t))) return setErroOp(`Já existe ${ehEscolha ? 'a opção' : 'a unidade'} ${t}. Escolha outro nome.`);
    setErroOp('');
    setAberta(t);
    if (ehEscolha) {
      const { [o]: cor, ...cores } = coresFirmes({ ...c, opcoes }, opcoes, opcoes);
      por({ opcoes: opcoes.map((x) => (x === o ? t : x)), cores: { ...cores, [t]: cor ?? corDaOpcao({ ...c, opcoes }, o) }, ...(c.pinta && { pinta: c.pinta.map((x) => (x === o ? t : x)) }), ...(c.padrao === o && { padrao: t }) });
    } else setUnidades(unidades.map((x) => (x === o ? t : x)));
    trocar(o, t);
  }
  function salvar() {
    if (erroOp) return;
    const nome = c.nome.trim();
    if (estaVazio(nome)) return setErro('Dê um nome para a coluna.');
    if (ativos(lista.campos).some((x) => x.id !== c.id && chave(x.nome) === chave(nome))) return setErro('Já existe uma coluna com este nome.');
    if (c.tipo === 'numero' && c.padrao && lerNumero(c.padrao) === null) return setErro('O valor que já vem preenchido precisa ser um número.');
    const t = nova.trim(); // o que ficou escrito vale mesmo sem tocar em "Adicionar"
    const escrita = t && !lista_.some((o) => chave(o) === chave(t)) ? t : '';
    const mudou: MudancaCampo = {
      nome, padrao: c.padrao ?? null, obrigatorio: !!c.obrigatorio, pinta: c.pinta ?? [], formato: c.tipo === 'numero' ? c.formato ?? null : null, ajuda: c.ajuda?.trim() || null,
      ...(ehEscolha && { opcoes: [...opcoes, ...(escrita ? [escrita] : [])] }), ...(c.cores && { cores: c.cores }),
    };
    const pronto = configurarCampo({ ...c, ...(ehEscolha && { opcoes: [] }) }, mudou);
    if (!ehEscolha) delete pronto.opcoes;
    if (c.tipo !== 'referencia') { delete pronto.listaRef; delete pronto.listaRefNome; }
    // Trocar para um tipo que guarda outra coisa: o campo velho sai, vazio, e entra um novo no lugar dele.
    const outro = ja && ja.tipo !== c.tipo && !(['texto', 'escolha'].includes(ja.tipo) && ['texto', 'escolha'].includes(c.tipo));
    const origem = origens.find((x) => x.id === c.listaRef);
    if (ehNome && c.tipo === 'referencia' && origem) {
      if (uso.mudarLista((e) => puxarProdutos(e, origem, novoId()), `${nome} agora vem da lista ${origem.nome}`)) voltar();
      return;
    }
    const deu = uso.mudarLista((e) => {
      const base = !ja ? incluirCampo(e, pronto) : outro ? (() => { const nid = novoId(); const n = incluirCampo(removerCampo(e, ja.id), { ...pronto, id: nid }); return { ...n, campos: n.campos.map((k) => (k.id === nid ? { ...k, ordem: ja.ordem } : k)) }; })()
        : { ...e, campos: e.campos.map((k) => (k.id === ja.id ? { ...pronto, ordem: k.ordem, removido: k.removido } : k)).map(({ removido, ...k }) => (removido ? { ...k, removido } : k)) };
      return c.tipo === 'quantidade' ? { ...base, unidades: [...unidades, ...(escrita ? [escrita] : [])] } : base;
    }, ja ? `Coluna ${nome} salva` : `Coluna ${nome} criada`);
    if (!deu) return;
    if (ja && !outro && (ehEscolha || c.tipo === 'quantidade')) uso.trocarOpcoes(ja, trocas);
    voltar();
  }
  const suspensa = ja && referenciaSuspensa(ja, lista);
  return (
    <Folha titulo={ja ? `Coluna ${ja.nome}` : 'Nova coluna'} prender aoFechar={fechar} pe={
      <><button type="button" className="b cheio" onClick={salvar}>{ja ? 'Salvar' : 'Criar coluna'}</button>
        {ja && !ehNome && <button type="button" className="icone" aria-label="Apagar coluna" title="Apagar coluna" onClick={() => { uso.mudarLista((e) => removerCampo(e, ja.id), `Coluna ${ja.nome} apagada`); voltar(); }}><Ic n="lixo" /></button>}</>
    }>
      {suspensa && <p className="faixa">Quem ligou esta coluna à outra lista perdeu o acesso a ela. Os dados voltam quando o acesso voltar.</p>}
      <div className="campo">
        <label htmlFor="cn">Nome</label>
        <input id="cn" autoFocus={!ja} data-foco={!ja || undefined} maxLength={NOME_MAXIMO} autoComplete="off" placeholder="Ex.: Tipo, Fornecedor, Prazo" value={c.nome} aria-invalid={!!erro}
          onChange={(e) => { por({ nome: e.target.value }); if (!tocou) { const t = palpite(e.target.value); if (t !== 'quantidade' || !outraQtd) { tipo(t); por({ formato: t === 'numero' && ehDinheiro(e.target.value) ? 'dinheiro' : undefined }); } } }} onKeyDown={(e) => { if (e.key === 'Enter') salvar(); }} />
        {erro && <p className="erro" role="alert">{erro}</p>}
      </div>
      {(!ehNome || (vazia && ja.tipo === 'texto')) && (
        <div className="campo">
          <span className="rotulo">O que vai nela</span>
          {!mudaTipo ? (
            <div className="tipo-atual"><Ic n={c.tipo} /><span>{nomeDoTipo(c.tipo)}<small>{TIPOS.some((t) => t.tipo !== c.tipo && podeVirar(t.tipo)) ? TIPOS.find((t) => t.tipo === c.tipo)?.exemplo : 'Já há itens preenchidos, então o tipo não muda'}</small></span>
              {TIPOS.some((t) => t.tipo !== c.tipo && podeVirar(t.tipo)) && <button type="button" className="b mini" aria-label="Mudar o tipo da coluna" onClick={() => setMudaTipo(true)}>Mudar</button>}</div>
          ) : <div className="tipos" role="group" aria-label="Tipo da coluna">
            {TIPOS.filter((t) => !ehNome || t.tipo === 'texto' || t.tipo === 'referencia').map((t) => {
              const nao = (t.tipo === 'quantidade' && outraQtd) ? 'Esta lista já tem uma' : t.tipo === 'referencia' && origens.length === 0 ? 'Ainda não há outra lista' : !podeVirar(t.tipo) ? 'Já há itens preenchidos' : null;
              return <button type="button" key={t.tipo} disabled={!!nao && c.tipo !== t.tipo} aria-pressed={c.tipo === t.tipo} onClick={() => { setTocou(true); tipo(t.tipo); }}><Ic n={t.tipo} /><span>{t.nome}<small>{nao && c.tipo !== t.tipo ? nao : t.exemplo}</small></span></button>;
            })}
          </div>}
        </div>
      )}
      {(ehEscolha || c.tipo === 'quantidade') && (
        <div className="campo">
          <span className="rotulo">{ehEscolha ? 'Opções' : 'Unidades'}</span>
          <ul className="ops">
            {lista_.map((o, n) => {
              const cor = corDaOpcao({ ...c, opcoes }, o);
              const usa = quantos(o);
              return (
                <li key={n}>
                  <button type="button" className="op" aria-expanded={aberta === o} title={ehEscolha ? 'Mudar nome e cor' : 'Mudar o nome'} onClick={() => { setErroOp(''); setAberta(aberta === o ? null : o); }}>{ehEscolha && <i className={`cor s${cor}`} />}<span>{o}</span>{usa > 0 && <small>{usa === 1 ? '1 item' : `${usa} itens`}</small>}</button>
                  <button type="button" className="icone peq" aria-label={`Subir ${o}`} disabled={n === 0} onClick={() => { const k = [...lista_]; k.splice(n - 1, 0, ...k.splice(n, 1)); guardarLista(k); }}><Ic n="sobe" g={17} /></button>
                  {aberta === o && <MudarOpcao o={o} cor={ehEscolha ? cor : undefined} usa={usa} outras={lista_.filter((x) => x !== o)} erro={erroOp} aoRenomear={(t) => renomear(o, t)}
                    aoPintar={(k) => por({ opcoes, cores: { ...coresFirmes({ ...c, opcoes }, opcoes, opcoes), [o]: k } })}
                    aoTirar={(para) => {
                      const l = lista_.filter((x) => x !== o);
                      setAberta(null); setErroOp('');
                      if (!ehEscolha) return setUnidades(l);
                      por({ opcoes: l, cores: coresFirmes({ ...c, opcoes }, l, opcoes), ...(c.pinta && { pinta: c.pinta.filter((x) => x !== o) }), ...(c.padrao === o && { padrao: undefined }) });
                      trocar(o, para);
                    }} />}
                </li>
              );
            })}
          </ul>
          <span className="criar"><input autoFocus={!!ja && ehEscolha && lista_.length === 0} data-foco={!!ja && ehEscolha && lista_.length === 0 || undefined} autoComplete="off" aria-label={ehEscolha ? 'Nova opção' : 'Nova unidade'} placeholder={ehEscolha ? 'Nova opção' : 'Nova unidade'} value={nova} onChange={(e) => setNova(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); mais(); } }}
            onPaste={(e) => { const l = e.clipboardData.getData('text/plain').split(/\r?\n/).map((x) => x.trim()).filter(Boolean); if (l.length < 2) return; e.preventDefault(); guardarLista([...new Set([...lista_, ...l])]); }} /><button type="button" className="b" disabled={!nova.trim()} onClick={mais}>Adicionar</button></span>
          {ehEscolha && <p className="ajuda dica">Também dá para criar uma opção na hora de incluir o item.</p>}
        </div>
      )}
      {c.tipo === 'referencia' && <div className="campo"><label htmlFor="cd">De qual lista</label><select id="cd" disabled={ja?.tipo === 'referencia'} value={c.listaRef ?? ''} onChange={(e) => por({ listaRef: e.target.value, listaRefNome: origens.find((x) => x.id === e.target.value)?.nome })}>{ja && !origens.some((x) => x.id === c.listaRef) && <option value={c.listaRef}>{c.listaRefNome}</option>}{origens.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></div>}
      {c.tipo === 'numero' && <label className="caixa"><input type="checkbox" checked={c.formato === 'dinheiro'} onChange={(e) => por({ formato: e.target.checked ? 'dinheiro' : undefined })} />É dinheiro: aparece como R$ 1.490,00</label>}
      {!ehNome && PINTAM.includes(c.tipo) && (ja || c.tipo !== 'escolha') && ja?.tipo === c.tipo && <div className="campo"><span className="rotulo">Pintar a linha quando for</span><Pinta c={{ ...c, ...(ehEscolha && { opcoes }) }} aoMudar={(pinta) => por({ pinta })} /></div>}
      {c.tipo === 'marcacao' && <div className="campo"><span className="rotulo">Cor quando marcado</span><Cores cor={c.cores?.sim ?? -1} aoMudar={(k) => por({ cores: { sim: k } })} /></div>}
      {!ehNome && c.tipo !== 'quantidade' && c.tipo !== 'referencia' && <JaVem c={{ ...c, ...(ehEscolha && { opcoes }) }} aoMudar={(padrao) => por({ padrao })} />}
      {!ehNome && c.tipo !== 'quantidade' && c.tipo !== 'marcacao' && <label className="caixa"><input type="checkbox" checked={!!c.obrigatorio} onChange={(e) => por({ obrigatorio: e.target.checked })} />Obrigatória: o item só entra com ela preenchida</label>}
      <div className="campo"><label htmlFor="ca">Explicação para quem preenche</label><input id="ca" placeholder="Opcional. Ex.: conte só as caixas fechadas" value={c.ajuda ?? ''} onChange={(e) => por({ ajuda: e.target.value })} /></div>
    </Folha>
  );
}

/** O nome vale ao sair do campo ou com Enter: não há botão para esquecer. */
function MudarOpcao({ o, cor, usa, outras, erro, aoRenomear, aoPintar, aoTirar }: { o: string; cor?: number; usa: number; outras: string[]; erro: string; aoRenomear: (t: string) => void; aoPintar: (k: number) => void; aoTirar: (para: string) => void }) {
  const [t, setT] = useState(o);
  const [tirando, setTirando] = useState(false);
  const [para, setPara] = useState('');
  return (
    <div className="mudar-op">
      <input aria-label={`Nome de ${o}`} value={t} aria-invalid={!!erro} onChange={(e) => setT(e.target.value)} onBlur={() => { if (!t.trim()) setT(o); aoRenomear(t); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); aoRenomear(t); } }} />
      {erro && <p className="erro" role="alert">{erro}</p>}
      {cor !== undefined && <Cores cor={cor} aoMudar={aoPintar} />}
      {tirando ? (
        <div className="faixa"><label htmlFor="tp">{o} está em {usa === 1 ? '1 item' : `${usa} itens`}. Trocar por</label>
          <select id="tp" value={para} onChange={(e) => setPara(e.target.value)}><option value="">Deixar vazio</option>{outras.map((x) => <option key={x}>{x}</option>)}</select>
          <button type="button" className="b mini" onClick={() => aoTirar(para)}>Tirar a opção</button></div>
      ) : <button type="button" className="link" onClick={() => (usa > 0 && cor !== undefined ? setTirando(true) : aoTirar(''))}><Ic n="lixo" g={17} />Tirar {o}</button>}
    </div>
  );
}

/** Como o item novo já vem preenchido. */
function JaVem({ c, aoMudar }: { c: Campo; aoMudar: (v: string | undefined) => void }) {
  const uso = useUso();
  const opcoes = c.tipo === 'escolha' ? (c.opcoes ?? []).map((o) => ({ id: o, nome: o })) : c.tipo === 'marcacao' ? [{ id: 'sim', nome: 'Marcado' }]
    : c.tipo === 'data' ? [{ id: HOJE, nome: 'O dia de hoje' }] : c.tipo === 'pessoa' ? [{ id: EU, nome: 'Quem está incluindo' }, ...uso.opcoes(c)] : null;
  if (opcoes?.length === 0) return null;
  return (
    <div className="campo"><label htmlFor="cp">O item novo já vem com</label>
      {opcoes ? <select id="cp" value={c.padrao ?? ''} onChange={(e) => aoMudar(e.target.value || undefined)}><option value="">Nada</option>{opcoes.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}</select>
        : <input id="cp" inputMode={c.tipo === 'numero' ? 'decimal' : 'text'} placeholder="Nada" value={c.padrao ?? ''} onChange={(e) => aoMudar(e.target.value || undefined)} />}</div>
  );
}

// ---------- Levar, compartilhar e duplicar ----------

function JanLevar({ leva }: { leva: Leva }) {
  const uso = useUso();
  const { abrirJan, atual } = useMesa();
  const fechar = () => abrirJan(null);
  const um = leva.sobra.length === 1;
  const nomes = new Intl.ListFormat('pt-BR').format(leva.sobra.map((s) => s.nome));
  const qtd = leva.sobra.some((s) => uso.lista.campos.find((c) => c.id === s.id)?.tipo === 'quantidade');
  const levar = (criar: boolean) => () => { fechar(); uso.levar(leva, criar); };
  return (
    <Folha titulo={`Levar ${leva.nome} para ${leva.para.nome}`} meio aoFechar={fechar}>
      <div className="blocos form">
        <p>{leva.para.nome} não tem {um ? 'a coluna' : 'as colunas'} {nomes}. Neste item, {um ? 'ela está preenchida' : 'elas estão preenchidas'}:</p>
        <ul className="dados">{leva.sobra.map((s) => <li key={s.id}>{s.nome}: <b>{s.texto}</b></li>)}</ul>
        <button type="button" className="b grande" onClick={levar(false)}><span>Levar sem {um ? 'este dado' : 'estes dados'}<small>{leva.para.nome} fica como está</small></span></button>
        {atual.eu.organizador && <button type="button" className="b grande" onClick={levar(true)}><span>Criar {um ? 'a coluna' : 'as colunas'} lá e levar tudo<small>{qtd ? `Todos os itens de ${leva.para.nome} passam a ter quantidade, começando em 1` : 'Nos outros itens, ela fica vazia'}</small></span></button>}
        <button type="button" className="link" onClick={fechar}>Não levar</button>
      </div>
    </Folha>
  );
}

/** Quem usa, um por linha, com o que cada um pode fazer. O acesso de quem acabou de entrar pelo convite espera o servidor. */
export function Gente({ acessos, herdado, deOnde, extra, aoMudar }: {
  acessos: Record<string, Papel>; herdado?: Record<string, Papel>; deOnde?: string; aoMudar: (uid: string, p: Papel | null) => void; extra?: (uid: string) => ReactNode;
}) {
  const { atual } = useMesa();
  const { entrando, faltamConvites } = useSituacao();
  const todas = [...atual.membros.values()].sort(porNome);
  const tem = (uid: string) => !!acessos[uid] || !!herdado?.[uid];
  const usam = todas.filter((m) => m.organizador || tem(m.uid));
  const fora = todas.filter((m) => !usam.includes(m));
  const espera = (uid: string) => entrando.get(uid) === 'esperando' || faltamConvites === 'esperando';
  return (
    <>
      <ul className="gente">
        {usam.map((m) => (
          <li key={m.uid}>
            <Foto membro={{ ...m, nome: nomeDe(m) }} />
            <span>{nomeDe(m)}{m.uid === atual.eu.uid && ' (você)'}{!m.organizador && herdado?.[m.uid] && <small>{nomeDoPapel(herdado[m.uid]!)}, pela pasta {deOnde}</small>}{!m.organizador && extra?.(m.uid)}</span>
            {m.organizador ? <em>Organiza a empresa: vê tudo</em> : (
              <select aria-label={`O que ${nomeDe(m)} pode fazer`} disabled={espera(m.uid)} value={acessos[m.uid] ?? ''} onChange={(e) => aoMudar(m.uid, (e.target.value || null) as Papel | null)}>
                {PAPEIS.map((p) => <option key={p.id} value={p.id}>{NOMES_PAPEIS[p.id]}</option>)}<option value="">{herdado?.[m.uid] ? 'Só pela pasta' : 'Tirar'}</option>
              </select>
            )}
          </li>
        ))}
      </ul>
      {fora.length > 0 && (
        <div className="campo"><span className="rotulo">Incluir alguém da equipe</span>
          <div className="escolher">{fora.map((m) => <button type="button" key={m.uid} className="opcao neutra" disabled={espera(m.uid)} onClick={() => aoMudar(m.uid, 'editor')}><Ic n="mais" g={16} />{nomeDe(m)}</button>)}</div></div>
      )}
    </>
  );
}
/** Quem ainda não está na equipe já é convidado com o acesso desta lista ou pasta: entra e encontra o que precisa. */
export function ConvidarDeFora({ para }: { para: { lista: Lista } | { espaco: Espaco } }) {
  const { atual } = useMesa();
  const { convidados } = useSituacao();
  const [onde, id, nome] = 'lista' in para ? ['papeisLista', para.lista.id, para.lista.nome] as const : ['papeisEspaco', para.espaco.id, para.espaco.nome] as const;
  const [email, setEmail] = useEscrito(`${atual.eu.uid} convite ${id}`, '');
  const [papel, setPapel] = useState<Papel>('editor');
  const [erro, setErro] = useState('');
  const [feito, setFeito] = useState('');
  const [recado, setRecado] = useState('');
  const conectado = useConectado();
  if (!atual.eu.organizador) return null;
  const esperam = convidados.filter((c) => c[onde][id]);
  function convida() {
    const e = lerEmail(email);
    if (!e) return setErro('Digite um e-mail completo, como nome@gmail.com.');
    const ja = membroComEmail(atual, e);
    if (ja) return setErro(`${nomeDe(ja)} já está na equipe. Escolha essa pessoa na lista acima.`);
    convidar({ email: e, organizador: false, papeisEspaco: {}, papeisLista: {}, [onde]: { [id]: papel } });
    setFeito(e); setEmail(''); setErro(''); setRecado('');
  }
  async function mandar() {
    const r = await compartilhar(`Entre no SmartList com a conta Google ${feito} para usar ${nome}, de ${atual.empresa.nome}.`, window.location.origin);
    setRecado(r === 'copiado' ? 'Link copiado. Cole na conversa com a pessoa.' : r === 'falhou' ? `Copie o link e mande para a pessoa: ${window.location.origin}` : '');
  }
  return (
    <form className="de-fora" noValidate onSubmit={(e) => { e.preventDefault(); convida(); }}>
      <div className="campo"><label htmlFor="cf">Convidar alguém de fora da equipe</label>
        <input id="cf" type="email" inputMode="email" autoCapitalize="none" autoComplete="off" spellCheck={false} placeholder="nome@gmail.com" value={email} aria-invalid={!!erro} aria-describedby={erro ? 'cf-erro' : undefined} onChange={(e) => { setEmail(e.target.value); setErro(''); }} />
        {erro && <p className="erro" id="cf-erro" role="alert">{erro}</p>}</div>
      <div className="lado"><select aria-label="O que a pessoa convidada pode fazer" value={papel} onChange={(e) => setPapel(e.target.value as Papel)}>{PAPEIS.map((p) => <option key={p.id} value={p.id}>{NOMES_PAPEIS[p.id]}</option>)}</select><button type="submit" className="b">Convidar</button></div>
      <div role="status">{feito && <p className="ajuda">{conectado ? `${feito} está na lista de convidados e, ao entrar com essa conta Google, já encontra ${nome}.` : `O convite para ${feito} vale quando a internet voltar.`} O SmartList não manda e-mail.</p>}{recado && <p className="ajuda">{recado}</p>}</div>
      {feito && <button type="button" className="b mini" onClick={() => void mandar()}><Ic n="copia" g={16} />Mandar o link</button>}
      {esperam.length > 0 && <div className="campo"><span className="rotulo">Convidados que ainda não entraram</span><ul className="gente">{esperam.map((c) => <li key={c.id}><span>{c.email}<small>{NOMES_PAPEIS[c[onde][id]!]}</small></span></li>)}</ul></div>}
    </form>
  );
}
const NOMES_PAPEIS: Record<Papel, string> = { editor: 'Inclui e muda itens', baixa: 'Só dá baixa', leitor: 'Só vê' };

function JanGente() {
  const uso = useUso();
  const { abrirJan, atual } = useMesa();
  const espaco = useEspacos().find((e) => e.id === uso.lista.espacoId);
  const { lista } = uso;
  return (
    <Folha titulo={`Compartilhar ${lista.nome}`} aoFechar={() => abrirJan(null)}>
      <p className="ajuda">Escolha quem usa esta lista e o que cada um pode fazer.</p>
      <Gente acessos={lista.papeis} herdado={lista.papeisEspaco} deOnde={espaco?.nome} aoMudar={(uid, p) => { definirPapel(lista, uid, p); if (!p && !lista.papeisEspaco[uid]) uso.avisar(`${nomeDe(atual.membros.get(uid)!)} não vê mais ${lista.nome}`, { rotulo: 'Desfazer', fazer: () => definirPapel({ ...lista, papeis: {} }, uid, lista.papeis[uid] ?? 'leitor') }); }} />
      {espaco && <button type="button" className="link" onClick={() => abrirJan({ qual: 'pasta-gente', pasta: espaco.id })}><Ic n="pasta" g={18} />Compartilhar a pasta {espaco.nome} inteira</button>}
      <ConvidarDeFora para={{ lista }} />
    </Folha>
  );
}

const COPIA = ' (cópia)';
function JanDuplicar() {
  const uso = useUso();
  const { abrirJan, atual } = useMesa();
  const minhas = useListas();
  const conectado = useConectado();
  const { lista } = uso;
  const [nome, setNome] = useState(() => lista.nome.slice(0, NOME_MAXIMO - COPIA.length).trimEnd() + COPIA);
  const [comItens, setComItens] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [indo, setIndo] = useState(false);
  const aqui = useRef(true);
  useEffect(() => { aqui.current = true; return () => { aqui.current = false; }; }, []);
  const saem = atual.eu.organizador ? [] : ativos(lista.campos).filter((c) => c.tipo === 'referencia' && c.listaRef && !minhas.some((l) => l.id === c.listaRef));
  async function duplicar() {
    const falta = erroNoNome(nome, 'da lista');
    if (falta) return setErro(falta);
    if (indo) return;
    setIndo(true);
    const refs = new Map<string, Map<string, Item>>(); // só para o nome dos itens, se a cópia for recusada
    try {
      let itens: Item[] | null = null;
      if (comItens && conectado) {
        const { id: empresaId } = atual.empresa;
        itens = await buscarItens({ empresaId, listaId: lista.id });
        await comPrazo(Promise.all(referenciasDe(lista.campos).map(async (listaId) => { refs.set(listaId, await itensDoAparelho({ empresaId, listaId })); })), 1000);
      }
      if (!aqui.current) return; // fechou a janela: desistiu
      const nova = duplicarLista(lista, nome, itens, (i) => tituloItem(i, lista, refs, new Map(minhas.map((l) => [l.id, l]))));
      abrirJan(null);
      uso.avisar(`${nome.trim()} criada${itens ? ', com tudo por fazer' : ''}`);
      irPara(`/lista/${nova}`);
    } catch (falha) {
      console.error(falha);
      if (aqui.current) { setIndo(false); setErro('Não foi possível duplicar, e nada foi criado. Tente de novo.'); }
    }
  }
  return (
    <Folha titulo={`Duplicar ${lista.nome}`} meio aoFechar={() => abrirJan(null)} pe={<button type="button" className="b cheio" aria-disabled={indo} onClick={() => void duplicar()}>{indo ? 'Duplicando…' : 'Duplicar'}</button>}>
      <div className="blocos form">
        <div className="campo"><label htmlFor="dn">Nome da lista nova</label><input id="dn" value={nome} maxLength={NOME_MAXIMO} onFocus={(e) => e.target.select()} onChange={(e) => { setNome(e.target.value); setErro(null); }} />{erro && <p className="erro" role="alert">{erro}</p>}</div>
        <label className="caixa"><input type="checkbox" checked={comItens && conectado} disabled={!conectado} onChange={(e) => setComItens(e.target.checked)} />Levar os itens, todos por fazer</label>
        {!conectado && <p className="ajuda">Sem internet, os itens não vão: a cópia deste aparelho pode estar incompleta.</p>}
        {saem.map((c) => <p key={c.id} className="ajuda">A coluna {c.nome} não vai: ela vem {c.listaRefNome ? `da lista ${c.listaRefNome}, que` : 'de uma lista que'} não foi liberada para você.</p>)}
        <p className="ajuda">Vai com as mesmas colunas, cores e grupos, na mesma pasta e para as mesmas pessoas.</p>
      </div>
    </Folha>
  );
}
