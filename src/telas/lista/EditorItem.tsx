import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { hoje } from '../../dados/itens';
import { ativos, textoSemAcesso } from '../../dominio/estrutura';
import { corDaOpcao, opcoesDe, ordemDePreencher } from '../../dominio/opcoes';
import { tituloItem } from '../../dominio/item';
import { estaVazio } from '../../dominio/nome';
import { lerNumero, lerQuantidade, MAXIMO_MILESIMOS, mostrarQuantidade } from '../../dominio/quantidade';
import type { Campo as CampoLista, Item, Lista, Membro, Valor } from '../../dominio/tipos';
import { Botao } from '../../ui/Botao';
import { Campo, Escolha } from '../../ui/Campo';
import { Icone } from '../../ui/Icone';
import { Opcoes } from '../../ui/Opcoes';
import estilos from '../inicio/Inicio.module.css';
import doItem from './EditorItem.module.css';
import { emTexto, mostrarData, NUMERO_INVALIDO, SEM_PESSOA, type Nomes } from './textos';

/** O que a pessoa digitou por cima do que havia. `visto`: o valor quando ela começou a mudar aquele campo. */
export interface RascunhoItem {
  id: string | null; // nulo: item novo
  campos: Record<string, { visto: string; texto: string }>;
  /** Os nomes dos que já foram incluídos sem fechar a folha, do último para o primeiro. */
  incluidos?: string[];
  /** O que faltou em outro lugar, por campo: a folha já abre mostrando. */
  erros?: Record<string, string>;
}
export const mudou = (r: RascunhoItem): boolean => Object.values(r.campos).some((c) => c.texto !== c.visto);
export type DadosItem = Pick<Item, 'valores' | 'pedida' | 'unidade' | 'dataPedido'>;

// O que não é campo da lista. O "#" não aparece em nenhum `id` de campo.
export const [PEDIDA, UNIDADE, DATA] = ['#pedida', '#unidade', '#data'] as const;

/** Um item novo que já começa com alguns campos preenchidos. Eles não contam como mudança: fechar não pergunta nada. */
export const comecarCom = (valores: Record<string, string>): RascunhoItem =>
  ({ id: null, campos: Object.fromEntries(Object.entries(valores).map(([id, texto]) => [id, { visto: texto, texto }])) });

/** O próximo item depois de incluir um: o grupo, a unidade e a data ficam, porque quase sempre se repetem. */
export function proximo(r: RascunhoItem, lista: Pick<Lista, 'agrupamento'>, incluido: string): RascunhoItem {
  const ficam = [UNIDADE, DATA, ...lista.agrupamento.filter((n) => !n.campoRefId).map((n) => n.campoId)] as string[];
  const valores = Object.fromEntries(Object.entries(r.campos).filter(([id]) => ficam.includes(id)).map(([id, c]) => [id, c.texto]));
  return { ...comecarCom(valores), incluidos: [incluido, ...(r.incluidos ?? [])] };
}

const VAZIA = { id: '', nome: 'Escolha…' };
const DATA_INVALIDA = 'Complete a data: dia, mês e ano.';

/** Vazio vira null. Lança `RangeError`, com o texto que a pessoa lê, se não der para entender. */
export function lerValor(campo: CampoLista, texto: string): Valor {
  if (estaVazio(texto)) return null;
  const limpo = texto.trim();
  if (campo.tipo === 'marcacao') return limpo === 'sim';
  if (campo.tipo === 'data' && !/^\d{4}-\d{2}-\d{2}$/.test(limpo)) throw new RangeError(DATA_INVALIDA);
  if (campo.tipo !== 'numero') return limpo;
  const numero = lerNumero(limpo);
  if (numero === null) throw new RangeError(NUMERO_INVALIDO);
  return numero;
}

/** O que já vem num item novo sem a pessoa escrever nada. */
export const jaVem = (lista: Pick<Lista, 'campos' | 'unidades'>): Record<string, string> => ({
  [PEDIDA]: '1', [UNIDADE]: lista.unidades[0] ?? '', [DATA]: hoje(), ...Object.fromEntries(ativos(lista.campos).map((c) => [c.id, c.padrao ?? ''])),
});

/** Lê os campos preenchidos, na folha ou na linha da tabela. `levar`: quais. `semNome`: por que o nome não pode ser escolhido, se for o caso. */
export function lerCampos(lista: Pick<Lista, 'campos'>, texto: (id: string) => string, levar: (id: string) => boolean = () => true, semNome: string | null = null) {
  const [valores, erros]: [Record<string, Valor>, Record<string, string>] = [{}, {}];
  const campos = ativos(lista.campos);
  const daNome = campos.find((c) => c.tipo === 'texto' || c.tipo === 'referencia');
  for (const c of campos) {
    if (c.tipo === 'quantidade' || !levar(c.id)) continue;
    try {
      const valor = lerValor(c, texto(c.id));
      if (c === daNome && valor === null) throw new RangeError(semNome || `Preencha ${c.nome}: é o nome do item.`);
      if (c.obrigatorio && valor === null) throw new RangeError(`Preencha ${c.nome}.`);
      valores[c.id] = valor;
    } catch (erro) { erros[c.id] = (erro as Error).message; }
  }
  return { valores, erros };
}
export const semVazios = (valores: Record<string, Valor>): Record<string, Valor> => Object.fromEntries(Object.entries(valores).filter(([, v]) => v !== null));

const porNome = (a: { nome: string }, b: { nome: string }) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true });
/** As opções, mais o valor atual se ele não estiver entre elas: abrir o editor não pode trocar o que já estava. */
const comAtual = (opcoes: { id: string; nome: string }[], atual: string, nome = atual) =>
  (!atual || opcoes.some((o) => o.id === atual) ? opcoes : [...opcoes, { id: atual, nome }]);

interface Props {
  /** Nulo ao criar. */
  item: Item | null;
  rascunho: RascunhoItem;
  nomes: Nomes;
  /** Os itens da lista: as opções que eles já usam também podem ser escolhidas. */
  itens: Pick<Item, 'valores'>[];
  membros: Membro[];
  semAcesso: Set<string>;
  faltando: Set<string>;
  aoMudar: (r: RascunhoItem) => void;
  /** Ao criar, vem tudo; ao editar, só o que a pessoa mudou. */
  aoSalvar: (dados: Partial<DadosItem>) => void;
  aoExcluir: () => void;
}

/** Miolo da folha que cria ou edita um item. O que foi digitado fica com quem abriu a folha, em `rascunho`. */
export function EditorItem({ item, rascunho, nomes, itens, membros, semAcesso, faltando, aoMudar, aoSalvar, aoExcluir }: Props) {
  const { lista, refs, listasRef } = nomes;
  const campos = ativos(lista.campos);
  const daNome = campos.find((c) => c.tipo === 'texto' || c.tipo === 'referencia');
  const [erros, setErros] = useState<Record<string, string>>(rascunho.erros ?? {});
  const [verData, setVerData] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const incluidos = rascunho.incluidos ?? [];
  useEffect(() => { if (Object.keys(erros).length > 0) form.current!.querySelector<HTMLElement>('[aria-invalid="true"], [data-erro] :is(button, input)')?.focus(); }, [erros]);

  // De volta da pergunta "Descartar?", o botão tocado saiu da tela e levou o foco. Ao abrir, quem põe o foco é a folha.
  useEffect(() => {
    if (document.activeElement === document.body) form.current!.querySelector<HTMLElement>('[data-foco-inicial], input, select')?.focus();
  }, []);

  // Incluiu um: a folha continua aberta, pronta para o próximo.
  useEffect(() => { if (incluidos.length > 0) form.current!.querySelector<HTMLElement>('[data-nome] :is(input, select, button)')?.focus(); }, [incluidos.length]);

  const atuais: Record<string, string> = !item ? jaVem(lista) : {
    [PEDIDA]: mostrarQuantidade(item.pedida), [UNIDADE]: item.unidade, [DATA]: item.dataPedido,
    ...Object.fromEntries(campos.map((c) => [c.id, emTexto(item.valores[c.id])])),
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
    const levar = (id: string) => !item || mexeu(id);
    const { valores: lidos, erros: novos } = lerCampos(lista, texto, levar, daNome?.tipo === 'referencia' ? deOutraLista(daNome).falta : null);
    const valores = item ? lidos : semVazios(lidos);
    const pedida = !lista.temQuantidade ? 1000 : levar(PEDIDA) ? lerQuantidade(texto(PEDIDA)) : undefined;
    if (pedida === null) novos[PEDIDA] = NUMERO_INVALIDO;
    if (levar(DATA) && !/^\d{4}-\d{2}-\d{2}$/.test(texto(DATA))) novos[DATA] = DATA_INVALIDA;
    // Data pela metade: o navegador entrega vazio, e o campo que a pessoa vê preenchido seria gravado sem nada.
    for (const d of form.current!.querySelectorAll<HTMLInputElement>('input[type="date"]')) if (d.validity.badInput) novos[d.name] = DATA_INVALIDA;
    setErros(novos);
    if (Object.keys(novos).length > 0) return;
    if (!item) return aoSalvar({ valores, pedida: pedida!, unidade: lista.temQuantidade ? texto(UNIDADE) : '', dataPedido: texto(DATA) });
    aoSalvar({
      ...(Object.keys(valores).length > 0 && { valores }), ...(lista.temQuantidade && pedida !== undefined && { pedida: pedida! }),
      ...(mexeu(UNIDADE) && { unidade: texto(UNIDADE) }), ...(mexeu(DATA) && { dataPedido: texto(DATA) }),
    });
  }

  // Com o grupo já escolhido, falta só o nome. Sem ele, o teclado do celular abriria por cima do que se escolhe primeiro.
  const naOrdem = ordemDePreencher(lista);
  const antesDoNome = naOrdem.slice(0, naOrdem.indexOf(daNome!)).filter((c) => !texto(c.id));
  const jaUsadas = (c: CampoLista) => opcoesDe(c, lista, itens, Object.fromEntries(campos.map((x) => [x.id, texto(x.id)])));

  const digitar = (id: string, rotulo: string, resto: object = {}) => (
    <Campo key={id} name={id} rotulo={rotulo} value={texto(id)} erro={erros[id] ?? null} onChange={(e) => escrever(id, e.target.value)} {...resto} />
  );
  const escolher = (id: string, rotulo: string, opcoes: { id: string; nome: string }[]) => (
    <Escolha key={id} rotulo={rotulo} valor={texto(id)} opcoes={opcoes} erro={erros[id] ?? null} aoEscolher={(v) => escrever(id, v)} />
  );

  function desenhar(campo: CampoLista): ReactNode {
    const c = campo.obrigatorio && campo !== daNome ? { ...campo, nome: `${campo.nome} (obrigatório)` } : campo;
    switch (c.tipo) {
      case 'texto': return digitar(c.id, c.nome, { 'data-foco-inicial': (campo === daNome && antesDoNome.length === 0) || undefined });
      case 'numero': return digitar(c.id, c.nome, { inputMode: 'decimal' });
      case 'data': return digitar(c.id, c.nome, { type: 'date', max: '9999-12-31' });
      case 'escolha': return (
        <Opcoes key={c.id} rotulo={c.nome} valor={texto(c.id)} opcoes={jaUsadas(c)} corDe={(o) => corDaOpcao(c, o)} focoInicial={campo === antesDoNome[0]} erro={erros[c.id]} aoEscolher={(v) => escrever(c.id, v)} />
      );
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
        const atual = lerQuantidade(texto(PEDIDA));
        const passo = (n: 1 | -1) => escrever(PEDIDA, mostrarQuantidade(Math.min(MAXIMO_MILESIMOS, Math.max(1000, (atual ?? 0) + n * 1000))));
        return [
          <div key={PEDIDA} className={doItem.quantidade}>
            <button type="button" aria-label="Menos um" aria-disabled={(atual ?? 0) <= 1000} onClick={() => { if ((atual ?? 0) > 1000) passo(-1); }}><Icone nome="menos" /></button>
            {digitar(PEDIDA, c.nome, { inputMode: 'decimal' })}
            <button type="button" aria-label="Mais um" onClick={() => passo(1)}><Icone nome="mais" /></button>
          </div>,
          lista.unidades.length > 0 && <Opcoes key={UNIDADE} fixas rotulo="Unidade" valor={texto(UNIDADE)} opcoes={lista.unidades} aoEscolher={(u) => escrever(UNIDADE, u)} />,
        ];
      }
    }
  }

  return (
    <form ref={form} className={estilos.semBorda} onSubmit={salvar} noValidate>
      {naOrdem.map((c) => (c === daNome ? <div key={c.id} data-nome className={doItem.nome}>{desenhar(c)}</div> : desenhar(c)))}
      {item || verData || mexeu(DATA) || erros[DATA]
        ? digitar(DATA, 'Data do pedido', { type: 'date', max: '9999-12-31' })
        : <button type="button" className={doItem.elo} onClick={() => setVerData(true)}>Mudar a data do pedido ({texto(DATA) === hoje() ? 'hoje' : mostrarData(texto(DATA))})</button>}
      <div className={doItem.pe}>
        <p role="status" className={doItem.incluido}>{incluidos.length > 0 && <><Icone nome="check" /><span>{incluidos[0]} entrou na lista{incluidos.length > 1 && ` (${incluidos.length} até agora)`}</span></>}</p>
        <Botao type="submit" principal>{item ? 'Salvar' : 'Incluir item'}</Botao>
        {item && <Botao onClick={aoExcluir}>Excluir item</Botao>}
      </div>
    </form>
  );
}
