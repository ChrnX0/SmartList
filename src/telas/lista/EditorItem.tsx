import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { hoje } from '../../dados/itens';
import { ativos, textoSemAcesso } from '../../dominio/estrutura';
import { tituloItem } from '../../dominio/item';
import { estaVazio } from '../../dominio/nome';
import { lerNumero, lerQuantidade, mostrarNumero, mostrarQuantidade } from '../../dominio/quantidade';
import type { Campo as CampoLista, Item, Membro, Valor } from '../../dominio/tipos';
import { Botao } from '../../ui/Botao';
import { Campo, Escolha } from '../../ui/Campo';
import estilos from '../inicio/Inicio.module.css';
import { NUMERO_INVALIDO, SEM_PESSOA, type Nomes } from './textos';

/** O que a pessoa digitou por cima do que havia. `visto`: o valor quando ela começou a mudar aquele campo. */
export interface RascunhoItem {
  id: string | null; // nulo: item novo
  campos: Record<string, { visto: string; texto: string }>;
}
export const mudou = (r: RascunhoItem): boolean => Object.values(r.campos).some((c) => c.texto !== c.visto);
export type DadosItem = Pick<Item, 'valores' | 'pedida' | 'unidade' | 'dataPedido'>;

// O que não é campo da lista. O "#" não aparece em nenhum `id` de campo.
const [PEDIDA, UNIDADE, DATA] = ['#pedida', '#unidade', '#data'];
const VAZIA = { id: '', nome: 'Escolha…' };
const DATA_INVALIDA = 'Complete a data: dia, mês e ano.';

const emTexto = (v: Valor | undefined): string =>
  (v === null || v === undefined ? '' : typeof v === 'boolean' ? (v ? 'sim' : 'nao') : typeof v === 'number' ? mostrarNumero(v) : v);

/** Vazio vira null. Lança `RangeError`, com o texto que a pessoa lê, se não der para entender. */
function lerValor(campo: CampoLista, texto: string): Valor {
  if (estaVazio(texto)) return null;
  const limpo = texto.trim();
  if (campo.tipo === 'marcacao') return limpo === 'sim';
  if (campo.tipo === 'data' && !/^\d{4}-\d{2}-\d{2}$/.test(limpo)) throw new RangeError(DATA_INVALIDA);
  if (campo.tipo !== 'numero') return limpo;
  const numero = lerNumero(limpo);
  if (numero === null) throw new RangeError(NUMERO_INVALIDO);
  return numero;
}

const porNome = (a: { nome: string }, b: { nome: string }) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true });
/** As opções, mais o valor atual se ele não estiver entre elas: abrir o editor não pode trocar o que já estava. */
const comAtual = (opcoes: { id: string; nome: string }[], atual: string, nome = atual) =>
  (!atual || opcoes.some((o) => o.id === atual) ? opcoes : [...opcoes, { id: atual, nome }]);

interface Props {
  /** Nulo ao criar. */
  item: Item | null;
  rascunho: RascunhoItem;
  nomes: Nomes;
  membros: Membro[];
  semAcesso: Set<string>;
  faltando: Set<string>;
  aoMudar: (r: RascunhoItem) => void;
  /** Ao criar, vem tudo; ao editar, só o que a pessoa mudou. */
  aoSalvar: (dados: Partial<DadosItem>) => void;
  aoExcluir: () => void;
}

/** Miolo da folha que cria ou edita um item. O que foi digitado fica com quem abriu a folha, em `rascunho`. */
export function EditorItem({ item, rascunho, nomes, membros, semAcesso, faltando, aoMudar, aoSalvar, aoExcluir }: Props) {
  const { lista, refs, listasRef } = nomes;
  const campos = ativos(lista.campos);
  const daNome = campos.find((c) => c.tipo === 'texto' || c.tipo === 'referencia');
  const [erros, setErros] = useState<Record<string, string>>({});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (Object.keys(erros).length > 0) form.current!.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(); }, [erros]);

  // De volta da pergunta "Descartar?", o botão tocado saiu da tela e levou o foco. Ao abrir, quem põe o foco é a folha.
  useEffect(() => {
    if (document.activeElement === document.body) form.current!.querySelector<HTMLElement>('[data-foco-inicial], input, select')?.focus();
  }, []);

  const atuais: Record<string, string> = {
    [PEDIDA!]: item ? mostrarQuantidade(item.pedida) : '1',
    [UNIDADE!]: item ? item.unidade : lista.unidades[0] ?? '',
    [DATA!]: item ? item.dataPedido : hoje(),
    ...Object.fromEntries(campos.map((c) => [c.id, emTexto(item?.valores[c.id])])),
  };
  // Sem tocar, o campo acompanha o que outra pessoa mudar com a folha aberta.
  const texto = (id: string) => rascunho.campos[id]?.texto ?? atuais[id]!;
  const mexeu = (id: string) => { const c = rascunho.campos[id]; return !!c && c.texto !== c.visto; };
  function escrever(id: string, novo: string) {
    aoMudar({ ...rascunho, campos: { ...rascunho.campos, [id]: { visto: rascunho.campos[id]?.visto ?? atuais[id]!, texto: novo } } });
    if (erros[id]) { const { [id]: _, ...resto } = erros; setErros(resto); }
  }

  /** Os itens que dá para escolher em um campo que puxa de outra lista, ou por que não dá. */
  function deOutraLista(c: CampoLista): { opcoes: { id: string; nome: string }[]; falta: string | null } {
    const id = c.listaRef ?? '';
    const origem = listasRef.get(id);
    const nome = origem?.nome ?? c.listaRefNome;
    if (semAcesso.has(id)) return { opcoes: [], falta: `${textoSemAcesso(c, nome)}.` };
    if (!origem || faltando.has(id)) return { opcoes: [], falta: `Os itens ${nome ? `da lista ${nome}` : 'da outra lista'} ainda não chegaram a este aparelho.` };
    const itens = [...(refs.get(id)?.values() ?? [])];
    const nomeDe = (i: Item) => tituloItem(i, origem, refs, listasRef);
    const opcoes = itens.filter((i) => !i.excluidoEm).map((i) => ({ id: i.id, nome: nomeDe(i) })).sort(porNome);
    // O nome de um produto excluído continua valendo no pedido que já o usa.
    const atual = refs.get(id)?.get(atuais[c.id]!);
    const todas = comAtual(opcoes, atuais[c.id]!, atual ? `${nomeDe(atual)} (excluído)` : 'Item que não existe mais');
    return { opcoes: todas, falta: todas.length > 0 ? null : `A lista ${origem.nome} ainda não tem itens. Inclua primeiro lá.` };
  }

  function salvar(e: FormEvent) {
    e.preventDefault();
    const novos: Record<string, string> = {};
    const levar = (id: string) => !item || mexeu(id);
    const valores: Record<string, Valor> = {};
    for (const c of campos) {
      if (c.tipo === 'quantidade' || !levar(c.id)) continue;
      try {
        const valor = lerValor(c, texto(c.id));
        if (c === daNome && valor === null) throw new RangeError((c.tipo === 'referencia' && deOutraLista(c).falta) || `Preencha ${c.nome}: é o nome do item.`);
        if (item || valor !== null) valores[c.id] = valor;
      } catch (erro) { novos[c.id] = (erro as Error).message; }
    }
    const pedida = !lista.temQuantidade ? 1000 : levar(PEDIDA!) ? lerQuantidade(texto(PEDIDA!)) : undefined;
    if (pedida === null) novos[PEDIDA!] = NUMERO_INVALIDO;
    if (levar(DATA!) && !/^\d{4}-\d{2}-\d{2}$/.test(texto(DATA!))) novos[DATA!] = DATA_INVALIDA;
    // Data pela metade: o navegador entrega vazio, e o campo que a pessoa vê preenchido seria gravado sem nada.
    for (const d of form.current!.querySelectorAll<HTMLInputElement>('input[type="date"]')) if (d.validity.badInput) novos[d.name] = DATA_INVALIDA;
    setErros(novos);
    if (Object.keys(novos).length > 0) return;
    if (!item) return aoSalvar({ valores, pedida: pedida!, unidade: lista.temQuantidade ? texto(UNIDADE!) : '', dataPedido: texto(DATA!) });
    aoSalvar({
      ...(Object.keys(valores).length > 0 && { valores }), ...(lista.temQuantidade && pedida !== undefined && { pedida: pedida! }),
      ...(mexeu(UNIDADE!) && { unidade: texto(UNIDADE!) }), ...(mexeu(DATA!) && { dataPedido: texto(DATA!) }),
    });
  }

  const digitar = (id: string, rotulo: string, resto: object = {}) => (
    <Campo key={id} name={id} rotulo={rotulo} value={texto(id)} erro={erros[id] ?? null} onChange={(e) => escrever(id, e.target.value)} {...resto} />
  );
  const escolher = (id: string, rotulo: string, opcoes: { id: string; nome: string }[]) => (
    <Escolha key={id} rotulo={rotulo} valor={texto(id)} opcoes={opcoes} erro={erros[id] ?? null} aoEscolher={(v) => escrever(id, v)} />
  );

  function desenhar(c: CampoLista): ReactNode {
    switch (c.tipo) {
      case 'texto': return digitar(c.id, c.nome, { 'data-foco-inicial': c === daNome || undefined });
      case 'numero': return digitar(c.id, c.nome, { inputMode: 'decimal' });
      case 'data': return digitar(c.id, c.nome, { type: 'date', max: '9999-12-31' });
      case 'escolha': return escolher(c.id, c.nome, [VAZIA, ...comAtual((c.opcoes ?? []).map((o) => ({ id: o, nome: o })), atuais[c.id]!)]);
      case 'marcacao': return escolher(c.id, c.nome, [{ id: '', nome: 'Não informado' }, { id: 'sim', nome: 'Sim' }, { id: 'nao', nome: 'Não' }]);
      case 'pessoa': {
        const repetido = (m: Membro) => membros.some((x) => x !== m && x.nome === m.nome);
        const opcoes = membros.map((m) => ({ id: m.uid, nome: repetido(m) ? `${m.nome} (${m.email})` : m.nome })).sort(porNome);
        return escolher(c.id, c.nome, [VAZIA, ...comAtual(opcoes, atuais[c.id]!, SEM_PESSOA)]);
      }
      case 'referencia': {
        const { opcoes, falta } = deOutraLista(c);
        return falta
          ? <div key={c.id}><p>{c.nome}</p><p className={estilos.apoio}>{falta}</p><p role="alert">{erros[c.id] && 'Sem este campo, não dá para incluir o item.'}</p></div>
          : escolher(c.id, c.nome, [VAZIA, ...opcoes]);
      }
      case 'quantidade': {
        const unidades = comAtual(lista.unidades.map((u) => ({ id: u, nome: u })), atuais[UNIDADE!]!);
        return [
          digitar(PEDIDA!, c.nome, { inputMode: 'decimal' }),
          unidades.length > 0 && escolher(UNIDADE!, 'Unidade', atuais[UNIDADE!] ? unidades : [{ id: '', nome: 'Sem unidade' }, ...unidades]),
        ];
      }
    }
  }

  return (
    <form ref={form} className={estilos.semBorda} onSubmit={salvar} noValidate>
      {campos.map(desenhar)}
      {digitar(DATA!, 'Data do pedido', { type: 'date', max: '9999-12-31' })}
      <Botao type="submit" principal>{item ? 'Salvar' : 'Incluir item'}</Botao>
      {item && <Botao onClick={aoExcluir}>Excluir item</Botao>}
    </form>
  );
}
