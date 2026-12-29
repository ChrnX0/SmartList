// As peças que se repetem na mesa: ícone, selo, janela, janelinha, escolher tocando, contador.
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { lerQuantidade, MAXIMO_MILESIMOS, mostrarQuantidade } from '../../dominio/quantidade';
import type { Campo, Item, Membro } from '../../dominio/tipos';
import { corDaOpcao } from '../../dominio/opcoes';
import { levarAvisos } from '../../ui/Aviso';
import { segurarSaida } from '../../ui/rota';
import { Foto } from '../../ui/Foto';
import { SEM_PESSOA } from '../lista/textos';
import { useMesa, useUso, type Pop } from './contexto';
import { TRACOS, type NomeIcone } from './tracos';
import type { Opcao, Uso } from './useUso';
import { chave, MESES } from './valores';

export const Ic = ({ n, g = 20 }: { n: NomeIcone; g?: number }) => <svg className="ic" width={g} height={g} viewBox="0 0 24 24" aria-hidden="true"><path d={TRACOS[n]} /></svg>;

const letra = (t: string) => ([...new Intl.Segmenter('pt-BR').segment(t.trim() || '?')][0]?.segment ?? '?').toLocaleUpperCase('pt-BR');
export const corDaLista = (l: { nome: string; jeito?: { cor?: number } }): number => l.jeito?.cor ?? corDaOpcao(undefined, l.nome);
const ehIcone = (n: string | undefined): n is NomeIcone => !!n && n in TRACOS;
/** O ícone da lista ou, sem ele, a primeira letra do nome. Quem lê o nome é o texto ao lado. */
export function Marca({ lista, g = 28 }: { lista: { nome: string; jeito?: { cor?: number; icone?: string } }; g?: number }) {
  const { icone } = lista.jeito ?? {};
  return <span className={`marca s${corDaLista(lista)}`} style={{ width: g, height: g, fontSize: g * 0.48 }} aria-hidden="true">{ehIcone(icone) ? <Ic n={icone} g={g * 0.64} /> : letra(lista.nome)}</span>;
}
export const ICONES: [NomeIcone, string][] = [
  ['lista', 'Lista'], ['caixa', 'Caixa'], ['carrinho', 'Carrinho'], ['sorvete', 'Sorvete'], ['chave', 'Ferramenta'], ['caminhao', 'Caminhão'], ['dinheiro', 'Dinheiro'],
  ['casa', 'Casa'], ['pessoa', 'Pessoa'], ['data', 'Calendário'], ['estrela', 'Estrela'], ['alerta', 'Alerta'], ['festa', 'Festa'],
];

export const Selo = ({ cor, children }: { cor: number; children: ReactNode }) => <span className={`selo s${cor}`}>{children}</span>;

/** Dia e mês; o ano só quando não é este. */
export function dataBr(iso: string): string {
  const [ano, mes, dia] = iso.split('-');
  return Number(ano) === new Date().getFullYear() ? `${dia}/${mes}` : `${dia}/${mes}/${ano}`;
}
export function dataPorExtenso(iso: string): string {
  const [, mes, dia] = iso.split('-').map(Number);
  return `${dia} de ${MESES[mes! - 1]}`;
}
/** "caixa" vira "caixas"; "caixa A", "caixas A". O resto fica como a pessoa escreveu. */
export const uns = (milesimos: number, un: string): string => (milesimos >= 2000 ? un.replace(/^(unidade|caixa|pacote|balde|pote|saco|fardo)\b/i, '$1s') : un);
export const contarItens = (n: number): string => (n === 1 ? '1 item' : `${n} itens`);

export function Pessoa({ m, curta = false }: { m: Pick<Membro, 'nome' | 'fotoUrl'>; curta?: boolean }) {
  return <span className="pessoa"><Foto membro={m} /><span>{curta && m.nome !== SEM_PESSOA ? m.nome.trim().split(/\s+/)[0] : m.nome}</span></span>;
}

/** O valor de um campo, só para ler. Vazio não mostra nada. */
export function Valor({ c, i, uso, comNome = false }: { c: Campo; i: Item; comNome?: boolean; uso: Pick<Uso, 'texto' | 'quem' | 'hoje'> }) {
  const t = uso.texto(i, c);
  const v = i.valores[c.id];
  if (!t || v === false) return null;
  if (c.tipo === 'escolha') return <Selo cor={corDaOpcao(c, t)}>{t}</Selo>;
  if (c.tipo === 'pessoa') return <Pessoa m={uso.quem(String(v))} curta />;
  if (c.tipo === 'data') return <span className={`quando ${String(v) < uso.hoje ? 'passou' : String(v) === uso.hoje ? 'e-hoje' : ''}`}>{String(v) === uso.hoje ? 'Hoje' : dataBr(String(v))}</span>;
  if (c.tipo === 'marcacao') return <span className={`marcado ${c.cores?.sim === undefined ? '' : `selo s${c.cores.sim}`}`}><Ic n="check" g={15} />{c.nome}</span>;
  if (c.tipo === 'numero' && comNome) return <span>{c.nome} <b className="num">{t}</b></span>;
  return <>{t}</>;
}

// ---------- Janelas ----------

/** Sobe do pé no celular, abre à direita no computador e fica presa ao lado no monitor grande. O "voltar" do aparelho a fecha. */
export function Folha({ titulo, antes, depois, aoFechar, pe, meio = false, prender = false, mudo = false, children }: { /** O nome já aparece em `antes`: este fica só para o leitor de tela. */ mudo?: boolean; titulo: ReactNode; antes?: ReactNode; depois?: ReactNode; aoFechar: () => void; pe?: ReactNode; meio?: boolean; prender?: boolean; children: ReactNode }) {
  const { dock } = useMesa();
  const presa = prender && dock;
  const janela = useRef<HTMLDialogElement>(null);
  const comecouFora = useRef(false);
  const id = useId();
  const fechar = useRef(aoFechar);
  useEffect(() => { fechar.current = aoFechar; });
  // O `autoFocus` do React chega antes de a janela abrir, quando ela ainda não aceita o cursor.
  useEffect(() => { janela.current?.showModal(); janela.current?.querySelector<HTMLElement>('[data-foco]')?.focus(); levarAvisos(); return levarAvisos; }, []); // ao fechar, os avisos saem dela antes de sumirem junto
  useEffect(() => segurarSaida(() => { fechar.current(); return true; }), []);
  // Ao lado da lista, o Esc fecha mesmo com o cursor na lista. Quem está escrevendo ou com outra janela aberta usa o Esc dela.
  useEffect(() => {
    if (!presa) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && !(e.target as Element).closest?.('input, textarea, select, dialog, .flutua, .presa') && !document.querySelector('.flutua, dialog[open]')) fechar.current(); };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [presa]);
  // Aberta pelo teclado ao lado da lista: o cursor vem para cá, e volta para o item quando ela fecha.
  const seccao = useRef<HTMLElement>(null);
  useEffect(() => {
    const de = document.activeElement as HTMLElement | null;
    if (!presa || !de?.matches('button:focus-visible') || seccao.current?.contains(de)) return;
    const s = seccao.current;
    s?.focus({ preventScroll: true });
    return () => { const agora = document.activeElement; if (de.isConnected && (!agora || agora === document.body || s?.contains(agora))) de.focus({ preventScroll: true }); };
  }, []);
  const dentro = (
    <div className="dentro">
      <header>{antes}<h2 id={id} className={mudo ? 'so-leitor' : ''}>{titulo}</h2>{depois}<button type="button" className="icone" aria-label="Fechar" onClick={aoFechar}><Ic n="fechar" /></button></header>
      <div className="miolo">{children}</div>
      {pe && <footer>{pe}</footer>}
    </div>
  );
  if (presa) return createPortal(<section ref={seccao} tabIndex={-1} className="presa" aria-labelledby={id} onKeyDown={(e) => { if (e.key === 'Escape') aoFechar(); }}>{dentro}</section>, dock);
  return (
    <dialog ref={janela} aria-labelledby={id} className={`folha ${meio ? 'meio' : ''}`} onCancel={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); aoFechar(); }}
      onPointerDown={(e) => { comecouFora.current = e.target === e.currentTarget; }} onClick={(e) => { if (comecouFora.current && e.target === e.currentTarget) aoFechar(); }}>{dentro}</dialog>
  );
}

/** Janelinha encostada no botão que a abriu. No celular vira a janela que sobe do pé. */
export function Caixinha({ de, titulo, aoFechar, children }: { de: HTMLElement; titulo: string; aoFechar: () => void; children: ReactNode }) {
  const { cel } = useMesa();
  const caixa = useRef<HTMLDivElement>(null);
  const fechar = useRef(aoFechar);
  useEffect(() => { fechar.current = aoFechar; });
  const [onde, setOnde] = useState<CSSProperties>({ opacity: 0, left: 0, top: 0 });
  useLayoutEffect(() => {
    if (cel) return;
    const caber = () => {
      const [a, b] = [de.getBoundingClientRect(), caixa.current!.getBoundingClientRect()];
      const [baixo, cima] = [innerHeight - a.bottom - 14, a.top - 14];
      const sobe = b.height > baixo && cima > baixo;
      setOnde({ left: Math.max(8, Math.min(a.left, innerWidth - b.width - 8)), maxHeight: Math.max(160, sobe ? cima : baixo), ...(sobe ? { bottom: innerHeight - a.top + 6 } : { top: a.bottom + 6 }), transformOrigin: sobe ? 'bottom left' : 'top left' });
    };
    caber();
    if (!caixa.current!.contains(document.activeElement)) (caixa.current!.querySelector<HTMLElement>('[data-foco]') ?? caixa.current!).focus({ preventScroll: true });
    const fora = (e: Event) => { const t = e.target as Node; if (!caixa.current?.contains(t) && !de.contains(t) && !(t instanceof Element && t.closest('.flutua'))) { (document.activeElement as HTMLElement | null)?.blur(); fechar.current(); } };
    const tecla = (e: KeyboardEvent) => { if (e.key !== 'Escape') return; e.stopPropagation(); e.preventDefault(); fechar.current(); de.focus(); };
    // Setas andam entre as opções, como em qualquer menu.
    const setas = (e: KeyboardEvent) => {
      if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || !caixa.current?.contains(e.target as Node) || (e.target as Element).matches('textarea, select, input:not([type="checkbox"], [type="search"])')) return;
      const todos = [...caixa.current.querySelectorAll<HTMLElement>('button:not(:disabled), input, a[href]')].filter((x) => x.offsetParent);
      const n = todos.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      todos[(n < 0 ? (e.key === 'ArrowDown' ? 0 : -1) + todos.length : n + (e.key === 'ArrowDown' ? 1 : -1) + todos.length) % todos.length]?.focus();
    };
    const some = () => fechar.current();
    document.addEventListener('keydown', setas);
    document.addEventListener('pointerdown', fora);
    document.addEventListener('keydown', tecla, true);
    addEventListener('resize', some);
    return () => { document.removeEventListener('keydown', setas); document.removeEventListener('pointerdown', fora); document.removeEventListener('keydown', tecla, true); removeEventListener('resize', some); };
  }, [de, cel]);
  if (cel) return <Folha titulo={titulo} aoFechar={aoFechar}>{children}</Folha>;
  // Dentro de uma janela modal, o resto da página não recebe toque: a janelinha precisa morar nela.
  return createPortal(<div ref={caixa} tabIndex={-1} role="dialog" aria-label={titulo} className="flutua" style={onde}>{children}</div>, de.closest('dialog') ?? document.getElementById('mesa')!);
}

/** Para o botão que abre uma janelinha: tocar de novo fecha. */
export function useAbrePop() {
  const { pop, abrirPop } = useMesa();
  return (p: Omit<Pop, 'el'>) => (e: { currentTarget: HTMLElement }) => {
    const ja = pop?.el === e.currentTarget;
    abrirPop(ja ? null : { ...p, el: e.currentTarget } as Pop);
  };
}

// ---------- Escolher ----------

/** Escolher tocando, ou criar escrevendo. O mesmo na janela do item, na tabela e no quadro. */
export function Escolher({ rotulo, opcoes, valor, cria, aoEscolher, vazio = 'Nada para escolher ainda.', foco = false, aoCriar, criarOnde }: {
  rotulo: string; opcoes: Opcao[]; valor: string; cria: boolean; vazio?: string; aoEscolher: (id: string) => void;
  /** Cria de outro jeito, como um item em outra lista. Sem ele, a opção nova é o próprio texto. */
  aoCriar?: (texto: string) => void; criarOnde?: string;
  /** O cursor já entra em "Achar ou criar". */
  foco?: boolean;
}) {
  const [t, setT] = useState('');
  const [abre, setAbre] = useState(false);
  const muitas = opcoes.length > 9;
  const podeCriar = cria || !!aoCriar;
  const achadas = t ? opcoes.filter((o) => chave(o.nome).includes(chave(t))) : opcoes;
  const igual = opcoes.find((o) => chave(o.nome) === chave(t));
  const escreve = muitas || opcoes.length === 0 || abre;
  function usar() {
    const x = t.trim();
    if (!x) return;
    if (igual) aoEscolher(igual.id); else if (aoCriar) aoCriar(x); else if (cria) aoEscolher(x); else if (achadas[0]) aoEscolher(achadas[0].id); else return;
    setT('');
    setAbre(false);
  }
  return (
    // O que ficou escrito vale mesmo sem tocar em "Criar"; tocar numa opção não tira o cursor antes da hora.
    <div className="escolher" role="group" aria-label={rotulo} onMouseDown={(e) => { if (e.target instanceof Element && e.target.closest('button')) e.preventDefault(); }}>
      {escreve && (podeCriar || muitas) && (
        <span className="criar">
          <input autoFocus={abre || foco} data-foco={foco || undefined} aria-label={podeCriar ? `Achar ou criar em ${rotulo}` : `Achar em ${rotulo}`} placeholder={!podeCriar ? 'Achar' : opcoes.length === 0 ? 'Escreva a primeira opção' : muitas ? 'Achar ou criar' : 'Nome da nova opção'}
            value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); usar(); } }}
            onBlur={() => { if (podeCriar) usar(); }} />
          {podeCriar && t.trim() && !igual && <button type="button" className="b cheio" onClick={usar}>Criar{criarOnde && ` em ${criarOnde}`}</button>}
        </span>
      )}
      {achadas.slice(0, 60).map((o) => (
        <button type="button" key={o.id} className={`opcao ${o.cor === undefined ? 'neutra' : `s${o.cor}`}`} aria-pressed={o.id === valor} onClick={() => { aoEscolher(o.id === valor ? '' : o.id); setT(''); }}>
          {o.id === valor && <Ic n="check" g={16} />}{o.nome}
        </button>
      ))}
      {achadas.length > 60 && <p className="ajuda">E mais {achadas.length - 60}. Escreva para achar.</p>}
      {podeCriar && !escreve && <button type="button" className="opcao nova-op" onClick={() => setAbre(true)}><Ic n="mais" g={16} />Nova opção</button>}
      {opcoes.length === 0 && !podeCriar && <p className="ajuda">{vazio}</p>}
    </div>
  );
}

/** `Escolher` ligado a um campo da lista: sabe as opções e onde a nova é criada. */
export function EscolherNoCampo({ c, valor, preenchido, foco, aoEscolher }: { c: Campo; valor: string; preenchido: Record<string, string>; foco?: boolean; aoEscolher: (id: string) => void }) {
  const uso = useUso();
  const { criarNaOutra, faltaOrigem } = useOrigem(c);
  const opcoes = uso.opcoes(c, preenchido);
  const falta = valor && !opcoes.some((o) => o.id === valor) ? [{ id: valor, nome: c.tipo === 'pessoa' ? SEM_PESSOA : uso.texto({ valores: { [c.id]: valor } }, c) || 'Item que não existe mais' }] : [];
  return (
    <Escolher rotulo={c.nome} opcoes={[...opcoes, ...falta]} valor={valor} cria={c.tipo === 'escolha'} foco={foco} aoEscolher={aoEscolher} vazio={faltaOrigem ?? 'A outra lista ainda não tem itens.'}
      aoCriar={criarNaOutra && ((t) => { const id = criarNaOutra.fazer(t); if (id) aoEscolher(id); })} criarOnde={criarNaOutra?.nome} />
  );
}
/** De onde vêm os itens de um campo que puxa de outra lista, e como criar um lá sem sair daqui. */
function useOrigem(c: Campo) {
  const uso = useUso();
  const { atual } = useMesa();
  if (c.tipo !== 'referencia') return {};
  const id = c.listaRef ?? '';
  const origem = uso.dados.listasRef.get(id);
  if (uso.dados.semAcesso.has(id)) return { faltaOrigem: `Sem acesso à lista ${origem?.nome ?? c.listaRefNome ?? 'de onde isto vem'}. Peça a quem organiza a empresa.` };
  if (!origem || uso.dados.faltando.has(id)) return { faltaOrigem: 'Os itens da outra lista ainda não chegaram a este aparelho.' };
  const campo = nomeParaCriar(origem.campos);
  if (!atual.eu.organizador || origem.arquivada || !campo) return {};
  return { criarNaOutra: { nome: origem.nome, fazer: (t: string) => uso.criarNaOrigem(origem, campo.id, t) } };
}
const nomeParaCriar = (campos: Campo[]) => { const c = campos.find((x) => !x.removido && (x.tipo === 'texto' || x.tipo === 'referencia')); return c?.tipo === 'texto' ? c : undefined; };

/** Botão que mostra o escolhido e abre as opções: para onde não cabe mostrar todas de uma vez. */
export function CampoOpcao({ c, valor, preenchido, id, aoEscolher }: { c: Campo; valor: string; preenchido: Record<string, string>; id?: string; aoEscolher: (t: string) => void }) {
  const uso = useUso();
  const [de, setDe] = useState<HTMLElement | null>(null);
  const nome = valor && (uso.texto({ valores: { [c.id]: valor } }, c) || valor);
  return (
    <>
      <button type="button" id={id} className="campo-op" aria-haspopup="dialog" aria-expanded={!!de} aria-label={`${c.nome}: ${nome || 'escolher'}`} onClick={(e) => setDe(de ? null : e.currentTarget)}>
        {nome ? (c.tipo === 'escolha' ? <Selo cor={corDaOpcao(c, nome)}>{nome}</Selo> : <span className="cheia">{nome}</span>) : <span>Escolher</span>}<Ic n="seta" g={16} />
      </button>
      {de && <Caixinha de={de} titulo={c.nome} aoFechar={() => setDe(null)}><EscolherNoCampo foco c={c} valor={valor} preenchido={preenchido} aoEscolher={(t) => { aoEscolher(t); setDe(null); de.focus(); }} /></Caixinha>}
    </>
  );
}

// ---------- Números e cores ----------

/** [−] 6 [+], em milésimos. Escrever também vale. */
export function Contador({ valor, max = MAXIMO_MILESIMOS, rotulo, id, aoMudar }: { valor: number; max?: number; rotulo: string; id?: string; aoMudar: (milesimos: number) => void }) {
  const [t, setT] = useState(mostrarQuantidade(valor));
  useEffect(() => setT(mostrarQuantidade(valor)), [valor]);
  const por = (n: number) => aoMudar(Math.min(max, Math.max(Math.min(1000, max), n)));
  return (
    <span className="contador" role="group" aria-label={rotulo}>
      <button type="button" aria-label="Diminuir" disabled={valor <= 1000} onClick={() => por(valor - 1000)}><Ic n="menos" /></button>
      <input id={id} inputMode="decimal" aria-label={rotulo} style={{ width: `max(56px, ${t.length + 1.5}ch)` }} value={t} onFocus={(e) => e.target.select()}
        onChange={(e) => { setT(e.target.value); const v = lerQuantidade(e.target.value); if (v) aoMudar(Math.min(max, v)); }} onBlur={() => setT(mostrarQuantidade(valor))} />
      <button type="button" aria-label="Aumentar" disabled={valor >= max} onClick={() => por(valor + 1000)}><Ic n="mais" /></button>
    </span>
  );
}
export const NOMES_CORES = ['Morango', 'Limão', 'Banana', 'Uva', 'Menta', 'Mirtilo', 'Pêssego', 'Chocolate'];
export const Cores = ({ cor, aoMudar }: { cor: number; aoMudar: (n: number) => void }) => (
  <div className="cores" role="group" aria-label="Cor">
    {NOMES_CORES.map((n, k) => <button type="button" key={n} className={`s${k}`} aria-label={n} title={n} aria-pressed={k === cor} onClick={() => aoMudar(k)}>{k === cor && <Ic n="check" g={18} />}</button>)}
  </div>
);
export const Icones = ({ nome, cor, icone, aoMudar }: { nome: string; cor: number; icone?: string; aoMudar: (n: string | null) => void }) => (
  <div className={`icones s${cor}`} role="group" aria-label="Ícone">
    <button type="button" aria-label="Primeira letra" title="Primeira letra" aria-pressed={!icone} onClick={() => aoMudar(null)}><b>{letra(nome)}</b></button>
    {ICONES.map(([n, t]) => <button type="button" key={n} aria-label={t} title={t} aria-pressed={icone === n} onClick={() => aoMudar(n)}><Ic n={n} g={21} /></button>)}
  </div>
);
