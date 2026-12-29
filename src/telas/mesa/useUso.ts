// Tudo o que dá para fazer com uma lista, para qualquer tela que a mostre: a coluna do quadro, a tabela, o calendário…
import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type RefObject } from 'react';
import { gruposFechados, lembrarGrupo } from '../../dados/grupos';
import {
  baixarTudo, criarItem, darBaixa, desfazerBaixa, editarItem, excluirItem, levarItem, recuperarItem, restaurar, somarPedido, trazerItem, type Ref,
} from '../../dados/itens';
import { mudarJeito, salvarEstrutura } from '../../dados/listas';
import { useItens } from '../../dados/useItens';
import { mudarVisao, useVisoes } from '../../dados/visoes';
import { agrupar } from '../../dominio/agrupamento';
import { etapasDe, extrasDe, IMPORTANTE, importante, notaDe } from '../../dominio/dia';
import { ativos, campoNome, incluirCampo, naTela, type Estrutura } from '../../dominio/estrutura';
import { concluidoPeloServidor, situacao, tituloItem } from '../../dominio/item';
import { comOpcao, corDaOpcao, opcoesDe } from '../../dominio/opcoes';
import { papelNaLista, podeMudarVisao } from '../../dominio/permissao';
import { lerQuantidade, mostrarQuantidade } from '../../dominio/quantidade';
import type { Campo, Item, Jeito, Lista, Valor } from '../../dominio/tipos';
import { chaveNivel, comparador, diaDe, lugarDe, LUGAR, lugarEntre, niveisDe, passa, pintura, resumo, type Ver } from '../../dominio/ver';
import { useHoje } from '../../ui/useHoje';
import { SEM_PESSOA, mostrarValor, type Nomes } from '../lista/textos';
import { useListaParada } from '../lista/useListaParada';
import { nomeDe, porNome } from '../pessoas/Papeis';
import { useMesa, type Leva } from './contexto';
import { useVer } from './useVer';
import { chave, COMO_ESCREVI, DATA, jaVem, lerCampos, novoId, PEDIDA, separarQuanto, UNIDADE, UNIDADES, type DadosItem } from './valores';
import { guardarEscrito } from '../../ui/useEscrito';
import { lerColado, separarLinhas } from './colar';

/** O item novo pode cair num grupo fora da tela: leva a tela até ele e o acende por um instante. */
/** O banco pode levar um instante para devolver o item: tenta de novo por até um segundo. */
function mostrarChegada(id: string, vezes = 16) {
  setTimeout(() => {
    const el = document.querySelector<HTMLElement>(`#mesa [data-item="${id}"]`);
    if (!el) return void (vezes > 1 && mostrarChegada(id, vezes - 1));
    const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView?.({ block: 'nearest', behavior: calmo ? 'auto' : 'smooth' });
    el.animate?.([{ backgroundColor: 'var(--leve)' }, { backgroundColor: 'var(--leve)', offset: 0.6 }, {}], { duration: 1600, easing: 'ease-out' });
  }, 60);
}

export type Uso = ReturnType<typeof useUsoDaLista>;
export interface Opcao { id: string; nome: string; cor?: number }

const estruturaDe = ({ campos, agrupamento, unidades, temQuantidade }: Lista): Estrutura => ({ campos, agrupamento, unidades, temQuantidade });
/** O que a visão acrescenta ao item incluído nela: a estrela, no Importante; e o que fazer com ele, como pôr no Meu Dia. */
export interface Mais { valores?: Record<string, Valor>; depois?: (id: string, nome: string) => void }
const DESCONHECIDA = { nome: SEM_PESSOA, fotoUrl: '' };

/**
 * `inteira`: a tela da lista, com concluídos e visões. `fonte`: de onde as visões que juntam listas tiram os itens; o filtro
 * da lista não vale para elas. `feitos`: o mesmo, com os concluídos.
 */
export function useUsoDaLista(lista: Lista, raiz: RefObject<HTMLElement | null>, inteira: boolean | 'fonte' | 'feitos') {
  const mesa = useMesa();
  const { avisar, jan, atual: { eu, membros, empresa } } = mesa;
  // Arquivada é só leitura para todos. Sem papel, a lista está saindo da tela: até lá, também.
  const papel = (!lista.arquivada && papelNaLista(lista, eu)) || 'leitor';
  const edita = papel === 'editor' || papel === 'organizador';
  const baixa = papel !== 'leitor';
  const configura = eu.organizador && !lista.arquivada;
  const hoje = diaDe(useHoje());
  const fonte = inteira === 'fonte' || inteira === 'feitos';

  const [verFeitos, setVerFeitos] = useState(false);
  const [verExcluidos, setVerExcluidos] = useState(false);
  // Mexer numa coluna alcança também os concluídos e as visões guardadas, mesmo a partir do quadro.
  const tudo = inteira === true || (jan?.qual === 'coluna' && jan.lista === lista.id);
  const base: Ref = { empresaId: empresa.id, listaId: lista.id };
  const dados = useItens(base, { verExcluidos: verExcluidos && edita, verConcluidos: tudo || verFeitos || inteira === 'feitos' });
  const { refs, listasRef } = dados;
  const nomes = useMemo<Nomes>(() => ({ lista, pessoas: new Map([...membros].map(([uid, m]) => [uid, nomeDe(m)])), refs, listasRef }), [lista, membros, refs, listasRef]);
  const nome = (i: Pick<Item, 'valores'>) => tituloItem(i, lista, refs, listasRef);
  const ref: Ref = { ...base, titulo: nome };

  const porId = useMemo(() => new Map([...dados.excluidos, ...dados.concluidos, ...dados.abertos].map((i) => [i.id, i])), [dados.excluidos, dados.concluidos, dados.abertos]);
  const itens = useMemo(() => [...dados.abertos, ...dados.concluidos], [dados.abertos, dados.concluidos]);
  const parada = useListaParada(raiz, porId, dados);
  const { paradas, concluidos } = parada;
  /** O que a tela mostra em aberto: também o que esta pessoa acabou de concluir e ainda não saiu do lugar. */
  const abertos = useMemo(
    () => (paradas.size === 0 ? dados.abertos : [...dados.abertos.filter((i) => !paradas.has(i.id)), ...[...paradas.values()].map((p) => p.item)]), [dados.abertos, paradas],
  );

  // ---- O jeito de ver ----
  const visoes = useVisoes(base, tudo);
  const { ver, visao, base: verBase, mexida, mudar, abrir, guardada } = useVer(lista, visoes, configura);
  const [busca, setBusca] = useState('');
  /** A lista com os grupos que valem na tela. Só para mostrar: o que se grava é sempre a `lista`. */
  const vista = useMemo(() => ({ ...lista, agrupamento: niveisDe(ver, lista) }), [lista, ver]);
  const oNome = campoNome(lista.campos);
  const todas = useMemo(() => naTela(lista.campos), [lista]);
  const colunas = useMemo(() => todas.filter((c) => c !== oNome && !c.escondido && !ver.esconde.includes(c.id)), [todas, oNome, ver]);
  const quantidade = colunas.find((c) => c.tipo === 'quantidade');

  const texto = (i: Pick<Item, 'valores'>, c: Campo) => mostrarValor(c, i.valores[c.id], nomes) ?? '';
  const acha = chave(busca);
  /** Tem este texto, já sem acento, no nome, nas colunas, nas etapas ou na anotação? */
  const casaCom = (i: Item, q: string) => [nome(i), notaDe(i), ...etapasDe(i).map((e) => e.texto), ...ativos(lista.campos).map((c) => texto(i, c))].some((t) => chave(t).includes(q));
  const aparece = (i: Item) => passa(ver, i, lista, hoje) && (!acha || casaCom(i, acha));
  const comparar = comparador(ver, lista, texto);
  const porOrdem = (a: Item, b: Item) => comparar(a, b) || lugarDe(a) - lugarDe(b) || (a.id < b.id ? -1 : 1);
  const vistos = useMemo(() => abertos.filter(aparece).sort(porOrdem), [abertos, ver, acha, nomes, hoje]);
  const feitos = useMemo(() => concluidos.filter(aparece), [concluidos, ver, acha, nomes, hoje]);
  const grupos = useMemo(() => agrupar(vistos, vista, refs, listasRef, nomes.pessoas), [vistos, vista, refs, listasRef, nomes]);

  // ---- Itens ----
  const vivo = (i: Item) => porId.get(i.id) ?? i;
  const seFalhar = (fazer: () => void) => { try { fazer(); } catch (erro) { avisar(erro instanceof RangeError ? erro.message : 'Não foi possível fazer isso. Tente de novo.'); if (!(erro instanceof RangeError)) console.error(erro); } };

  /** Uma baixa pedida e que a tela ainda não mostrou: um toque duplo não pode dar duas. */
  const pedidas = useRef(new Map<string, string>());
  function baixar(item: Item, milesimos: number | 'tudo') {
    const i = vivo(item);
    if (!baixa || pedidas.current.get(i.id) === i.ultimo.id || situacao(i).concluido) return;
    const feita = milesimos === 'tudo' ? baixarTudo(ref, i) : darBaixa(ref, i, milesimos);
    if (!feita) return;
    pedidas.current.set(i.id, i.ultimo.id);
    const depois = { ...i, baixada: i.baixada + feita.quantidade };
    const concluiu = situacao(depois).concluido;
    if (concluiu) parada.parar(i, depois);
    avisar(concluiu ? `${nome(i)}: feito` : `Baixa de ${mostrarQuantidade(feita.quantidade)} em ${nome(i)}`, { rotulo: 'Desfazer', fazer: () => desfazerBaixa(ref, agora.current(i), feita) });
  }
  const agora = useRef(vivo);
  useEffect(() => { agora.current = vivo; });

  function voltar(item: Item) {
    const i = vivo(item);
    if (!edita || pedidas.current.get(i.id) === i.ultimo.id) return;
    pedidas.current.set(i.id, i.ultimo.id);
    parada.vaiAndar(i.id);
    restaurar(ref, i);
    avisar(`${nome(i)} voltou para a lista`);
  }

  /** A opção escrita na hora entra também no campo, para continuar aqui quando nenhum item a usar mais. Só quem organiza muda os campos; para os outros, vale o que está nos itens. */
  function guardarOpcoes(valores: Record<string, Valor>) {
    if (!configura) return;
    const falta = (c: Campo) => { const v = valores[c.id]; return c.tipo === 'escolha' && typeof v === 'string' && !(c.opcoes ?? []).includes(v); };
    if (!lista.campos.some(falta)) return;
    try {
      salvarEstrutura(lista, { ...estruturaDe(lista), campos: lista.campos.map((c) => (falta(c) ? comOpcao(c, valores[c.id] as string) : c)) });
    } catch (erro) { console.error(erro); } // o item vale do mesmo jeito
  }

  function mudarItem(item: Item, mudou: Partial<DadosItem>, diz?: string) {
    const i = vivo(item);
    if (!edita || i.excluidoEm) return;
    const antes: Partial<DadosItem> = {
      ...(mudou.valores && { valores: Object.fromEntries(Object.keys(mudou.valores).map((k) => [k, i.valores[k] ?? null])) }),
      ...(mudou.unidade !== undefined && { unidade: i.unidade }), ...(mudou.dataPedido !== undefined && { dataPedido: i.dataPedido }),
    };
    seFalhar(() => {
      if (mudou.valores) guardarOpcoes(mudou.valores);
      const { pedida, ...resto } = mudou;
      if (Object.keys(resto).length > 0) editarItem(ref, i, resto);
      // Soma, e não troca: se outra pessoa mudar o pedido ao mesmo tempo, as duas mudanças valem.
      if (pedida !== undefined && pedida !== i.pedida) somarPedido(ref, i, pedida - i.pedida);
      const sumiu = !fonte && !passa(ver, { valores: { ...i.valores, ...mudou.valores } }, lista, hoje) && passa(ver, i, lista, hoje);
      const recado = sumiu ? `${nome(i)} mudou e saiu do filtro.` : diz;
      if (recado) avisar(recado, { rotulo: 'Desfazer', fazer: () => editarItem(ref, agora.current(i), antes) });
    });
  }

  const estrelar = (i: Item) => mudarItem(i, { valores: { [IMPORTANTE]: importante(vivo(i)) ? null : true } });
  const noDia = (i: Pick<Item, 'id'>) => mesa.dia.itens[i.id]?.d === hoje;
  /** Põe ou tira do Meu Dia, que é só desta pessoa: quem só vê a lista também pode. */
  function virarDia(i: Item) {
    const n = nome(i);
    const [por, tirar] = [() => mesa.dia.por(lista.id, i.id, n), () => mesa.dia.tirar(i.id, n)];
    if (noDia(i)) { tirar(); avisar(`${n} saiu do Meu Dia`, { rotulo: 'Desfazer', fazer: por }); } else { por(); avisar(`${n} está no Meu Dia`, { rotulo: 'Desfazer', fazer: tirar }); }
  }

  /** O que já vem num item novo. A unidade é a do último incluído: quase sempre se repete. */
  function jaVeio(): Record<string, string> {
    const ultimo = itens.reduce<Item | null>((a, b) => (!a || (b.criadoEm?.toMillis() ?? Infinity) > (a.criadoEm?.toMillis() ?? Infinity) ? b : a), null);
    return { ...jaVem(lista, eu.uid), ...(ultimo && lista.unidades.includes(ultimo.unidade) && { [UNIDADE]: ultimo.unidade }) };
  }
  /** O escrito, com a quantidade tirada do nome: "Pistache 3 caixas A" é Pistache, 3 caixas A. */
  function entender(escrito: Record<string, string>): Record<string, string> {
    const q = lista.temQuantidade && oNome?.tipo === 'texto' && !escrito[COMO_ESCREVI] ? separarQuanto(escrito[oNome.id] ?? '', lista.unidades) : null;
    return q ? { ...escrito, [oNome!.id]: q.nome, [PEDIDA]: q.pedida, [UNIDADE]: q.unidade } : escrito;
  }
  /** Inclui a partir do que a pessoa escreveu, por campo. Devolve o que falta ou não serve, ou nulo se entrou. */
  function incluirEscrito(escrito: Record<string, string>, mais: Mais = {}): Record<string, string> | null {
    const textos = { ...jaVeio(), ...entender(escrito) };
    const { valores, erros } = lerCampos(lista, (id) => textos[id] ?? '');
    const pedida = lista.temQuantidade ? lerQuantidade(textos[PEDIDA]!) : 1000;
    if (pedida === null) erros[PEDIDA] = 'Digite um número, como 2 ou 2,5.';
    if (Object.keys(erros).length > 0) return erros;
    return incluir({ valores: { ...valores, ...mais.valores }, pedida: pedida!, unidade: lista.temQuantidade ? textos[UNIDADE]! : '', dataPedido: textos[DATA] }, mais.depois) ? null : {};
  }

  /** Uma linha colada, lida campo a campo. `problemas`: o que não dá para entender, com a coluna de onde veio (-1: falta). */
  function lerLinha(e: Estrutura, linha: string[], campos: (Campo | undefined)[], partida: Record<string, string>) {
    const textos = { ...partida };
    const problemas: { coluna: number; texto: string }[] = [];
    linha.forEach((t, n) => {
      const c = campos[n];
      if (!c || !t.trim()) return;
      const lido = lerColado(c, t, { opcoes: opcoes(c), unidades: e.unidades });
      const o = `“${t.trim()}”`;
      if (c.tipo === 'quantidade' && !lido[PEDIDA]) problemas.push({ coluna: n, texto: `${c.nome}: ${o} não é um número` });
      else if (c.tipo === 'data' && !lido[c.id]) problemas.push({ coluna: n, texto: `${c.nome}: ${o} não é uma data, como 24/12` });
      else if ((c.tipo === 'pessoa' || c.tipo === 'referencia') && !lido[c.id]) problemas.push({ coluna: n, texto: `${c.nome}: não achei ${o}` });
      Object.assign(textos, lido);
    });
    const { valores, erros } = lerCampos(e, (id) => textos[id] ?? '');
    for (const id of Object.keys(erros)) {
      const coluna = campos.findIndex((c) => c?.id === id);
      const t = linha[coluna]?.trim();
      const c = e.campos.find((x) => x.id === id)!;
      if (coluna >= 0 && problemas.some((p) => p.coluna === coluna)) continue;
      problemas.push({ coluna, texto: !t ? `falta ${c.nome}` : c.tipo === 'numero' ? `${c.nome}: “${t}” não é um número` : `${c.nome}: ${erros[id]!.replace(/\.$/, '')}` });
    }
    return { textos, valores, problemas };
  }
  /** O que cada linha tem de errado, antes de incluir. */
  function conferirLinhas(linhas: string[][], campos: (Campo | undefined)[], criar: Campo[] = []) {
    const e = criar.reduce((x, c) => incluirCampo(x, c), estruturaDe(lista));
    const vem = jaVeio();
    return linhas.map((l) => lerLinha(e, l, campos, vem).problemas);
  }

  /** Várias linhas coladas, como de uma planilha: um item por linha, na ordem das colunas da tela. Devolve quantos entraram. */
  function incluirLinhas(linhas: string[][], campos: (Campo | undefined)[], comeca: Record<string, string> = {}, criar: Campo[] = []): { entraram: number; ficaram: number } {
    const novos: string[] = [];
    const ficaram: string[] = [];
    let e = criar.reduce((x, c) => incluirCampo(x, c), estruturaDe(lista));
    if (e.temQuantidade && e.unidades.length === 0) e = { ...e, unidades: UNIDADES };
    seFalhar(() => {
      const vem = jaVeio();
      for (const linha of linhas) {
        const { textos, valores, problemas } = lerLinha(e, linha, campos, { ...vem, ...comeca });
        if (problemas.length > 0) { ficaram.push(`${linha[campos.findIndex((c) => c?.id === oNome?.id)]?.trim() || 'linha sem nome'} (${problemas[0]!.texto})`); continue; }
        e = { ...e, campos: e.campos.map((c) => { const v = valores[c.id]; return c.tipo === 'escolha' && typeof v === 'string' ? comOpcao(c, v) : c; }) };
        novos.push(criarItem(ref, { valores: { ...valores, [LUGAR]: Date.now() + novos.length }, pedida: e.temQuantidade ? lerQuantidade(textos[PEDIDA]!) ?? 1000 : 1000, unidade: e.temQuantidade ? textos[UNIDADE] || e.unidades[0]! : '' }));
      }
      if (configura && novos.length > 0) salvarEstrutura(lista, e);
    });
    const fora = ficaram.length > 0 && `Ficou de fora: ${ficaram[0]}${ficaram.length > 1 ? ` e mais ${ficaram.length - 1}` : ''}`;
    if (novos.length > 0) {
      avisar(`${novos.length === 1 ? '1 item entrou' : `${novos.length} itens entraram`} em ${lista.nome}${fora ? `. ${fora}` : ''}`, {
        rotulo: 'Desfazer', fazer: () => novos.forEach((id) => { const i = achar.current(id); if (i && !i.excluidoEm) excluirItem(ref, i); }),
      });
    } else if (fora) avisar(`Nada entrou. ${fora}`);
    return { entraram: novos.length, ficaram: ficaram.length };
  }
  const achar = useRef((id: string) => porId.get(id));
  useEffect(() => { achar.current = (id) => porId.get(id); });
  /** Colou mais de uma linha onde se escreve um item novo? Então são vários itens. */
  function colarVarios(ev: ClipboardEvent, comeca: Record<string, string>): boolean {
    const linhas = separarLinhas(ev.clipboardData.getData('text/plain'));
    if (linhas.length < 2 || oNome?.tipo !== 'texto') return false;
    ev.preventDefault();
    const campos = [oNome, ...colunas];
    if (conferirLinhas(linhas.slice(0, 500), campos).some((p) => p.length > 0)) {
      // Alguma linha não dá para entender: a janela da planilha mostra qual e por quê, com o texto para acertar.
      guardarEscrito(`${eu.uid} planilha ${lista.id}`, ev.clipboardData.getData('text/plain'));
      mesa.abrirJan({ qual: 'planilha', lista: lista.id });
    } else incluirLinhas(linhas.slice(0, 500), campos, comeca);
    return true;
  }

  function incluir({ valores, ...resto }: Omit<DadosItem, 'dataPedido'> & Partial<DadosItem>, depois?: Mais['depois']): boolean {
    try {
      guardarOpcoes(valores);
      const id = criarItem(ref, { ...resto, valores });
      depois?.(id, nome({ valores }));
      mostrarChegada(id);
      if (!fonte && !passa(ver, { valores }, lista, hoje)) avisar(`${nome({ valores })} entrou na lista, mas o filtro não deixa aparecer.`, { rotulo: 'Mostrar tudo', fazer: () => setVer({ ...ver, so: {} }) });
      return true;
    } catch (erro) { avisar(erro instanceof RangeError ? erro.message : 'Não foi possível incluir. Tente de novo.'); return false; }
  }

  function excluir(item: Item) {
    const i = vivo(item);
    excluirItem(ref, i);
    avisar(`${nome(i)} excluído`, { rotulo: 'Desfazer', fazer: () => recuperarItem(ref, i) });
  }

  /** Põe o item entre dois vizinhos e, se vier, com os valores do grupo onde caiu. */
  function porEntre(item: Item, antes: Item | undefined, depois: Item | undefined, valores: Record<string, Valor> = {}, diz?: string) {
    const novos = Object.fromEntries(Object.entries(valores).filter(([k, v]) => (item.valores[k] || null) !== (v || null)));
    const muda = !ver.ordem && (antes || depois) && antes?.id !== item.id && depois?.id !== item.id;
    if (!muda && Object.keys(novos).length === 0) return;
    mudarItem(item, { valores: { ...novos, ...(muda && { [LUGAR]: lugarEntre(antes && lugarDe(antes), depois && lugarDe(depois)) }) } }, Object.keys(novos).length > 0 ? diz : undefined);
  }

  // ---- A lista ----
  const listaAgora = useRef(lista);
  useEffect(() => { listaAgora.current = lista; });
  /** Muda campos, grupos ou unidades, para todos. Devolve se deu certo. */
  function mudarLista(mudar: (e: Estrutura) => Estrutura, diz?: string): boolean {
    const antes = estruturaDe(lista);
    try { salvarEstrutura(lista, mudar(antes)); } catch (erro) {
      avisar(erro instanceof RangeError ? erro.message : 'Não foi possível mudar a lista. Tente de novo.');
      if (!(erro instanceof RangeError)) console.error(erro);
      return false;
    }
    if (diz) avisar(diz, { rotulo: 'Desfazer', fazer: () => seFalhar(() => salvarEstrutura(listaAgora.current, antes)) });
    return true;
  }
  const mudarCara = (j: { [K in keyof Jeito]?: Jeito[K] | null }) => mudarJeito(lista, j);

  /** Em "Todos os itens", grupos e ordem são da lista, para todos. Filtro e tabela ou quadro são só de quem está olhando. */
  function setVer(v: Ver) {
    if (visao || !configura) return mudar(v);
    const niveis = niveisDe(v, lista);
    const daLista = lista.agrupamento.map(chaveNivel).join();
    if (niveis.map(chaveNivel).join() !== daLista) mudarLista((e) => ({ ...e, agrupamento: niveis }));
    if ((v.ordem?.campoId ?? '') !== (ver.ordem?.campoId ?? '') || v.ordem?.desc !== ver.ordem?.desc) mudarCara({ ordem: v.ordem });
    mudar({ ...v, grupos: null, ordem: verBase.ordem });
  }

  // ---- Levar para outra lista ----
  /** Casa os campos pelo nome. O que a outra lista não tem onde guardar volta em `sobra`: nada se perde sem perguntar. */
  function casar(item: Item, para: Lista, dela?: Pick<Nomes, 'refs' | 'listasRef'>): Leva | string {
    const i = vivo(item);
    const nomeLa = campoNome(para.campos);
    if (!nomeLa) return `A lista ${para.nome} não tem um campo de texto para o nome do item.`;
    const valores: Item['valores'] = extrasDe(i);
    const sobra: Leva['sobra'] = [];
    if (nomeLa.tipo === 'texto') valores[nomeLa.id] = nome(i);
    else {
      const mesma = oNome?.tipo === 'referencia' && oNome.listaRef === nomeLa.listaRef ? i.valores[oNome.id] : undefined;
      const la = dela?.listasRef.get(nomeLa.listaRef ?? '');
      const achado = mesma ?? [...(dela?.refs.get(nomeLa.listaRef ?? '')?.values() ?? [])].find((x) => !x.excluidoEm && la && chave(tituloItem(x, la, dela!.refs, dela!.listasRef)) === chave(nome(i)))?.id;
      if (!achado) return `Em ${para.nome}, os itens vêm da lista ${nomeLa.listaRefNome ?? 'de outra lista'}, e ${nome(i)} não está nela.`;
      valores[nomeLa.id] = achado;
    }
    for (const c of ativos(lista.campos)) {
      if (c === oNome) continue;
      if (c.tipo === 'quantidade') {
        if (!para.temQuantidade && (i.pedida !== 1000 || i.baixada > 0)) sobra.push({ id: c.id, nome: c.nome, texto: `${mostrarQuantidade(i.pedida)} ${i.unidade}`.trim() + (i.baixada > 0 ? `, já saíram ${mostrarQuantidade(i.baixada)}` : '') });
        continue;
      }
      const v = i.valores[c.id];
      const t = texto(i, c);
      if (v === null || v === undefined || v === false || !t) continue;
      const la = ativos(para.campos).find((k) => k !== nomeLa && chave(k.nome) === chave(c.nome));
      if (la && la.tipo === c.tipo && la.listaRef === c.listaRef) valores[la.id] = v;
      else if (la && (la.tipo === 'texto' || (la.tipo === 'escolha' && c.tipo !== 'data'))) valores[la.id] = t;
      else sobra.push({ id: c.id, nome: c.nome, texto: c.tipo === 'marcacao' ? 'Sim' : t });
    }
    return { item: i, de: lista, para, nome: nome(i), valores, sobra };
  }
  function levar({ item, para, nome: n, valores, sobra }: Leva, criarLa: boolean) {
    seFalhar(() => {
      const vao = { ...valores };
      let comQuantidade = para.temQuantidade;
      if (criarLa && sobra.length > 0) {
        let e = estruturaDe(para);
        for (const s of sobra) {
          const { removido: _, ordem: __, obrigatorio: ___, ...igual } = lista.campos.find((c) => c.id === s.id)!;
          const novo = { ...igual, id: novoId() };
          e = incluirCampo(e, novo);
          if (igual.tipo === 'quantidade') { comQuantidade = true; if (e.unidades.length === 0) e = { ...e, unidades: lista.unidades }; } else vao[novo.id] = item.valores[s.id] ?? null;
        }
        salvarEstrutura(para, e);
      }
      const refPara: Ref = { empresaId: empresa.id, listaId: para.id, titulo: () => n };
      const novo = levarItem(ref, refPara, item, { valores: vao, pedida: comQuantidade ? item.pedida : 1000, unidade: comQuantidade ? item.unidade || para.unidades[0] || '' : '' }, comQuantidade ? item.baixada : 0);
      const pede = ativos(para.campos).find((c) => c.obrigatorio && !vao[c.id]);
      // No Meu Dia o item continua, com o código que ganhou na outra lista.
      const noDia = mesa.dia.itens[item.id]?.d === hoje;
      if (noDia) mesa.dia.por(para.id, novo, n, item.id);
      avisar(`${n} foi para ${para.nome}${pede ? `. Falta preencher ${pede.nome}` : ''}`, { rotulo: 'Desfazer', fazer: () => { trazerItem(ref, refPara, item, novo); if (noDia) mesa.dia.por(lista.id, item.id, n, novo); } });
    });
  }

  /** Solto aqui, vindo de outra lista. `daqui`: os valores do grupo onde caiu; `antes` e `depois`: entre quais itens. */
  function receber(de: Uso, item: Item, daqui: Record<string, Valor>, antes?: Item, depois?: Item) {
    const leva = de.casar(item, lista, nomes);
    if (typeof leva === 'string') return avisar(leva);
    const completa = { ...leva, valores: { ...leva.valores, ...Object.fromEntries(Object.entries(daqui).filter(([, v]) => v !== null)), ...(!ver.ordem && (antes || depois) && { [LUGAR]: lugarEntre(antes && lugarDe(antes), depois && lugarDe(depois)) }) } };
    if (completa.sobra.length > 0) mesa.abrirJan({ qual: 'levar', lista: de.lista.id, leva: completa });
    else de.levar(completa, false);
  }

  // ---- Selecionar vários ----
  /** O que se escrevia na linha do primeiro item, para a linha do grupo continuar. */
  const rascunho = useRef<{ lista: string; v: Record<string, string> } | null>(null);
  const [selecao, setSelecao] = useState<ReadonlySet<string> | null>(null);
  const selecionar = (id: string) => setSelecao((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  const selecionados = selecao ? [...selecao].flatMap((id) => { const i = porId.get(id); return i && !i.excluidoEm ? [i] : []; }) : [];
  /** Faz com cada um, e o "Desfazer" vale para todos. */
  function comTodos(diz: string, fazer: (i: Item) => (() => void) | null) {
    const voltas = selecionados.flatMap((i) => { try { return fazer(i) ?? []; } catch (erro) { console.error(erro); return []; } });
    setSelecao(null);
    if (voltas.length > 0) avisar(`${voltas.length === 1 ? '1 item' : `${voltas.length} itens`}: ${diz}`, { rotulo: 'Desfazer', fazer: () => voltas.forEach((v) => v()) });
  }
  const emTodos = {
    baixar: () => comTodos('baixa feita', (i) => { if (situacao(i).concluido) return null; const b = baixarTudo(ref, i); return b && (() => desfazerBaixa(ref, agora.current(i), b)); }),
    excluir: () => comTodos('excluídos', (i) => { excluirItem(ref, i); return () => recuperarItem(ref, i); }),
    mudar: (c: Campo, valor: Valor) => {
      guardarOpcoes({ [c.id]: valor });
      comTodos(`${c.nome} mudou`, (i) => { const antes = i.valores[c.id] ?? null; if (antes === valor) return null; editarItem(ref, i, { valores: { [c.id]: valor } }); return () => editarItem(ref, agora.current(i), { valores: { [c.id]: antes } }); });
    },
  };

  // ---- Grupos fechados, neste aparelho ----
  const [, redesenhar] = useState(0);
  const fechados = gruposFechados(lista.id);
  const virar = (k: string, estavaAberto: boolean) => { lembrarGrupo(lista.id, k, !estavaAberto); redesenhar((n) => n + 1); };

  // ---- Atalhos para campos ----
  const novoCampo = (c: Omit<Campo, 'id'>, diz = `Coluna ${c.nome} criada`) => { 
    const id = novoId();
    // Quantidade sem unidade nenhuma deixaria "2" sem dizer de quê.
    const unidades = c.tipo === 'quantidade' && lista.unidades.length === 0 ? UNIDADES : null;
    return mudarLista((e) => ({ ...incluirCampo(e, { ...c, id }), ...(unidades && { unidades }) }), diz) ? id : null;
  };
  const criarSituacao = () => novoCampo({ nome: 'Situação', tipo: 'escolha', opcoes: ['A fazer', 'Fazendo', 'Esperando'], cores: { 'A fazer': 5, Fazendo: 2, Esperando: 3 } });
  const criarOpcao = (campo: Campo, opcao: string) => mudarLista((e) => ({ ...e, campos: e.campos.map((c) => (c.id === campo.id ? comOpcao(c, opcao) : c)) }), `Opção ${opcao} criada`);
  /** Troca uma opção por outra em todos os itens que a usam. Vazio: tira. */
  /** Opções ou unidades com outro nome (ou, vazio, tiradas): os itens, o filtro da tela e as visões guardadas acompanham. */
  function trocarOpcoes(campo: Campo, trocas: Record<string, string>) {
    const marcas = new Map<string, string | null>();
    for (const [de, para] of Object.entries(trocas)) marcas.set(resumo(de), para ? resumo(para) : null);
    if (marcas.size === 0) return;
    for (const i of itens) {
      const de = campo.tipo === 'quantidade' ? i.unidade : i.valores[campo.id];
      if (typeof de !== 'string' || !Object.hasOwn(trocas, de)) continue;
      seFalhar(() => editarItem(ref, vivo(i), campo.tipo === 'quantidade' ? { unidade: trocas[de]! } : { valores: { [campo.id]: trocas[de] || null } }));
    }
    const comNovas = (v: Ver): Ver | null => {
      const { [campo.id]: antes, ...so } = v.so;
      if (!antes?.some((m) => marcas.has(m))) return null;
      const novas = [...new Set(antes.flatMap((m) => (marcas.has(m) ? marcas.get(m) ?? [] : [m])))];
      return { ...v, so: novas.length > 0 ? { ...so, [campo.id]: novas } : so };
    };
    for (const v of visoes.visoes) { const novo = comNovas(v.ver); if (novo && podeMudarVisao(v, eu, edita)) seFalhar(() => mudarVisao(base, v, { ver: novo })); }
    const daTela = comNovas(ver);
    if (daTela && (!visao || mexida)) mudar(daTela);
  }

  // ---- Opções de um campo ----
  /** O que dá para escolher num campo, com o nome que a pessoa lê. `preenchido`: os valores do item, para as que costumam andar juntas virem primeiro. */
  function opcoes(c: Campo, preenchido: Record<string, string> = {}): Opcao[] {
    if (c.tipo === 'pessoa') return [...membros.values()].sort(porNome).map((m) => ({ id: m.uid, nome: nomeDe(m) }));
    if (c.tipo === 'marcacao') return [{ id: 'sim', nome: c.nome }];
    if (c.tipo !== 'referencia') return opcoesDe(c, lista, itens, preenchido).map((o) => ({ id: o, nome: o, cor: corDaOpcao(c, o) }));
    const origem = listasRef.get(c.listaRef ?? '');
    if (!origem) return [];
    return [...(refs.get(origem.id)?.values() ?? [])].filter((i) => !i.excluidoEm).map((i) => ({ id: i.id, nome: tituloItem(i, origem, refs, listasRef) }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }));
  }

  /** Um item novo na lista de onde um campo puxa, só com o nome. Devolve o código dele. */
  const criarNaOrigem = (origem: Lista, campoId: string, texto: string): string | null => {
    try { return criarItem({ empresaId: empresa.id, listaId: origem.id, titulo: () => texto }, { valores: { [campoId]: texto }, pedida: 1000, unidade: origem.unidades[0] ?? '' }); } catch { return null; }
  };

  const tudoFeito = abertos.length === 0 && concluidos.length > 0;
  return {
    lista, vista, papel, edita, baixa, comBaixa: !lista.jeito?.semBaixa, configura, hoje, dados, nomes, ref, base, itens, porId, abertos, concluidos, paradas,
    vistos, feitos, grupos, colunas, todas, oNome, quantidade, haMais: parada.haMais, parada,
    ver, visao, visoes: visoes.visoes, mexida, verBase, setVer, abrirVisao: abrir, guardada, busca, setBusca, aparece, comparar: porOrdem,
    verFeitos, setVerFeitos, verExcluidos, setVerExcluidos,
    concluidaEm: tudoFeito && concluidos.every(concluidoPeloServidor) ? lista.concluidaEm?.toDate() : undefined, tudoFeito,
    nome, texto, casaCom, pinta: (i: Item) => pintura(lista, i, hoje), quem: (uid: string) => membros.get(uid) ?? DESCONHECIDA, opcoes,
    rascunho, selecao, setSelecao, selecionar, selecionados, emTodos, fechados, virar, novoCampo, criarSituacao, criarOpcao, trocarOpcoes, receber,
    jaVeio, entender, incluirEscrito, incluirLinhas, conferirLinhas, colarVarios, baixar, voltar, mudarItem, estrelar, noDia, virarDia, incluir, excluir, porEntre, casar, levar, mudarLista, mudarCara, seFalhar, criarNaOrigem,
    avisar, recuperar: (i: Item) => { recuperarItem(ref, i); avisar(`${nome(i)} voltou para a lista`); },
    desfazer: (i: Item, b: Parameters<typeof desfazerBaixa>[2]) => desfazerBaixa(ref, vivo(i), b),
  };
}
