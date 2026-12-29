// As janelinhas: menu da lista, da coluna, filtrar, agrupar e ordenar, mudar uma célula, baixa em parte.
import { useState, type ReactNode } from 'react';
import { arquivarLista, renomearLista, useEspacos } from '../../dados/listas';
import { definirAviso, ligarAvisos, useEstadoAvisos } from '../../dados/avisos';
import { criarVisao } from '../../dados/visoes';
import { recebeAvisos } from '../../dominio/avisos';
import { configurarCampo, levarCampo, mudarCampos, niveisTodos, removerCampo } from '../../dominio/estrutura';
import { erroNoNome, NOME_MAXIMO } from '../../dominio/nome';
import { situacao } from '../../dominio/item';
import { corDaOpcao } from '../../dominio/opcoes';
import { podeArquivar, podeDuplicar } from '../../dominio/permissao';
import { mostrarQuantidade } from '../../dominio/quantidade';
import type { Campo, Item, Modo } from '../../dominio/tipos';
import { chaveNivel, diaDoCalendario, quantosFiltros, raiaDe, servemDeRaia, servePraFiltrar } from '../../dominio/ver';
import { irPara, useRota } from '../../ui/rota';
import { passarParaPasta, pousarLista } from './pastas';
import { RECADOS } from './recadosAvisos';
import { useConectado } from '../../ui/useConectado';
import { emTexto } from '../lista/textos';
import { useMesa, useUso, type Pop } from './contexto';
import { marcasDoCampo } from './filtros';
import { AcoesDoItem } from './Detalhe';
import { Caixinha, Contador, corDaLista, Cores, EscolherNoCampo, Ic, Icones, uns } from './pecas';
import { larguraDe, larguraValida, lerValor } from './valores';

export function Popups({ pop }: { pop: Pop }) {
  const uso = useUso();
  const { abrirPop, abrirJan, faixa } = useMesa();
  const { lista, ver, setVer, configura } = uso;
  const fechar = () => abrirPop(null);
  const caixa = (titulo: string, x: ReactNode) => <Caixinha key={`${pop.qual} ${'id' in pop ? pop.id : ''} ${'item' in pop ? pop.item : ''}`} de={pop.el} titulo={titulo} aoFechar={fechar}>{x}</Caixinha>;
  /** Faz e fecha. */
  const e = (f: () => void) => () => { fechar(); f(); };
  const filtro = (c: Campo) => {
    const ligadas = ver.so[c.id] ?? [];
    return (
      <div className="escolher">
        {marcasDoCampo(uso, c).map((m) => {
          const tem = ligadas.includes(m.marca);
          return (
            <button type="button" key={m.marca} className={`opcao ${m.cor === undefined ? 'neutra' : `s${m.cor}`}`} aria-pressed={tem} onClick={() => setVer({ ...ver, so: { ...ver.so, [c.id]: tem ? ligadas.filter((x) => x !== m.marca) : [...ligadas, m.marca] } })}>
              {tem && <Ic n="check" g={16} />}{m.nome}<em>{m.quantos || ''}</em>
            </button>
          );
        })}
      </div>
    );
  };

  if (pop.qual === 'acoes') {
    const i = uso.porId.get(pop.item);
    return i && caixa(uso.nome(i), <AcoesDoItem i={i} fechar={fechar} />);
  }
  if (pop.qual === 'filtrar') {
    const campos = uso.todas.filter((c) => c !== uso.oNome && servePraFiltrar(c) && !c.escondido && (c.tipo !== 'texto' || (marcasDoCampo(uso, c).length > 1 && marcasDoCampo(uso, c).length < 13)));
    return caixa('Filtrar', (
      <div className="blocos">
        <p className="ajuda">Toque no que quer ver. O resto some da tela, sem apagar.</p>
        {campos.map((c) => <section key={c.id}><h3>{c.nome}</h3>{filtro(c)}</section>)}
        {campos.length === 0 && <p>Para filtrar, a lista precisa de mais uma coluna, como Tipo ou Prazo.</p>}
        {quantosFiltros(ver) > 0 && <button type="button" className="link" onClick={() => setVer({ ...ver, so: {} })}>Mostrar tudo</button>}
      </div>
    ));
  }

  if (pop.qual === 'organizar') return caixa('Organizar os itens', <Organizar />);
  if (pop.qual === 'visao') return caixa('Guardar como aba', <GuardarVisao aoFechar={fechar} />);

  if (pop.qual === 'coluna') {
    const c = lista.campos.find((x) => x.id === pop.id);
    if (!c) return null;
    const ehNome = c === uso.oNome;
    const chaveC = chaveNivel({ campoId: c.id });
    const niveis = uso.vista.agrupamento.map(chaveNivel);
    const agrupada = niveis.includes(chaveC);
    const ordenar = (desc: boolean) => e(() => setVer({ ...ver, ordem: { campoId: c.id, desc } }));
    const [az, za] = c.tipo === 'quantidade' || c.tipo === 'numero' ? ['Menor primeiro', 'Maior primeiro'] : c.tipo === 'data' ? ['Mais cedo primeiro', 'Mais tarde primeiro'] : c.tipo === 'marcacao' ? ['Marcados primeiro', ''] : c.tipo === 'escolha' ? ['Na ordem das opções', 'Na ordem contrária'] : ['De A a Z', 'De Z a A'];
    const outras = uso.todas.filter((x) => x !== uso.oNome);
    const n = outras.indexOf(c);
    const medir = (d: number) => uso.mudarLista((x) => mudarCampos(x, (k) => (k.id === c.id ? configurarCampo(k, { largura: larguraValida(larguraDe(k, ehNome) + d, ehNome) }) : k)));
    return caixa(`Coluna ${c.nome}`, (
      <div className="blocos menu">
        {configura && <><button type="button" className="forte" onClick={e(() => abrirJan({ qual: 'coluna', lista: lista.id, id: c.id }))}><Ic n="lapis" />{c.tipo === 'escolha' ? 'Editar nome, opções e cores' : c.tipo === 'quantidade' ? 'Editar nome e unidades' : 'Editar coluna'}</button><hr /></>}
        <button type="button" onClick={ordenar(false)}><Ic n="sobe" />{az}</button>
        {za && <button type="button" onClick={ordenar(true)}><Ic n="desce" />{za}</button>}
        {ver.ordem?.campoId === c.id && <button type="button" onClick={e(() => setVer({ ...ver, ordem: null }))}><Ic n="voltaUma" />Parar de ordenar por ela</button>}
        {!ehNome && c.tipo !== 'quantidade' && <button type="button" onClick={e(() => setVer({ ...ver, grupos: agrupada ? niveis.filter((x) => x !== chaveC) : [...niveis, chaveC].slice(-3) }))}><Ic n="grupos" />{agrupada ? 'Parar de agrupar por ela' : 'Agrupar por ela'}</button>}
        {!ehNome && servePraFiltrar(c) && c.tipo !== 'texto' && uso.itens.length > 0 && <section><h3>Mostrar só</h3>{filtro(c)}</section>}
        {configura && !ehNome && PINTAM.includes(c.tipo) && <section><h3>Pintar a linha quando for</h3><Pinta c={c} aoMudar={(pinta) => uso.mudarLista((x) => mudarCampos(x, (k) => (k.id === c.id ? configurarCampo(k, { pinta }) : k)))} /></section>}
        <hr />
        {configura && (faixa === 'notebook' || faixa === 'monitor') && <div className="par"><button type="button" onClick={() => medir(-40)}><Ic n="estreita" />Estreitar</button><button type="button" onClick={() => medir(40)}><Ic n="larga" />Alargar</button></div>}
        {configura && !ehNome && (
          <div className="par">
            <button type="button" disabled={n < 1} onClick={() => uso.mudarLista((x) => levarCampo(x, c.id, outras[n - 1]!.id))}><Ic n="esq" />Esquerda</button>
            <button type="button" disabled={n === outras.length - 1} onClick={() => uso.mudarLista((x) => levarCampo(x, c.id, outras[n + 2]?.id ?? null))}><Ic n="dir" />Direita</button>
          </div>
        )}
        {!ehNome && <button type="button" onClick={e(() => esconder(uso, c))}><Ic n="olhoNao" />{configura ? 'Esconder' : 'Esconder para mim'}</button>}
        {configura && !ehNome && <button type="button" className="perigo" onClick={e(() => uso.mudarLista((x) => removerCampo(x, c.id), `Coluna ${c.nome} apagada`))}><Ic n="lixo" />Apagar coluna</button>}
      </div>
    ));
  }

  if (pop.qual === 'celula') {
    const [c, i] = [lista.campos.find((x) => x.id === pop.id), uso.porId.get(pop.item)];
    if (!c || !i) return null;
    const preenchido = Object.fromEntries(Object.entries(i.valores).map(([k, v]) => [k, emTexto(v)]));
    const valor = c.tipo === 'marcacao' ? (i.valores[c.id] === true ? 'sim' : '') : emTexto(i.valores[c.id]);
    return caixa(c.nome, <><EscolherNoCampo foco c={c} valor={valor} preenchido={preenchido} aoEscolher={(t) => {
      fechar();
      if (!t && c.obrigatorio) return uso.avisar(`${c.nome} não pode ficar vazio.`);
      uso.mudarItem(i, { valores: { [c.id]: lerValor(c, t) } }, ver.modo === 'quadro' ? `${uso.nome(i)}: ${c.nome} mudou` : undefined);
    }} />
      {uso.configura && c.tipo === 'escolha' && <button type="button" className="link editar-ops" onClick={() => { fechar(); abrirJan({ qual: 'coluna', lista: lista.id, id: c.id }); }}><Ic n="pincel" g={17} />Editar opções e cores</button>}</>);
  }
  if (pop.qual === 'baixa') {
    const i = uso.porId.get(pop.item);
    return i ? caixa(`Baixa de ${uso.nome(i)}`, <BaixaEmParte i={i} aoFechar={fechar} />) : null;
  }
  if (pop.qual === 'lista') return caixa(pop.so ? 'Mais opções' : 'Esta lista', <MenuDaLista pop={pop} />);
  return null;
}

export const esconder = (uso: ReturnType<typeof useUso>, c: Campo) => (uso.configura
  ? uso.mudarLista((x) => mudarCampos(x, (k) => (k.id === c.id ? configurarCampo(k, { escondido: true }) : k)), `${c.nome} escondida. Volta em Colunas`)
  : uso.setVer({ ...uso.ver, esconde: [...uso.ver.esconde, c.id] }));

export const PINTAM = ['escolha', 'pessoa', 'marcacao', 'data'];
/** Regra de cor sem montar regra: toque no valor, e a linha pega a cor dele. */
export function Pinta({ c, aoMudar }: { c: Campo; aoMudar: (v: string[]) => void }) {
  const uso = useUso();
  const tem = c.pinta ?? [];
  const opcoes: { id: string; nome: string; cor: number }[] = c.tipo === 'data' ? [{ id: '@atrasado', nome: 'Atrasado', cor: 0 }, { id: '@hoje', nome: 'Hoje', cor: 2 }]
    : c.tipo === 'marcacao' ? [{ id: 'sim', nome: 'Marcado', cor: c.cores?.sim ?? 2 }]
    : uso.opcoes(c).slice(0, 12).map((o) => ({ id: o.id, nome: o.nome, cor: corDaOpcao(c, o.id) }));
  if (opcoes.length === 0) return <p className="ajuda">Crie opções primeiro.</p>;
  return (
    <div className="escolher" role="group" aria-label="Pintar a linha quando for">
      {opcoes.map((o) => <button type="button" key={o.id} className={`opcao s${o.cor}`} aria-pressed={tem.includes(o.id)} onClick={() => aoMudar(tem.includes(o.id) ? tem.filter((x) => x !== o.id) : [...tem, o.id])}><Ic n={tem.includes(o.id) ? 'check' : 'pincel'} g={16} />{o.nome}</button>)}
    </div>
  );
}

function Organizar() {
  const uso = useUso();
  const { ver, setVer, lista, configura } = uso;
  const modo: Modo = ver.modo ?? 'lista';
  const { abrirJan, abrirPop } = useMesa();
  const possiveis = niveisTodos(lista, uso.dados.listasRef).filter(({ nivel }) => nivel.campoId !== uso.oNome?.id || nivel.campoRefId);
  const ligados = uso.vista.agrupamento.map(chaveNivel);
  const raia = raiaDe(lista, ver, uso.oNome?.id);
  const dia = diaDoCalendario(lista, ver);
  const criar = (convite: string) => <><p className="ajuda">{convite}</p>{configura && <button type="button" className="link" onClick={() => { abrirPop(null); abrirJan({ qual: 'coluna', lista: lista.id, id: null }); }}><Ic n="mais" g={18} />Criar coluna</button>}</>;
  const marcar = (id: string, nome: string, tem: boolean, tocar: () => void, antes?: ReactNode) => <button type="button" key={id} className="opcao neutra" aria-pressed={tem} onClick={tocar}>{antes ?? (tem && <Ic n="check" g={16} />)}{nome}</button>;
  const datas = lista.campos.filter((c) => !c.removido && c.tipo === 'data');
  return (
    <div className="blocos">
      {modo === 'quadro' && <section><h3>Cada coluna do quadro é</h3>{raia ? <div className="escolher">{servemDeRaia(lista).filter((c) => c !== uso.oNome).map((c) => marcar(c.id, c.nome, c === raia, () => setVer({ ...ver, raia: c.id })))}</div> : criar('Falta uma coluna de opções, como Situação.')}</section>}
      {modo === 'calendario' && <section><h3>O dia de cada item é</h3>{dia ? <div className="escolher">{datas.map((c) => marcar(c.id, c.nome, c === dia, () => setVer({ ...ver, dia: c.id })))}</div> : criar('Falta uma coluna de data, como Prazo.')}</section>}
      {(modo === 'lista' || modo === 'tabela' || modo === 'galeria') && (
        <section>
          <h3>Juntar os itens por</h3>
          {possiveis.length > 0 ? (
            <div className="escolher">
              {possiveis.map(({ nivel, nome }) => {
                const k = chaveNivel(nivel);
                const n = ligados.indexOf(k);
                return marcar(k, nome, n >= 0, () => setVer({ ...ver, grupos: n >= 0 ? ligados.filter((x) => x !== k) : [...ligados, k].slice(-3) }), n >= 0 && ligados.length > 1 ? <b className="vez">{n + 1}</b> : undefined);
              })}
            </div>
          ) : criar('Falta uma coluna, como Tipo, para juntar por ela.')}
          {ligados.length > 0 && <p className="ajuda">{ligados.length > 1 ? 'Os números dizem qual grupo fica por fora.' : 'Toque em outra para dividir cada grupo.'}</p>}
        </section>
      )}
      <section>
        <h3>Ordem dos itens</h3>
        <div className="escolher">
          {marcar('', 'A que eu arrumar', !ver.ordem, () => setVer({ ...ver, ordem: null }))}
          {uso.todas.filter((c) => !c.escondido).map((c) => { const o = ver.ordem?.campoId === c.id ? ver.ordem : null; return marcar(c.id, c.nome, !!o, () => setVer({ ...ver, ordem: { campoId: c.id, desc: !!o && !o.desc } }), o && <Ic n={o.desc ? 'desce' : 'sobe'} g={16} />); })}
        </div>
        <p className="ajuda">{ver.ordem ? 'Toque de novo para inverter.' : uso.edita ? 'Arraste os itens para mudar o lugar deles.' : ''}</p>
      </section>
      {configura && !uso.visao && <p className="ajuda nota">Grupos e ordem valem para todos que usam a lista.</p>}
    </div>
  );
}

function GuardarVisao({ aoFechar }: { aoFechar: () => void }) {
  const uso = useUso();
  const { ver, configura } = uso;
  const [nome, setNome] = useState('');
  const [equipe, setEquipe] = useState(configura);
  const [erro, setErro] = useState<string | null>(null);
  function guardar() {
    const falta = erroNoNome(nome, 'deste jeito de ver');
    if (falta) return setErro(falta);
    const inteiro = { ...ver, grupos: uso.vista.agrupamento.map(chaveNivel) };
    uso.guardada(criarVisao(uso.base, { nome, equipe, ver: inteiro }), true);
    uso.avisar(`${nome.trim()} virou uma aba da lista${equipe ? ', para todos' : ', só para você'}`);
    aoFechar();
  }
  return (
    <div className="blocos form">
      <div className="campo"><label htmlFor="gv">Nome da aba</label><input id="gv" autoFocus data-foco maxLength={NOME_MAXIMO} placeholder="Ex.: Só picolés" value={nome} aria-invalid={!!erro} onChange={(e) => { setNome(e.target.value); setErro(null); }} onKeyDown={(e) => { if (e.key === 'Enter') guardar(); }} />{erro && <p className="erro" role="alert">{erro}</p>}</div>
      {uso.edita && <label className="caixa"><input type="checkbox" checked={equipe} onChange={(e) => setEquipe(e.target.checked)} />Todos que veem a lista veem esta aba</label>}
      <button type="button" className="b cheio" onClick={guardar}>Guardar</button>
    </div>
  );
}

/** Quanto saiu. Começa em 1, e "Tudo" é outro botão: com pressa, ninguém dá baixa em tudo sem querer. */
export function BaixaEmParte({ i, aoFechar }: { i: Item; aoFechar?: () => void }) {
  const uso = useUso();
  const { restante, concluido } = situacao(i);
  const [n, setN] = useState(Math.min(1000, restante) || 1000);
  if (concluido) return <p className="saida">Tudo já saiu: {mostrarQuantidade(i.baixada)} {uns(i.baixada, i.unidade)}.</p>;
  const max = restante;
  return (
    <div className="saida">
      <p>{restante < 2000 ? 'Falta' : 'Faltam'} <b>{mostrarQuantidade(restante)}</b> {uns(restante, i.unidade)}{i.baixada > 0 && `. Já saíram ${mostrarQuantidade(i.baixada)}`}.</p>
      <div className="lado">
        <Contador rotulo="Quanto saiu agora" valor={Math.min(n, max)} max={max} aoMudar={setN} />
        <button type="button" className="b cheio" onClick={() => { uso.baixar(i, Math.min(n, max)); aoFechar?.(); }}>Saiu {mostrarQuantidade(Math.min(n, max))}</button>
      </div>
      {n < max && <button type="button" className="link" onClick={() => { uso.baixar(i, 'tudo'); aoFechar?.(); }}><Ic n="check" g={18} />Saiu tudo</button>}
    </div>
  );
}

function MenuDaLista({ pop }: { pop: Pop }) {
  const uso = useUso();
  const { abrirPop, abrirJan, atual, listas } = useMesa();
  const espacos = useEspacos();
  const { lista, configura } = uso;
  const { eu } = atual;
  const minha = podeArquivar(lista, eu);
  const [nome, setNome] = useState(lista.nome);
  const [erro, setErro] = useState<string | null>(null);
  const e = (f: () => void) => () => { abrirPop(null); f(); };
  const cor = corDaLista(lista);
  const soAcoes = pop.qual === 'lista' && pop.so === 'acoes';
  const naTela = useRota().split('?')[0] === `/lista/${lista.id}`;
  function renomear() {
    if (nome.trim() === lista.nome) return;
    const falta = erroNoNome(nome, 'da lista');
    if (falta) { setErro(falta); return setNome(lista.nome); }
    renomearLista(lista, nome);
  }
  const espaco = espacos.find((x) => x.id === lista.espacoId);
  const irmas = listas.filter((l) => l.espacoId === lista.espacoId);
  const n = irmas.findIndex((l) => l.id === lista.id);
  const andar = (lado: 'antes' | 'depois') => () => pousarLista(lista, irmas[lado === 'antes' ? n - 1 : n + 1]!, lado, listas, espacos, { atual, avisar: uso.avisar });
  const outras = espacos.filter((x) => !x.arquivado || x.id === lista.espacoId);
  return (
    <div className="blocos menu">
      {!soAcoes && (<>
      {minha && !lista.arquivada && (
        <>
          <div className="campo"><label htmlFor="ln">Nome</label><input id="ln" value={nome} maxLength={NOME_MAXIMO} onChange={(ev) => { setNome(ev.target.value); setErro(null); }} onBlur={renomear} onKeyDown={(ev) => { if (ev.key === 'Enter') { renomear(); abrirPop(null); } }} />{erro && <p className="erro" role="alert">{erro}</p>}</div>
          <div className="campo"><span className="rotulo">Cor</span><Cores cor={cor} aoMudar={(c) => uso.mudarCara({ cor: c })} /></div>
          <div className="campo"><span className="rotulo">Ícone</span><Icones nome={lista.nome} cor={cor} icone={lista.jeito?.icone} aoMudar={(icone) => uso.mudarCara({ icone })} /></div>
        </>
      )}
      {configura && outras.length > 1 && <div className="campo"><label htmlFor="lp">Pasta</label><select id="lp" value={lista.espacoId} onChange={(ev) => { const p = espacos.find((x) => x.id === ev.target.value); if (p) passarParaPasta(lista, p, espacos, { atual, avisar: uso.avisar }); }}>{outras.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></div>}
      {eu.organizador && n >= 0 && irmas.length > 1 && <div className="campo"><span className="rotulo">Lugar no menu e no quadro</span><div className="par"><button type="button" disabled={n === 0} onClick={andar('antes')}><Ic n="sobe" />Subir</button><button type="button" disabled={n === irmas.length - 1} onClick={andar('depois')}><Ic n="desce" />Descer</button></div></div>}
      {configura && <label className="caixa"><input type="checkbox" checked={uso.comBaixa} onChange={(ev) => uso.mudarCara({ semBaixa: ev.target.checked ? null : true })} /><span>Dar baixa nos itens<small>Desligue numa lista só de consulta, como Produtos</small></span></label>}
      <Avisar />
      <hr />
      </>)}
      {soAcoes && <Avisar />}
      {!naTela && <button type="button" className="forte" onClick={e(() => irPara(`/lista/${lista.id}`))}><Ic n="abre" />Abrir a lista inteira</button>}
      {!soAcoes && <>
      <button type="button" onClick={e(() => abrirJan({ qual: 'colunas', lista: lista.id }))}><Ic n="colunas" />Colunas</button>
      <div className="par"><button type="button" onClick={() => abrirPop({ ...pop, qual: 'filtrar', lista: lista.id } as Pop)}><Ic n="funil" />Filtrar</button><button type="button" onClick={() => abrirPop({ ...pop, qual: 'organizar', lista: lista.id } as Pop)}><Ic n="grupos" />Organizar</button></div>
      </>}
      {uso.baixa && naTela && uso.vistos.length > 1 && <button type="button" onClick={e(() => { uso.setSelecao(new Set()); if (uso.ver.modo === 'calendario') uso.setVer({ ...uso.ver, modo: 'lista' }); })}><Ic n="marcacao" />Selecionar vários itens</button>}
      {configura && <button type="button" onClick={e(() => abrirJan({ qual: 'gente', lista: lista.id }))}><Ic n="gente" />Compartilhar</button>}
      {(uso.edita || uso.itens.length > 0) && <button type="button" onClick={e(() => abrirJan({ qual: 'planilha', lista: lista.id }))}><Ic n="tabela" />Planilha: trazer ou baixar</button>}
      {uso.edita && <button type="button" onClick={e(() => irPara(`/lista/${lista.id}/formulario`))}><Ic n="lapis" />Abrir como formulário</button>}
      {podeDuplicar(espaco, eu) && <button type="button" onClick={e(() => abrirJan({ qual: 'duplicar', lista: lista.id }))}><Ic n="copia" />Duplicar</button>}
      {minha && !lista.arquivada && <button type="button" className="perigo" onClick={e(() => { arquivarLista(lista, true); uso.avisar(`${lista.nome} saiu da tela. Ela fica em Arquivadas`, { rotulo: 'Desfazer', fazer: () => arquivarLista(lista, false) }); if (naTela) irPara('/', true); })}><Ic n="caixa" />Arquivar<small>Sai da tela, e dá para trazer de volta</small></button>}
    </div>
  );
}

/** Liga e desliga os avisos desta lista. Some quando o projeto não tem as chaves dos avisos. */
function Avisar() {
  const { lista } = useUso();
  const { atual: { eu } } = useMesa();
  const estado = useEstadoAvisos(), conectado = useConectado();
  if (estado === 'desconfigurado' || estado === 'vendo' || lista.arquivada) return null;
  const recebe = recebeAvisos(lista, eu);
  const ligado = estado === 'ligado';
  async function tocar() {
    if (ligado) return definirAviso(lista, !recebe);
    try { if ((await ligarAvisos()) === 'ligado' && !recebe) definirAviso(lista, true); } catch (erro) { console.error(erro); } // o recado muda sozinho
  }
  return (
    <div className="avisar">
      <label className="caixa"><input type="checkbox" checked={ligado && recebe} disabled={estado === 'pedindo' || estado === 'sem-suporte' || (!ligado && !conectado)} onChange={() => void tocar()} />Me avisar quando alguém mexer</label>
      {!ligado && !conectado ? <p className="ajuda" role="status">Sem internet, não dá para ligar os avisos.</p> : (estado === 'negado' || estado === 'falhou' || estado === 'sem-suporte' || estado === 'pedindo') && <p className="ajuda" role="status">{RECADOS[estado]}</p>}
    </div>
  );
}
