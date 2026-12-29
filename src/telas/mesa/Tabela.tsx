// A lista em tabela: cada célula se muda ali mesmo, e a última linha de cada grupo é para escrever o próximo item.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Grupo } from '../../dominio/agrupamento';
import { configurarCampo, levarCampo, mudarCampos } from '../../dominio/estrutura';
import { situacao } from '../../dominio/item';
import { lerQuantidade, mostrarDinheiro, mostrarNumero, mostrarQuantidade } from '../../dominio/quantidade';
import type { Campo, Item } from '../../dominio/tipos';
import { Baixa, Cabeca, classeDaPintura, emTextos, useSoltar, valoresDoGrupo } from './Cartoes';
import { arrasto, comecarArrasto, pararArrasto, useMesa, useUso } from './contexto';
import { CampoOpcao, Ic, useAbrePop, Valor } from './pecas';
import type { Uso } from './useUso';
import { larguraDe, larguraValida, lerValor, PEDIDA, UNIDADE } from './valores';
import { emTexto } from '../lista/textos';
import { esquecerEscritos, useEscrito } from '../../ui/useEscrito';

const LADO = 76; // a alça de arrastar e o círculo da baixa
const NOME_LIVRE = 460; // numa tela larga o nome para aqui, e as colunas ficam perto dele
const ehOpcao = (c: Campo) => c.tipo === 'escolha' || c.tipo === 'pessoa' || c.tipo === 'referencia';

export function Tabela({ children }: { children?: ReactNode }) {
  const uso = useUso();
  const { abrirJan, abrirPop, pop } = useMesa();
  const abre = useAbrePop();
  const { lista, colunas, oNome, configura } = uso;
  const [puxa, setPuxa] = useState<{ id: string; w: number; x: number; de: number } | null>(null);
  const [alvo, setAlvo] = useState<string | null>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const [ponta, setPonta] = useState('');
  const [cabe, setCabe] = useState(0);
  const largura = (c: Campo) => (puxa?.id === c.id ? puxa.w : larguraDe(c, c === oNome));
  const total = LADO + (oNome ? largura(oNome) : 0) + colunas.reduce((s, c) => s + largura(c), 0) + (configura ? 130 : 16);
  const larguraDoNome = !oNome ? undefined : oNome.largura || puxa?.id === oNome.id ? largura(oNome) : cabe - total + largura(oNome) > NOME_LIVRE ? NOME_LIVRE : undefined;

  const olhar = () => { const e = caixa.current; if (!e) return; setCabe(e.clientWidth); setPonta(`${e.scrollLeft > 2 ? 'andou' : ''} ${e.scrollLeft + e.clientWidth < e.scrollWidth - 2 ? 'tem-mais' : ''} ${e.scrollTop > 2 ? 'desceu' : ''}`); };
  useEffect(() => { olhar(); const o = new ResizeObserver(olhar); o.observe(caixa.current!); return () => o.disconnect(); }, [total]);

  const medir = (id: string, w: number | null) => uso.mudarLista((e) => mudarCampos(e, (c) => (c.id === id ? configurarCampo(c, { largura: w }) : c)));
  /** Puxar a beirada muda a largura; dois cliques voltam à de fábrica. */
  const beirada = (c: Campo) => configura && (
    <span className="beirada" title="Puxe para mudar a largura. Dois cliques voltam ao normal"
      onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); const w = Math.round(e.currentTarget.parentElement!.getBoundingClientRect().width); setPuxa({ id: c.id, w, x: e.clientX, de: w }); }}
      onPointerMove={(e) => { if (puxa?.id === c.id) setPuxa({ ...puxa, w: larguraValida(puxa.de + e.clientX - puxa.x, c === oNome) }); }}
      onPointerUp={() => { if (puxa && puxa.w !== puxa.de) medir(c.id, puxa.w); setPuxa(null); }} onPointerCancel={() => setPuxa(null)} onDoubleClick={() => medir(c.id, null)} />
  );
  const cabeca = (c: Campo) => {
    const ordem = uso.ver.ordem?.campoId === c.id ? uso.ver.ordem : null;
    return (
      <button type="button" className="cab" draggable={configura && c !== oNome} onDragStart={(e) => comecarArrasto(e, { tipo: 'coluna', id: c.id, lista: lista.id })} onDragEnd={() => { pararArrasto(); setAlvo(null); }}
        aria-haspopup="dialog" aria-expanded={pop?.qual === 'coluna' && pop.id === c.id} title={c.ajuda ? `${c.nome}: ${c.ajuda}` : `Opções da coluna ${c.nome}`} onClick={abre({ qual: 'coluna', lista: lista.id, id: c.id } as never)}>
        <Ic n={c.tipo} g={15} /><span>{c.nome}</span>{ordem && <Ic n={ordem.desc ? 'desce' : 'sobe'} g={14} />}<Ic n="seta" g={15} />
      </button>
    );
  };
  const colunaArrastada = () => { const a = arrasto.agora; return a?.tipo === 'coluna' && a.lista === lista.id ? a.id : null; };
  const noCabecalho = (c: Campo | null) => ({
    onDragOver: (e: React.DragEvent) => { if (colunaArrastada()) { e.preventDefault(); setAlvo(c?.id ?? 'fim'); } },
    onDrop: () => { const id = colunaArrastada(); if (id && id !== c?.id) uso.mudarLista((e) => levarCampo(e, id, c?.id ?? null)); setAlvo(null); pararArrasto(); },
  });

  const cheia = colunas.length + 3;
  const desenhar = (g: Grupo, nivel: number): ReactNode[] => {
    const semGrupo = uso.vista.agrupamento.length === 0;
    const aberto = semGrupo || !uso.fechados(g.chave);
    return [
      !semGrupo && <tbody key={g.chave} className={`tg n${nivel}`}><tr><td colSpan={cheia}><Cabeca g={g} nivel={nivel} uso={uso} aberto={aberto} aoVirar={() => uso.virar(g.chave, aberto)} /></td></tr></tbody>,
      ...(aberto ? (g.grupos.length > 0 ? g.grupos.flatMap((s) => desenhar(s, nivel + 1)) : [<Corpo key={`${g.chave} itens`} g={g} uso={uso} semGrupo={semGrupo} />]) : []),
    ];
  };
  const vazia = uso.grupos.length === 0 || uso.vistos.length === 0;
  return (
    <div className={`tabela-cx ${ponta}`}>
      <div className="tabela" ref={caixa} onScroll={() => { olhar(); if (pop) abrirPop(null); }}>
        <table style={{ minWidth: total }}>
          <colgroup><col style={{ width: LADO }} />{/* Sem largura escolhida, o nome fica com o espaço que sobrar. */}{oNome && <col style={{ width: larguraDoNome }} />}{colunas.map((c) => <col key={c.id} style={{ width: largura(c) }} />)}<col style={{ width: larguraDoNome ? undefined : configura ? 130 : 16 }} /></colgroup>
          <thead>
            <tr>
              <th className="cb">{uso.edita && uso.vistos.length > 0 ? <MarcarTodos uso={uso} /> : <span className="so-leitor">Baixa</span>}</th>
              {oNome && <th className="pn">{cabeca(oNome)}{beirada(oNome)}</th>}
              {colunas.map((c) => <th key={c.id} className={alvo === c.id ? 'alvo' : ''} {...noCabecalho(c)}>{cabeca(c)}{beirada(c)}</th>)}
              <th className={`ult ${alvo === 'fim' ? 'alvo' : ''}`} {...noCabecalho(null)}>{configura && <button type="button" className="cab mais-col" onClick={() => abrirJan({ qual: 'coluna', lista: lista.id, id: null })}><Ic n="mais" g={16} />Coluna</button>}</th>
            </tr>
          </thead>
          {/* Sem grupos, a linha de escrever é a mesma antes e depois do primeiro item: o cursor não se perde. */}
          {vazia && uso.vista.agrupamento.length > 0 ? (uso.edita && !uso.busca && <tbody><LinhaNova chave="[]" comeca={{}} rotulo="" primeira={uso.itens.length === 0} /></tbody>) : uso.grupos.flatMap((g) => desenhar(g, 0))}
          <Somas uso={uso} />
        </table>
        {children}
      </div>
    </div>
  );
}

/** Antes de escolher, abre os quadradinhos. Depois, marca ou desmarca todos os que estão na tela. */
function MarcarTodos({ uso }: { uso: Uso }) {
  const { selecao, vistos } = uso;
  if (!selecao) return <button type="button" className="bi varios" aria-label="Selecionar vários itens" title="Selecionar vários itens" onClick={() => uso.setSelecao(new Set())}><Ic n="marcacao" g={17} /></button>;
  const todos = vistos.every((i) => selecao.has(i.id));
  return <input type="checkbox" className="marca-todos" aria-label="Selecionar todos os itens da tela" checked={todos} ref={(e) => { if (e) e.indeterminate = !todos && selecao.size > 0; }} onChange={() => uso.setSelecao(new Set(todos ? [] : vistos.map((i) => i.id)))} />;
}

/** Soma dos números e, quando todos usam a mesma unidade, da quantidade. */
function Somas({ uso }: { uso: Uso }) {
  if (!uso.colunas.some((c) => c.tipo === 'numero') || uso.vistos.length < 2) return null;
  const soma = (c: Campo): string => {
    if (c.tipo === 'numero') { const t = uso.vistos.reduce((s, i) => s + (Number(i.valores[c.id]) || 0), 0); const certo = Math.round(t * 1000) / 1000; return !t ? '' : c.formato === 'dinheiro' ? mostrarDinheiro(certo) : mostrarNumero(certo); }
    const un = new Set(uso.vistos.map((i) => i.unidade));
    return c.tipo === 'quantidade' && un.size === 1 ? `${mostrarQuantidade(uso.vistos.reduce((s, i) => s + situacao(i).restante, 0))} ${[...un][0]}` : '';
  };
  return <tfoot><tr><td className="cb" /><td className="pn">Soma</td>{uso.colunas.map((c) => <td key={c.id} className={c.tipo === 'numero' ? 'nu' : ''}>{soma(c)}</td>)}<td /></tr></tfoot>;
}

function Corpo({ g, uso, semGrupo }: { g: Grupo; uso: Uso; semGrupo: boolean }) {
  const { jan, abrirJan } = useMesa();
  const valores = semGrupo ? {} : valoresDoGrupo(g.chave, uso.lista.campos);
  const solta = useSoltar(uso, g.itens, valores, g.titulo);
  return (
    <tbody className={solta.onde >= 0 ? 'recebe' : ''} {...solta.noGrupo}>
      {g.itens.map((i, n) => {
        const parada = uso.paradas.has(i.id);
        const classe = solta.onde === n ? 'antes' : solta.onde === g.itens.length && n === g.itens.length - 1 ? 'depois' : '';
        return (
          <tr key={i.id} data-item={i.id} inert={parada} className={`${classeDaPintura(uso, i)} ${parada ? 'parada' : ''} ${classe} ${jan?.qual === 'item' && jan.id === i.id ? 'sel' : ''} ${uso.selecao?.has(i.id) ? 'sel' : ''}`} {...solta.noItem(n)}>
            <td className="cb"><span>
              {uso.edita && <span className="alca" draggable title="Arraste para mudar de lugar, de grupo ou de lista" onDragStart={(e) => { const linha = e.currentTarget.closest('tr')!; e.dataTransfer.setDragImage(linha, 24, 20); comecarArrasto(e, { tipo: 'item', item: i, uso }); }} onDragEnd={pararArrasto}><Ic n="alca" g={16} /></span>}
              <Baixa i={i} uso={uso} />
            </span></td>
            <td className="pn"><span>
              {uso.oNome?.tipo === 'texto' && uso.edita ? <Escrever c={uso.oNome} i={i} uso={uso} /> : <button type="button" className="cel" onClick={() => abrirJan({ qual: 'item', lista: uso.lista.id, id: i.id })}><span className="corta">{uso.nome(i)}</span></button>}
              <button type="button" className="abrir" aria-label={`Abrir ${uso.nome(i)}`} title="Abrir: todos os dados e o histórico" onClick={() => abrirJan({ qual: 'item', lista: uso.lista.id, id: i.id })}>Abrir</button>
            </span></td>
            {uso.colunas.map((c) => <td key={c.id} className={c.tipo === 'quantidade' ? 'q' : c.tipo === 'numero' ? 'nu' : ''}><Celula c={c} i={i} uso={uso} /></td>)}
            <td />
          </tr>
        );
      })}
      {uso.edita && valores && !uso.busca && <LinhaNova chave={g.chave} comeca={emTextos(valores)} rotulo={semGrupo ? '' : g.titulo} primeira={semGrupo && uso.itens.length === 0} />}
    </tbody>
  );
}

function Celula({ c, i, uso }: { c: Campo; i: Item; uso: Uso }) {
  const abre = useAbrePop();
  const nome = `${c.nome} em ${uso.nome(i)}`;
  if (c.tipo === 'quantidade') return <Quantia c={c} i={i} uso={uso} />;
  if (c.tipo === 'marcacao') return <label className="marca-cel"><input type="checkbox" disabled={!uso.edita} aria-label={nome} checked={i.valores[c.id] === true} onChange={(e) => uso.mudarItem(i, { valores: { [c.id]: e.target.checked } })} /></label>;
  if (!uso.edita) return <span className="cel"><Valor c={c} i={i} uso={uso} /></span>;
  if (!ehOpcao(c)) return <Escrever c={c} i={i} uso={uso} />;
  const valor = <Valor c={c} i={i} uso={uso} />;
  return <button type="button" className="cel" aria-label={`${nome}: ${uso.texto(i, c) || 'vazio'}`} aria-haspopup="dialog" onClick={abre({ qual: 'celula', lista: uso.lista.id, id: c.id, item: i.id } as never)}>{uso.texto(i, c) ? valor : <span className="vaga">Escolher</span>}</button>;
}

/** Mostra o valor e vira campo de escrever ao tocar. Grava ao sair; Esc desiste. */
function Escrever({ c, i, uso }: { c: Campo; i: Item; uso: Uso }) {
  const [t, setT] = useState<string | null>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const [volta, setVolta] = useState(false);
  useEffect(() => { if (volta) { botao.current?.focus(); setVolta(false); } }, [volta]);
  const ehNome = c === uso.oNome;
  const mostra = ehNome ? uso.nome(i) : uso.texto(i, c);
  function gravar(novo: string) {
    if (novo.trim() === emTexto(i.valores[c.id]).trim()) return;
    try {
      const valor = lerValor(c, novo);
      if (valor === null && (ehNome || c.obrigatorio)) return uso.avisar(`${c.nome} não pode ficar vazio.`);
      uso.mudarItem(i, { valores: { [c.id]: valor } });
    } catch (erro) { uso.avisar(`Não foi salvo. ${(erro as Error).message}`); }
  }
  if (t === null) {
    return <button type="button" ref={botao} className="cel" aria-label={`${c.nome}${ehNome ? '' : ` em ${uso.nome(i)}`}: ${mostra || 'vazio'}. Mudar`} title={mostra.length > 22 ? mostra : undefined} onClick={() => setT(emTexto(i.valores[c.id]))}>
      {c.tipo === 'data' ? <Valor c={c} i={i} uso={uso} /> : <span className="corta">{mostra}</span>}{!mostra && <span className="vaga">{c.tipo === 'data' ? 'Pôr data' : 'Escrever'}</span>}
    </button>;
  }
  return (
    <input autoFocus className="na-celula" type={c.tipo === 'data' ? 'date' : 'text'} max="9999-12-31" inputMode={c.tipo === 'numero' ? 'decimal' : undefined} aria-label={ehNome ? c.nome : `${c.nome} em ${uso.nome(i)}`}
      defaultValue={t} onFocus={(e) => { if (c.tipo === 'data') { try { e.currentTarget.showPicker(); } catch { /* nem todo navegador deixa */ } } }}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); setVolta(true); } if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.value = t; e.currentTarget.blur(); setVolta(true); } }}
      onBlur={(e) => { if (e.target.value !== t) gravar(e.target.value); setT(null); }} />
  );
}

function Quantia({ c, i, uso }: { c: Campo; i: Item; uso: Uso }) {
  const abre = useAbrePop();
  const [t, setT] = useState<string | null>(null);
  const { restante } = situacao(i);
  const nome = uso.nome(i);
  const unidades = [...new Set([...uso.lista.unidades, i.unidade])].filter(Boolean);
  const comecou = i.baixada > 0;
  return (
    <span className="quantia">
      {!uso.edita ? <span className="cel n">{mostrarQuantidade(i.pedida)}</span> : t === null
        ? <button type="button" className="cel n" aria-label={`${c.nome} de ${nome}: ${mostrarQuantidade(i.pedida)}. Mudar`} onClick={() => setT(mostrarQuantidade(i.pedida))}>{mostrarQuantidade(i.pedida)}</button>
        : <input autoFocus className="na-celula n" inputMode="decimal" aria-label={`${c.nome} de ${nome}`} defaultValue={t} onFocus={(e) => e.target.select()}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.value = t; e.currentTarget.blur(); } }}
          onBlur={(e) => { const v = lerQuantidade(e.target.value); if (v === null) uso.avisar('Não foi salvo. Digite um número, como 2 ou 2,5.'); else if (v !== i.pedida) uso.mudarItem(i, { pedida: v }); setT(null); }} />}
      {uso.edita && unidades.length > 0
        ? <select aria-label={`Unidade de ${nome}`} value={i.unidade} onChange={(e) => uso.mudarItem(i, { unidade: e.target.value })}>{unidades.map((u) => <option key={u}>{u}</option>)}{!i.unidade && <option value="">–</option>}</select>
        : <span className="un">{i.unidade}</span>}
      {restante <= 0 ? null : uso.baixa && uso.comBaixa ? (
        <button type="button" className={`saiu ${comecou ? '' : 'nada'}`} title="Dar baixa em uma parte" onClick={abre({ qual: 'baixa', lista: uso.lista.id, item: i.id } as never)}>
          {comecou ? <><span className="tira"><i style={{ width: `${Math.min(100, 100 * i.baixada / i.pedida)}%` }} /></span>{restante < 2000 ? 'falta' : 'faltam'} {mostrarQuantidade(restante)}</> : 'Baixa em parte'}
        </button>
      ) : comecou && <span className="saiu">faltam {mostrarQuantidade(restante)}</span>}
    </span>
  );
}

/** A última linha: escreva e aperte Enter. O cursor fica para o próximo. Colar várias linhas inclui todas. */
function LinhaNova({ chave: k, comeca, rotulo, primeira = false }: { chave: string; comeca: Record<string, string>; rotulo: string; primeira?: boolean }) {
  const uso = useUso();
  const { abrirJan, atual } = useMesa();
  const { oNome, colunas, lista } = uso;
  const meu = `${atual.eu.uid} linha ${lista.id} ${k}`;
  const [v, setV] = useEscrito<Record<string, string>>(meu, {});
  const [erros, setErros] = useState<Record<string, string>>({});
  const entrada = useRef<HTMLInputElement>(null);
  const abrirJanela = () => abrirJan({ qual: 'item', lista: lista.id, id: null, comeca });
  // Com grupos, o primeiro item cria o grupo dele e esta linha dá lugar à do grupo: o que já se escrevia vai junto.
  const { rascunho } = uso;
  const escrito = useRef(v); escrito.current = v;
  useLayoutEffect(() => { const e = entrada.current; return () => { if (k === '[]' && e && e === document.activeElement) { rascunho.current = { lista: lista.id, v: escrito.current }; } }; }, [k, lista.id, rascunho]);
  useEffect(() => {
    const r = rascunho.current; if (!r || k === '[]') return;
    rascunho.current = null;
    if (r.lista === lista.id) { esquecerEscritos(`${atual.eu.uid} linha ${lista.id} []`); setV(r.v); entrada.current?.focus(); }
  }, [k, lista.id, rascunho]);
  if (oNome?.tipo !== 'texto') return <tr className="nova"><td className="cb" /><td className="pn" colSpan={colunas.length + 2}><button type="button" className="cel acao" onClick={abrirJanela}><Ic n="mais" g={17} />{rotulo ? `Novo em ${rotulo}` : 'Novo item'}</button></td></tr>;
  const viva = !!v[oNome.id]?.trim();
  const textos = viva ? { ...uso.jaVeio(), ...comeca, ...uso.entender(v) } : {};
  const por = (id: string, t: string) => { setV((x) => ({ ...(id === PEDIDA || id === UNIDADE ? uso.entender(x) : x), [id]: t })); setErros(({ [id]: _, ...resto }) => resto); };
  function incluir() {
    if (!viva) return entrada.current?.focus();
    const faltam = uso.incluirEscrito({ ...comeca, ...v });
    if (!faltam) { setV({}); setErros({}); return entrada.current?.focus(); }
    // Falta algo que não tem coluna nesta tela: a janela tem todos os campos.
    const naLinha = [PEDIDA, oNome!.id, ...colunas.map((c) => c.id)];
    if (Object.keys(faltam).some((id) => !naLinha.includes(id))) { abrirJan({ qual: 'item', lista: lista.id, id: null, comeca: { ...comeca, ...v } }); setV({}); } else setErros(faltam);
  }
  const enter = (e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); incluir(); } if (e.key === 'Escape') { setV({}); setErros({}); } };
  const convite = primeira ? 'Escreva o primeiro item' : rotulo ? `Novo em ${rotulo}` : 'Novo item';
  return (
    <tr key={k} className={`nova ${viva ? 'viva' : ''}`}>
      <td className="cb"><span><Ic n="mais" g={17} /></span></td>
      <td className="pn"><span>
        <input ref={entrada} autoFocus={primeira} className="na-celula" aria-label={convite} placeholder={convite} value={v[oNome.id] ?? ''} aria-invalid={!!erros[oNome.id]} onChange={(e) => por(oNome.id, e.target.value)}
          onPaste={(e) => { if (uso.colarVarios(e, comeca)) setV({}); }} onKeyDown={enter} />
      </span></td>
      {colunas.map((c) => {
        if (!viva) return <td key={c.id} />;
        const erro = erros[c.tipo === 'quantidade' ? PEDIDA : c.id];
        const aviso = erro && <small className="erro" role="alert">{erro}</small>;
        if (c.tipo === 'quantidade') return (
          <td key={c.id} className="q"><span className="quantia">
            <input className="na-celula n" inputMode="decimal" aria-label={`${c.nome} do novo item`} value={textos[PEDIDA]} aria-invalid={!!erro} onFocus={(e) => e.target.select()} onChange={(e) => por(PEDIDA, e.target.value)} onKeyDown={enter} />
            {lista.unidades.length > 0 && <select aria-label="Unidade do novo item" value={textos[UNIDADE]} onChange={(e) => por(UNIDADE, e.target.value)}>{lista.unidades.map((u) => <option key={u}>{u}</option>)}</select>}
          </span>{aviso}</td>
        );
        if (ehOpcao(c)) return <td key={c.id}><CampoOpcao c={c} valor={textos[c.id] ?? ''} preenchido={textos} aoEscolher={(t) => por(c.id, t)} />{aviso}</td>;
        if (c.tipo === 'marcacao') return <td key={c.id}><label className="marca-cel"><input type="checkbox" aria-label={`${c.nome} do novo item`} checked={textos[c.id] === 'sim'} onChange={(e) => por(c.id, e.target.checked ? 'sim' : '')} /></label></td>;
        return <td key={c.id}><input type={c.tipo === 'data' ? 'date' : 'text'} inputMode={c.tipo === 'numero' ? 'decimal' : undefined} className="na-celula" aria-label={`${c.nome} do novo item`} placeholder={c.nome} value={textos[c.id] ?? ''} aria-invalid={!!erro} onChange={(e) => por(c.id, e.target.value)} onKeyDown={enter} />{aviso}</td>;
      })}
      <td>{viva && <button type="button" className="b cheio mini" onClick={incluir}>Incluir</button>}</td>
    </tr>
  );
}
