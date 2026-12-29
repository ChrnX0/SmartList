// O item em cartão: o mesmo no quadro com todas as listas, na lista do celular, no quadro por situação e na galeria.
import { useState, type CSSProperties, type DragEvent, type ReactNode } from 'react';
import type { Grupo } from '../../dominio/agrupamento';
import { campoPrazo, etapasDe, notaDe, prazoDe } from '../../dominio/dia';
import { situacao } from '../../dominio/item';
import { corDaOpcao } from '../../dominio/opcoes';
import { mostrarQuantidade } from '../../dominio/quantidade';
import type { Campo, Item, Valor } from '../../dominio/tipos';
import { raiaDe } from '../../dominio/ver';
import { arrasto, comecarArrasto, pararArrasto, useMesa, useUso } from './contexto';
import { contarItens, dataBr, Ic, Marca, Pessoa, Selo, uns, useAbrePop, Valor as MostrarValor } from './pecas';
import { Estrela } from './Detalhe';
import type { Uso } from './useUso';
import { chave } from './valores';
import { useEscrito } from '../../ui/useEscrito';

/** O círculo da baixa. O anel mostra quanto já saiu. */
export function Baixa({ i, uso, feito = false }: { i: Item; uso: Uso; feito?: boolean }) {
  const nome = uso.nome(i);
  const pronto = feito || uso.paradas.has(i.id);
  const parte = uso.lista.temQuantidade ? Math.min(1, i.baixada / i.pedida) : 0;
  const pode = feito ? uso.edita : uso.baixa;
  if (!uso.comBaixa && !uso.selecao) return null;
  if (uso.selecao) {
    const tem = uso.selecao.has(i.id);
    return <button type="button" className={`baixa marcar ${tem ? 'feita' : ''}`} role="checkbox" aria-checked={tem} aria-label={`Selecionar ${nome}`} onClick={() => uso.selecionar(i.id)}><span><Ic n="check" g={15} /></span></button>;
  }
  return (
    <button type="button" className={`baixa ${pronto ? 'feita' : ''}`} disabled={!pode} aria-label={feito ? `Voltar ${nome} para a lista` : `Dar baixa em ${nome}`} title={!pode ? undefined : feito ? 'Voltar para a lista' : 'Dar baixa'}
      onClick={() => (feito ? uso.voltar(i) : uso.baixar(i, 'tudo'))}>
      <span style={{ '--p': `${parte * 360}deg` } as CSSProperties}><Ic n="check" g={15} /></span>
    </button>
  );
}

/** "6 caixas A"; depois da primeira baixa, "faltam 4 de 6 caixas A". Tocar dá baixa em uma parte. */
export function Quanto({ i, uso }: { i: Item; uso: Uso }) {
  const abre = useAbrePop();
  const { restante } = situacao(i);
  const comecou = i.baixada > 0;
  const texto = <>{comecou && (restante < 2000 ? 'falta ' : 'faltam ')}<b>{mostrarQuantidade(restante)}</b>{comecou && ` de ${mostrarQuantidade(i.pedida)}`} {uns(comecou ? i.pedida : restante, i.unidade)}</>;
  if (!uso.baixa || !uso.comBaixa) return <span className="quanto">{texto}</span>;
  return <button type="button" className="quanto" title="Dar baixa em uma parte" onClick={abre({ qual: 'baixa', lista: uso.lista.id, item: i.id } as never)}>{texto}<span className="so-leitor">. Dar baixa em uma parte de {uso.nome(i)}</span></button>;
}

/** Onde um item arrastado cai, entre os cartões de um grupo. */
export function useSoltar(uso: Uso, itens: Item[], valores: Record<string, Valor> | null, titulo: string) {
  const [onde, setOnde] = useState<number | null>(null);
  const sobre = (e: DragEvent, n: number) => {
    const a = arrasto.agora;
    if (a?.tipo !== 'item' || !uso.edita || (a.uso.lista.id === uso.lista.id && !valores)) return;
    e.preventDefault();
    e.stopPropagation();
    if (onde !== n) setOnde(n);
  };
  return {
    onde: onde === null ? -1 : onde,
    /** Num cartão: acima ou abaixo do meio. */
    noItem: (n: number, deitado = false) => ({
      onDragOver: (e: DragEvent) => { const r = e.currentTarget.getBoundingClientRect(); sobre(e, (deitado ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2) ? n + 1 : n); },
    }),
    noGrupo: {
      onDragOver: (e: DragEvent) => sobre(e, onde ?? itens.length),
      onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOnde(null); },
      onDrop: (e: DragEvent) => {
        const a = arrasto.agora;
        const n = onde ?? itens.length;
        setOnde(null);
        if (a?.tipo !== 'item' || !uso.edita) return;
        e.preventDefault();
        e.stopPropagation();
        pararArrasto();
        if (a.uso.lista.id !== uso.lista.id) return uso.receber(a.uso, a.item, valores ?? {}, itens[n - 1], itens[n]);
        if (valores) uso.porEntre(a.item, itens[n - 1], itens[n], valores, `${uso.nome(a.item)} foi para ${titulo}`);
      },
    },
  };
}

/** Os valores que põem um item neste grupo. Nulo se algum não dá para preencher daqui, como o Tipo que vem de outra lista. */
export function valoresDoGrupo(chaveDoGrupo: string, campos: Campo[]): Record<string, Valor> | null {
  const valores: Record<string, Valor> = {};
  for (const [campoId, campoRefId, valor] of JSON.parse(chaveDoGrupo) as [string, string, string | null][]) {
    const tipo = campos.find((c) => c.id === campoId)?.tipo;
    if (campoRefId || !tipo) return null;
    valores[campoId] = valor === null ? null : tipo === 'marcacao' ? true : tipo === 'numero' ? Number(valor) : valor;
  }
  return valores;
}
/** Os mesmos, como a pessoa escreveria: para começar um item novo. */
export const emTextos = (v: Record<string, Valor>): Record<string, string> =>
  Object.fromEntries(Object.entries(v).flatMap(([k, x]) => (x === null ? [] : [[k, x === true ? 'sim' : typeof x === 'number' ? String(x).replace('.', ',') : String(x)]])));

/** O que diz a que valor o grupo pertence: selo, pessoa ou texto. */
export function TituloDoGrupo({ g, nivel, uso }: { g: Grupo; nivel: number; uso: Uso }) {
  const n = uso.vista.agrupamento[nivel]!;
  const daqui = uso.lista.campos.find((c) => c.id === n.campoId);
  const campo = n.campoRefId ? uso.dados.listasRef.get(daqui?.listaRef ?? '')?.campos.find((c) => c.id === n.campoRefId) : daqui;
  const valor = (JSON.parse(g.chave) as [string, string, string | null][]).at(-1)![2];
  if (valor === null) return <b className="sem">{g.titulo}</b>;
  if (campo?.tipo === 'escolha') return <Selo cor={corDaOpcao(campo, g.titulo)}>{g.titulo}</Selo>;
  if (campo?.tipo === 'pessoa') return <Pessoa m={uso.quem(valor)} />;
  return <b>{campo?.tipo === 'data' ? dataBr(valor) : g.titulo}</b>;
}
export function Cabeca({ g, nivel, uso, aberto, aoVirar }: { g: Grupo; nivel: number; uso: Uso; aberto: boolean; aoVirar: () => void }) {
  return <button type="button" className={`grupo n${nivel}`} aria-expanded={aberto} onClick={aoVirar}><Ic n="seta" g={18} /><TituloDoGrupo g={g} nivel={nivel} uso={uso} /><span className="conta">{contarItens(g.total)}</span></button>;
}

export const classeDaPintura = (uso: Pick<Uso, 'pinta'>, i: Item): string => {
  const p = uso.pinta(i);
  if (!p) return '';
  const cor = p.campo.tipo === 'data' ? (p.valor === '@atrasado' ? 0 : 2) : p.campo.tipo === 'marcacao' ? p.campo.cores?.sim ?? 2 : corDaOpcao(p.campo, p.valor);
  return `pintada s${cor}`;
};

/** `raia`: no quadro, o campo que o botão "Mover" muda, para quem não pode ou não quer arrastar. */
export function Cartao({ i, uso, colunas, raia, rotulos = false, vaga, classe = '', origem = false, semSol = false }: {
  i: Item; uso: Uso; colunas: Campo[]; raia?: Campo; rotulos?: boolean;
  /** Numa visão que junta listas: diz de qual ele é. */
  origem?: boolean;
  /** No Meu Dia todos estão no dia: não precisa dizer. */
  semSol?: boolean; vaga?: { onDragOver: (e: DragEvent) => void }; classe?: string;
}) {
  const { abrirJan, jan } = useMesa();
  const abre = useAbrePop();
  const parada = uso.paradas.get(i.id);
  const pinta = origem ? uso.pinta(i)?.campo : undefined; // fora da lista, a cor vem com o motivo escrito
  const comValor = (pinta && !colunas.includes(pinta) ? [...colunas, pinta] : colunas).filter((c) => c.tipo !== 'quantidade' && uso.texto(i, c) && i.valores[c.id] !== false);
  const aberto = jan?.qual === 'item' && jan.id === i.id;
  const etapas = etapasDe(i);
  const prazo = uso.comBaixa ? campoPrazo(uso.lista) : undefined;
  const dia = prazoDe(i, uso.lista);
  const extras = [
    etapas.length > 0 && <span key="e" className="extra" title="Etapas"><Ic n="etapas" g={15} />{etapas.filter((e) => e.feita).length} de {etapas.length}<span className="so-leitor"> etapas feitas</span></span>,
    notaDe(i) && <span key="n" className="extra" title="Tem anotação"><Ic n="nota" g={15} /><span className="so-leitor">Tem anotação</span></span>,
    !semSol && uso.noDia(i) && <span key="d" className="extra sol" title="No Meu Dia"><Ic n="sol" g={15} /><span className="so-leitor">No Meu Dia</span></span>,
  ].filter(Boolean);
  const menu = abre({ qual: 'acoes', lista: uso.lista.id, item: i.id } as never);
  return (
    <li className={`cartao ${uso.comBaixa || uso.selecao ? '' : 'sem-baixa'} ${origem ? classeDaPintura(uso, i).replace('pintada', 'filete') : classeDaPintura(uso, i)} ${parada ? 'parada' : ''} ${aberto ? 'sel' : ''} ${classe}`} {...vaga} data-item={i.id} inert={!!parada} style={{ height: parada?.altura }}
      draggable={uso.edita && !parada} onDragStart={(e) => comecarArrasto(e, { tipo: 'item', item: i, uso })} onDragEnd={pararArrasto}
      onContextMenu={(e) => { const b = e.currentTarget.querySelector<HTMLElement>('.acoes'); if (b && !(e.target as Element).closest('a, input')) { e.preventDefault(); menu({ currentTarget: b }); } }}>
      <Baixa i={i} uso={uso} />
      <div className="corpo-cartao">
        <button type="button" className="nome" onClick={() => abrirJan({ qual: 'item', lista: uso.lista.id, id: i.id })}>{uso.nome(i)}</button>
        {(comValor.length > 0 || uso.quantidade || extras.length > 0 || origem) && (
          <div className={rotulos ? 'fichas' : 'vals'}>
            {origem && <span className="origem"><Marca lista={uso.lista} g={17} />{uso.lista.nome}</span>}
            {uso.quantidade && (rotulos ? <p><small>{uso.quantidade.nome}</small><Quanto i={i} uso={uso} /></p> : <Quanto i={i} uso={uso} />)}
            {comValor.map((c) => (rotulos && c.tipo !== 'marcacao' ? <p key={c.id}><small>{c.nome}</small><MostrarValor c={c} i={i} uso={uso} /></p> : c === prazo && dia ? <span key={c.id} className={`prazo ${dia < uso.hoje ? 'passou' : dia === uso.hoje ? 'hoje' : ''}`} title={c.nome}><Ic n="data" g={15} />{dia === uso.hoje ? 'Hoje' : dataBr(dia)}</span> : <MostrarValor key={c.id} c={c} i={i} uso={uso} comNome />))}
            {extras}
          </div>
        )}
      </div>
      {raia && uso.edita && <button type="button" className="icone peq mover" aria-label={`Mover ${uso.nome(i)}: mudar ${raia.nome}`} title={`Mudar ${raia.nome}`} onClick={abre({ qual: 'celula', lista: uso.lista.id, id: raia.id, item: i.id } as never)}><Ic n="dir" g={18} /></button>}
      {!uso.selecao && <button type="button" className="icone peq acoes" aria-haspopup="dialog" aria-label={`Ações de ${uso.nome(i)}`} title="Mais ações" onClick={menu}><Ic n="pontos" g={18} /></button>}
      <Estrela i={i} uso={uso} />
    </li>
  );
}

/** Um grupo de cartões que recebe o que for arrastado. */
function Monte({ itens, uso, valores, titulo, colunas, raia, galeria = false, fim }: { itens: Item[]; uso: Uso; valores: Record<string, Valor> | null; titulo: string; colunas: Campo[]; raia?: Campo; galeria?: boolean; fim?: ReactNode }) {
  const solta = useSoltar(uso, itens, valores, titulo);
  return (
    <ul className={`${galeria ? 'galeria' : 'cartoes'} ${solta.onde >= 0 ? 'recebe' : ''}`} {...solta.noGrupo}>
      {itens.map((i, n) => (
        <Cartao key={i.id} i={i} uso={uso} colunas={colunas} raia={raia} rotulos={galeria} vaga={solta.noItem(n, galeria)} classe={solta.onde === n ? 'antes' : solta.onde === itens.length && n === itens.length - 1 ? 'depois' : ''} />
      ))}
      {fim}
    </ul>
  );
}

/** Os grupos, um embaixo do outro, com os itens em cartões. `quadro`: coluna estreita do quadro geral, que já tem onde incluir. */
export function Linhas({ quadro = false, galeria = false }: { quadro?: boolean; galeria?: boolean }) {
  const uso = useUso();
  const { abrirJan } = useMesa();
  const [fechados, virar] = [uso.fechados, uso.virar];
  const agrupados = new Set(uso.vista.agrupamento.filter((n) => !n.campoRefId).map((n) => n.campoId));
  const colunas = uso.colunas.filter((c) => !agrupados.has(c.id));
  const desenhar = (g: Grupo, nivel: number): ReactNode => {
    const semGrupo = uso.vista.agrupamento.length === 0;
    const aberto = semGrupo || !fechados(g.chave);
    const valores = semGrupo ? {} : valoresDoGrupo(g.chave, uso.lista.campos);
    const onde = g.titulo;
    return (
      <section key={g.chave} className={`g${nivel}`}>
        {!semGrupo && <Cabeca g={g} nivel={nivel} uso={uso} aberto={aberto} aoVirar={() => virar(g.chave, aberto)} />}
        {aberto && (g.grupos.length > 0 ? g.grupos.map((s) => desenhar(s, nivel + 1)) : (
          <Monte itens={g.itens} uso={uso} valores={valores} titulo={onde} colunas={colunas} galeria={galeria}
            fim={!quadro && uso.edita && valores && (galeria || !semGrupo) && !uso.busca && <li className="incluir"><button type="button" onClick={() => abrirJan({ qual: 'item', lista: uso.lista.id, id: null, comeca: emTextos(valores) })}><Ic n="mais" />{semGrupo ? 'Novo item' : `Novo em ${onde}`}</button></li>} />
        ))}
      </section>
    );
  };
  return <div className="linhas">{uso.grupos.map((g) => desenhar(g, 0))}</div>;
}

/** A mesma lista em quadro: uma coluna para cada opção. Arrastar o cartão muda o valor dele. */
export function Raias() {
  const uso = useUso();
  const { abrirJan } = useMesa();
  const [nova, setNova] = useState<string | null>(null);
  const raia = raiaDe(uso.lista, uso.ver, uso.oNome?.id);
  if (!raia) {
    return (
      <div className="convite">
        <Ic n="quadro" g={28} /><h2>O quadro separa os itens por um campo de opções</h2><p>Esta lista ainda não tem nenhum. Com Situação, você arrasta de A fazer para Fazendo.</p>
        {uso.configura ? (
          <div className="lado">
            <button type="button" className="b cheio" onClick={() => uso.criarSituacao()}><Ic n="mais" />Criar a coluna Situação</button>
            <button type="button" className="b" onClick={() => abrirJan({ qual: 'coluna', lista: uso.lista.id, id: null })}>Criar outra coluna</button>
          </div>
        ) : <p>Só quem organiza a empresa cria colunas.</p>}
      </div>
    );
  }
  const colunas = uso.colunas.filter((c) => c !== raia);
  const valorDe = (i: Item) => { const v = i.valores[raia.id]; return v === null || v === undefined || v === false ? '' : v === true ? 'sim' : String(v); };
  const usadas = new Set(uso.vistos.map(valorDe));
  const opcoes = uso.opcoes(raia);
  // Pessoa e item de outra lista podem ser muitos: só os que têm item, mais a equipe se for pequena.
  const mostra = raia.tipo === 'escolha' || raia.tipo === 'marcacao' || (raia.tipo === 'pessoa' && opcoes.length <= 8) ? opcoes : opcoes.filter((o) => usadas.has(o.id));
  const perdidas = [...usadas].filter((v) => v && !mostra.some((o) => o.id === v)).map((v) => ({ id: v, nome: uso.texto({ valores: { [raia.id]: v } }, raia) || 'Não existe mais', cor: undefined }));
  const sem = raia.tipo === 'marcacao' || usadas.has('') || mostra.length === 0;
  const raias = [...(sem ? [{ id: '', nome: `Sem ${raia.nome}`, cor: undefined }] : []), ...mostra, ...perdidas];
  function pronta() {
    const t = nova?.trim();
    if (t && !opcoes.some((o) => chave(o.nome) === chave(t))) uso.criarOpcao(raia!, t);
    setNova(null);
  }
  return (
    <div className="raias" role="region" aria-label={`Quadro por ${raia.nome}`} tabIndex={0}>
      {raias.map((o) => {
        const dela = uso.vistos.filter((i) => valorDe(i) === o.id);
        const valor: Record<string, Valor> = { [raia.id]: o.id === '' ? null : raia.tipo === 'marcacao' ? true : o.id };
        return (
          <section key={o.id} className={`raia ${o.cor === undefined ? '' : `s${o.cor}`}`} aria-label={o.nome}>
            <h2>{raia.tipo === 'pessoa' && o.id ? <Pessoa m={uso.quem(o.id)} /> : o.cor === undefined ? <b>{o.nome}</b> : <Selo cor={o.cor}>{o.nome}</Selo>}<span className="conta">{dela.length || ''}</span></h2>
            {uso.edita && <NovoAqui valores={valor} rotulo={`Novo em ${o.nome}`} />}
            <Monte itens={dela} uso={uso} valores={valor} titulo={o.nome} colunas={colunas} raia={raia} />
          </section>
        );
      })}
      {raia.tipo === 'escolha' && uso.configura && (nova === null
        ? <button type="button" className="mais-lista so-mais" aria-label="Nova coluna no quadro" title="Nova coluna no quadro" onClick={() => setNova('')}><Ic n="mais" /></button>
        : <span className="raia criar"><input autoFocus aria-label={`Nova opção em ${raia.nome}`} placeholder={`Nova opção em ${raia.nome}`} value={nova} onChange={(e) => setNova(e.target.value)} onBlur={pronta}
          onKeyDown={(e) => { if (e.key === 'Enter') pronta(); if (e.key === 'Escape') setNova(null); }} /></span>)}
    </div>
  );
}

/** Escreva e aperte Enter. Se a lista exige outro campo, a janela abre com o que já foi escrito. */
export function NovoAqui({ valores, rotulo }: { valores: Record<string, Valor>; rotulo: string }) {
  const uso = useUso();
  const { abrirJan, atual } = useMesa();
  const [t, setT] = useEscrito(`${atual.eu.uid} raia ${uso.lista.id} ${JSON.stringify(valores)}`, '');
  const nome = uso.oNome;
  if (nome?.tipo !== 'texto') return <button type="button" className="nr" onClick={() => abrirJan({ qual: 'item', lista: uso.lista.id, id: null, comeca: emTextos(valores) })}><Ic n="mais" g={18} />Novo item</button>;
  function incluir() {
    if (!t.trim()) return;
    if (uso.incluirEscrito({ ...emTextos(valores), [nome!.id]: t })) abrirJan({ qual: 'item', lista: uso.lista.id, id: null, comeca: { ...emTextos(valores), [nome!.id]: t } });
    setT('');
  }
  return (
    <label className="nr"><Ic n="mais" g={18} />
      <input aria-label={rotulo} placeholder="Novo item" value={t} onChange={(e) => setT(e.target.value)} onPaste={(e) => { if (uso.colarVarios(e, emTextos(valores))) setT(''); }} onKeyDown={(e) => { if (e.key === 'Enter') incluir(); if (e.key === 'Escape') setT(''); }} />
      {t.trim() && <button type="button" className="b cheio mini" onClick={incluir}>Incluir</button>}
    </label>
  );
}
