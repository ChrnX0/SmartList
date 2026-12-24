// No computador, a última linha de cada grupo é para incluir: escreveu, apertou Enter, já está na lista, e o cursor fica para o próximo.
import { useEffect, useRef, type KeyboardEvent } from 'react';
import type { Campo as CampoLista, Item, Lista } from '../../dominio/tipos';
import { estaVazio } from '../../dominio/nome';
import { Botao } from '../../ui/Botao';
import { Icone } from '../../ui/Icone';
import { comecarCom, jaVem, mudou, PEDIDA, UNIDADE, type RascunhoItem } from './EditorItem';
import { Celula } from './Tabela';
import estilos from './Tabela.module.css';
import type { Nomes } from './textos';

/** O que está sendo escrito numa das linhas. `inicio`: com o que ela começa (o grupo e o filtro). */
export interface Nova { rascunho: RascunhoItem; erros: Record<string, string>; incluidos: string[] }
export const novaCom = (inicio: Record<string, string>): Nova => ({ rascunho: comecarCom(inicio), erros: {}, incluidos: [] });
export const novaMexida = (n: Nova | undefined): n is Nova => !!n && mudou(n.rascunho);
export const textoDaNova = (lista: Lista, r: RascunhoItem) => { const vem = jaVem(lista); return (id: string) => r.campos[id]?.texto ?? vem[id] ?? ''; };

/** O que já foi escrito, com a forma de um item, para as mesmas células das outras linhas mostrarem. */
function comoItem(chave: string, lista: Lista, texto: (id: string) => string): Item {
  const valor = (c: CampoLista) => (c.tipo !== 'marcacao' || !texto(c.id) ? texto(c.id) : texto(c.id) === 'sim');
  return { id: `novo ${chave}`, valores: Object.fromEntries(lista.campos.map((c) => [c.id, valor(c)])) } as Item;
}

interface Props {
  chave: string;
  nova: Nova;
  /** "Incluir em Skimos". O leitor de tela ouve também o grupo de cima, em `rotulo`. */
  convite: string;
  rotulo: string;
  campoNome: CampoLista;
  colunas: CampoLista[];
  nomes: Nomes;
  aoEscrever: (id: string, texto: string) => void;
  aoMudarCelula: (item: Item, campo: CampoLista, ancora: HTMLElement) => void;
  aoIncluir: () => void;
  aoDesistir: () => void;
}

export function LinhaNova({ chave, nova, convite, rotulo, campoNome, colunas, nomes, aoEscrever, aoMudarCelula, aoIncluir, aoDesistir }: Props) {
  const { lista } = nomes;
  const raiz = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const { erros, incluidos } = nova;
  const texto = textoDaNova(lista, nova.rascunho);
  const viva = mudou(nova.rascunho); // começou a preencher: aparecem os outros campos
  const erro = Object.values(erros)[0] ?? '';
  const idErro = `erro ${chave}`.replace(/\W+/g, '-');

  // Incluiu: o cursor volta para o nome, pronto para o próximo.
  useEffect(() => { if (incluidos.length > 0) campo.current!.focus(); }, [incluidos.length]);
  useEffect(() => { if (Object.keys(erros).length > 0) raiz.current!.querySelector<HTMLElement>('[aria-invalid="true"], [data-erro] button')?.focus(); }, [erros]);

  function tecla(e: KeyboardEvent<HTMLElement>) {
    if (e.nativeEvent.isComposing) return; // o Enter que confirma um acento ou uma sugestão do teclado
    if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') { e.preventDefault(); if (viva) aoIncluir(); }
    if (e.key === 'Escape' && viva) { e.preventDefault(); aoDesistir(); campo.current!.focus(); }
  }
  const invalido = (id: string) => ({ 'aria-invalid': !!erros[id], 'aria-describedby': erros[id] ? idErro : undefined });
  const item = viva ? comoItem(chave, lista, texto) : null;
  return (
    <div ref={raiz} role="group" aria-label={rotulo} data-nova className={`${estilos.nova} ${viva ? estilos.viva : ''}`} onKeyDown={tecla}>
      <label className={estilos.novaNome}>
        <Icone nome="mais" />
        <input ref={campo} autoComplete="off" aria-label={`${campoNome.nome}: ${rotulo.charAt(0).toLowerCase()}${rotulo.slice(1)}`} placeholder={convite} value={texto(campoNome.id)} {...invalido(campoNome.id)} onChange={(e) => aoEscrever(campoNome.id, e.target.value)} />
        {viva && lista.temQuantidade && lista.unidades.length > 1 && (
          <select aria-label="Unidade" value={texto(UNIDADE)} onChange={(e) => aoEscrever(UNIDADE, e.target.value)}>{lista.unidades.map((u) => <option key={u}>{u}</option>)}</select>
        )}
      </label>
      {item && colunas.map((c) => (
        <span key={c.id} className={estilos.novaCelula} data-obrigatorio={c.obrigatorio || undefined} data-erro={erros[c.id] ? '' : undefined}><Celula item={item} campo={c} nomes={nomes} aoTocar={(onde) => aoMudarCelula(item, c, onde)} /></span>
      ))}
      {/* Fica sempre na página: o leitor de tela só avisa o que muda dentro do que já estava lá. */}
      <p role="status" className={estilos.novaEntrou} hidden={viva}>{!viva && incluidos.length > 0 && <><Icone nome="check" /><span>{incluidos[0]} entrou na lista{incluidos.length > 1 && ` (${incluidos.length} até agora)`}</span></>}</p>
      {viva && (
        <span className={estilos.novaFim}>
          {lista.temQuantidade && <input aria-label="Quantidade" inputMode="decimal" autoComplete="off" value={texto(PEDIDA)} {...invalido(PEDIDA)} onFocus={(e) => e.target.select()} onChange={(e) => aoEscrever(PEDIDA, e.target.value)} />}
          <Botao principal aria-label={estaVazio(texto(campoNome.id)) ? 'Incluir' : `Incluir ${texto(campoNome.id).trim()}`} onClick={aoIncluir}>Incluir</Botao>
        </span>
      )}
      <p id={idErro} role="alert" className={estilos.novaErro}>{erro}</p>
    </div>
  );
}
