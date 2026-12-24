// No computador, cada campo ganha uma coluna: o nome dela abre o que dá para fazer, e tocar no valor muda ali mesmo.
import { useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { corDaOpcao, opcoesDe } from '../../dominio/opcoes';
import type { Campo as CampoLista, Item, Lista, Membro } from '../../dominio/tipos';
import { chaveNivel, niveisDe, servePraOrdenar, type Ver } from '../../dominio/ver';
import { Botao } from '../../ui/Botao';
import { Campo } from '../../ui/Campo';
import cores from '../../ui/Cores.module.css';
import { Flutua } from '../../ui/Flutua';
import { Icone } from '../../ui/Icone';
import linhas from '../../ui/Linhas.module.css';
import { Opcoes } from '../../ui/Opcoes';
import { irPara } from '../../ui/rota';
import { useFaixa } from '../../ui/useFaixa';
import { SENTIDOS } from './FolhaVer';
import estilos from './Tabela.module.css';
import { emTexto, mostrarValor, type Nomes } from './textos';

const LETRA = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
/**
 * Quantas colunas cabem, medindo com a letra do aparelho. O que não couber continua embaixo do nome do item: a lista nunca
 * rola para o lado. Só no notebook e no monitor.
 */
export function quantasCabem(largura: number, letra: number): number {
  return Math.max(0, Math.floor((Math.min(largura / letra - 19.5, 100) - 30) / 9));
}
const ouvir = (f: () => void) => { addEventListener('resize', f); return () => removeEventListener('resize', f); };
export function useQuantasCabem(): number {
  const faixa = useFaixa();
  const quantas = useSyncExternalStore(ouvir, () => quantasCabem(document.documentElement.clientWidth, LETRA()));
  return faixa === 'notebook' || faixa === 'monitor' ? quantas : 0;
}

/** Os campos que viram coluna: todos, menos o nome, a quantidade, os que já são título de grupo e os escondidos. */
export function colunasDe(lista: Lista, ver: Ver, quantas: number): CampoLista[] {
  const campos = lista.campos.filter((c) => !c.removido);
  const nome = campos.find((c) => c.tipo === 'texto' || c.tipo === 'referencia');
  const grupos = niveisDe(ver, lista).filter((n) => !n.campoRefId).map((n) => n.campoId);
  return campos.filter((c) => c !== nome && c.tipo !== 'quantidade' && !grupos.includes(c.id) && !ver.esconde.includes(c.id)).slice(0, quantas);
}

/** O valor de um campo na linha do item. `aoTocar` só para quem edita. */
export function Celula({ item: i, campo, nomes, aoTocar }: { item: Item; campo: CampoLista; nomes: Nomes; aoTocar?: (e: HTMLElement) => void }) {
  const valor = mostrarValor(campo, i.valores[campo.id], nomes);
  const dentro = !valor ? <span className={estilos.vago} aria-hidden="true" />
    : campo.tipo === 'escolha' ? <span className={`${estilos.etiqueta} ${cores[`cor${corDaOpcao(campo, valor)}`]}`}>{valor}</span> : <span>{valor}</span>;
  const diz = `${campo.nome}: ${valor || 'vazio'}`;
  return aoTocar
    ? <button type="button" data-celula={campo.id} className={estilos.celula} aria-label={`${diz}. Mudar`} onClick={(e) => aoTocar(e.currentTarget)}>{dentro}</button>
    : <span className={estilos.celula}><span className={estilos.soLeitor}>{diz}</span><span aria-hidden="true">{dentro}</span></span>;
}

interface PropsCabecalho {
  lista: Lista;
  ver: Ver;
  colunas: CampoLista[];
  organiza: boolean;
  aoMudar: (v: Ver) => void;
  aoFiltrar: () => void;
}

/** Os nomes das colunas. Tocar num deles ordena, divide, filtra, esconde ou configura. */
export function Cabecalho({ lista, ver, colunas, organiza, aoMudar, aoFiltrar }: PropsCabecalho) {
  const [aberta, setAberta] = useState<{ campo: CampoLista; ancora: HTMLElement } | null>(null);
  const nome = lista.campos.find((c) => !c.removido && (c.tipo === 'texto' || c.tipo === 'referencia'));
  const titulo = (c: CampoLista) => {
    const ordenada = ver.ordem?.campoId === c.id ? (ver.ordem.desc ? 'desce' : 'sobe') : null;
    const filtrada = !!ver.so[c.id];
    const estado = [ordenada && 'ordenada', filtrada && 'com filtro'].filter(Boolean).join(', ');
    return (
      <button type="button" key={c.id} className={c === nome ? estilos.colunaNome : estilos.coluna} aria-haspopup="dialog" aria-expanded={aberta?.campo.id === c.id}
        aria-label={`Coluna ${c.nome}${estado && `, ${estado}`}`} onClick={(e) => setAberta({ campo: c, ancora: e.currentTarget })}>
        <span>{c.nome}</span>{ordenada && <Icone nome={ordenada} />}{filtrada && <Icone nome="filtro" />}
      </button>
    );
  };
  return (
    <div role="group" aria-label="Colunas" className={estilos.cabecalho}>
      {nome && titulo(nome)}
      {colunas.map(titulo)}
      <span className={estilos.resto}>
        {organiza && <button type="button" className={estilos.mais} onClick={() => irPara(`/lista/${lista.id}/campos`)}><Icone nome="mais" />Campo</button>}
      </span>
      {aberta && (
        <Flutua key={aberta.campo.id} rotulo={`Coluna ${aberta.campo.nome}`} ancora={aberta.ancora} aoFechar={() => setAberta(null)}>
          <Menu lista={lista} ver={ver} campo={aberta.campo} ehNome={aberta.campo === nome} organiza={organiza} aoFiltrar={aoFiltrar} aoMudar={aoMudar} fechar={() => aberta.ancora.focus()} depois={() => setAberta(null)} />
        </Flutua>
      )}
    </div>
  );
}

function Menu({ lista, ver, campo: c, ehNome, organiza, aoMudar, aoFiltrar, fechar, depois }: Omit<PropsCabecalho, 'colunas'> & { campo: CampoLista; ehNome: boolean; fechar: () => void; depois: () => void }) {
  const acao = (texto: string, fazer: () => void, icone: 'sobe' | 'desce' | 'filtro' | 'grupos' | 'esconder' | 'lapis', ligada?: boolean) => (
    <button type="button" key={texto} aria-pressed={ligada} className={estilos.acao} onClick={() => { fechar(); depois(); fazer(); }}>
      <Icone nome={icone} /><span>{texto}</span>{ligada && <Icone nome="check" />}
    </button>
  );
  const chaves = niveisDe(ver, lista).map(chaveNivel);
  return (
    <div className={estilos.menu}>
      {servePraOrdenar(c) && SENTIDOS[c.tipo]!.map((s, k) => {
        const ligada = ver.ordem?.campoId === c.id && ver.ordem.desc === (k === 1);
        return acao(`Ordenar ${s}`, () => aoMudar({ ...ver, ordem: ligada ? null : { campoId: c.id, desc: k === 1 } }), k ? 'desce' : 'sobe', ligada);
      })}
      {c.tipo === 'escolha' && acao('Filtrar', aoFiltrar, 'filtro', !!ver.so[c.id] || undefined)}
      {c.tipo === 'escolha' && acao('Dividir em grupos', () => aoMudar({ ...ver, grupos: [...chaves, `${c.id}/`] }), 'grupos')}
      {!ehNome && acao('Esconder', () => aoMudar({ ...ver, esconde: [...ver.esconde, c.id] }), 'esconder')}
      {organiza && acao('Configurar campos', () => irPara(`/lista/${lista.id}/campos`), 'lapis')}
    </div>
  );
}

interface PropsMudarCelula {
  campo: CampoLista;
  item: Item;
  ancora: HTMLElement;
  lista: Lista;
  itens: Item[];
  membros: Membro[];
  /** Devolve por que não deu, ou nulo. */
  aoSalvar: (texto: string) => string | null;
  /** `erro`: a pessoa saiu com algo que não dá para salvar. */
  aoFechar: (erro: string | null) => void;
}

/** Muda um valor sem abrir o item. Escolher já salva; o que se escreve salva com Enter ou ao tocar fora, e o Esc desiste. */
export function MudarCelula({ campo: c, item, ancora, lista, itens, membros, aoSalvar, aoFechar }: PropsMudarCelula) {
  const era = emTexto(item.valores[c.id]);
  const [texto, setTexto] = useState(era);
  const [erro, setErro] = useState<string | null>(null);
  const agora = useRef(era); // o que está escrito, para quando a caixa fechar
  const salvo = useRef(false);
  const escreve = c.tipo === 'texto' || c.tipo === 'numero' || c.tipo === 'data';

  function salvar(valor: string): string | null {
    const falha = valor.trim() === era ? null : aoSalvar(valor);
    if (!falha) salvo.current = true;
    return falha;
  }
  function escolher(valor: string) {
    const falha = salvar(valor);
    if (falha) return setErro(falha);
    ancora.focus({ preventScroll: true });
    aoFechar(null);
  }
  function enter(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (e.currentTarget.validity.badInput) return setErro('Complete a data: dia, mês e ano.');
    escolher(e.currentTarget.value);
  }
  const nomes = c.tipo === 'marcacao' ? [{ id: 'sim', nome: 'Sim' }, { id: 'nao', nome: 'Não' }]
    : membros.map((m) => ({ id: m.uid, nome: membros.some((x) => x !== m && x.nome === m.nome) ? `${m.nome} (${m.email})` : m.nome })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const valores = Object.fromEntries(lista.campos.map((x) => [x.id, emTexto(item.valores[x.id])]));
  return (
    <Flutua rotulo={`Mudar ${c.nome}`} ancora={ancora} porCima={escreve} aoFechar={(cancelou) => aoFechar(!escreve || cancelou || salvo.current ? null : salvar(agora.current))}>
      {escreve ? (
        <Campo rotulo={c.nome} data-foco-inicial value={texto} erro={erro} {...(c.tipo === 'data' ? { type: 'date', max: '9999-12-31' } : c.tipo === 'numero' ? { inputMode: 'decimal' as const } : {})}
          onFocus={(e) => { if (c.tipo !== 'data') e.target.select(); }} onKeyDown={enter} onChange={(e) => { agora.current = e.target.value; setTexto(e.target.value); setErro(null); }} />
      ) : c.tipo === 'escolha' ? (
        <Opcoes rotulo={c.nome} valor={era} opcoes={opcoesDe(c, lista, itens, valores)} corDe={(o) => corDaOpcao(c, o)} erro={erro} aoEscolher={escolher} />
      ) : (
        <div className={estilos.menu}>
          {nomes.map((o) => (
            <button type="button" key={o.id} aria-pressed={o.id === era} className={estilos.acao} onClick={() => escolher(o.id === era ? '' : o.id)}><span>{o.nome}</span>{o.id === era && <Icone nome="check" />}</button>
          ))}
          {era && <Botao onClick={() => escolher('')}>Deixar vazio</Botao>}
          <p role="alert" className={linhas.nota}>{erro}</p>
        </div>
      )}
    </Flutua>
  );
}
