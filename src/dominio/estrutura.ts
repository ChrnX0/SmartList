// Os campos, os grupos e as unidades de uma lista: o que pode mudar e como juntar o que duas pessoas mudaram.
// Nada é apagado: campo que sai fica marcado com `removido`, e os valores dele continuam nos itens.
import { estaVazio } from './nome';
import type { Campo, Lista, NivelGrupo } from './tipos';

export type Estrutura = Pick<Lista, 'campos' | 'agrupamento' | 'unidades' | 'temQuantidade'>;

const UMA_QUANTIDADE = 'A lista já tem um campo de quantidade';
/** O mesmo limite das regras do banco. Os removidos contam: continuam guardados na lista. */
const MAXIMO_CAMPOS = 100;
export const LISTA_CHEIA = `Esta lista já chegou a ${MAXIMO_CAMPOS} campos, contando os removidos. Traga de volta um campo removido ou crie outra lista.`;
/** `repetidos`: versões a mais guardadas no banco. A tela não as mostra, mas a regra as conta. */
export const cabeOutroCampo = (e: Pick<Lista, 'campos'>, repetidos = 0): boolean => e.campos.length + repetidos < MAXIMO_CAMPOS;
/** A mesma conta da regra do banco. Lança `RangeError` se a lista passaria do limite crescendo. */
export function conferirTamanho(antes: number, depois: number): void {
  if (depois > MAXIMO_CAMPOS && depois > antes) throw new RangeError(LISTA_CHEIA);
}
const NAO_VOLTA = 'Este campo não pode voltar. Crie um campo novo para puxar da outra lista.';

export const ativos = (campos: Campo[]): Campo[] => campos.filter((c) => !c.removido);
const ehQuantidade = (c: Campo) => c.tipo === 'quantidade' && !c.removido;
export const temQuantidade = (campos: Campo[]): boolean => campos.some(ehQuantidade);

/** Compara conteúdo, sem ligar para a ordem das chaves: o banco devolve as chaves em outra ordem. */
export function igual(a: unknown, b: unknown): boolean {
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return a === b;
  const [ca, cb] = [Object.keys(a), Object.keys(b)];
  return ca.length === cb.length && ca.every((c) => igual((a as Record<string, unknown>)[c], (b as Record<string, unknown>)[c]));
}

/** As listas de onde esta puxa dados. O servidor refaz esta conta e tira as que não valem. */
export const referenciasDe = (campos: Campo[]): string[] =>
  [...new Set(ativos(campos).flatMap((c) => (c.tipo === 'referencia' && c.listaRef ? [c.listaRef] : [])))];

/** Lança `RangeError`, com o texto que a pessoa lê, se `depois` não puder ficar no lugar de `antes`. */
export function conferirEstrutura(antes: Campo[], depois: Campo[]): void {
  if (depois.filter(ehQuantidade).length > 1) throw new RangeError(UMA_QUANTIDADE);
  conferirTamanho(antes.length, depois.length);
  const existentes = new Map(antes.map((c) => [c.id, c]));
  for (const campo of depois) {
    if (estaVazio(campo.nome)) throw new RangeError('Todo campo precisa de um nome');
    const era = existentes.get(campo.id);
    // O servidor apagou a ligação e nunca mais aceita outra neste mesmo campo.
    if (campo.tipo === 'referencia' && ((era && !era.listaRef && campo.listaRef) || (!campo.listaRef && !campo.removido))) throw new RangeError(NAO_VOLTA);
    // Os itens já guardam valores deste tipo, ou itens daquela lista: com outro, virariam lixo.
    if (era && (era.tipo !== campo.tipo || era.listaRef !== campo.listaRef)) throw new RangeError('O tipo de um campo não pode mudar');
  }
}

function comRemovido({ removido: _, ...campo }: Campo, removido: boolean): Campo {
  return removido ? { ...campo, removido } : campo;
}

const lugar = (c: Campo) => c.ordem ?? 0;
/** Pela `ordem`; no empate, pelo `id`, para todo aparelho mostrar igual. */
const emOrdem = (campos: Campo[]) => [...campos].sort((a, b) => lugar(a) - lugar(b) || (a.id < b.id ? -1 : 1));

/** Acerta o que depende dos campos. Agrupar por campo removido poria todos os itens em "Sem <campo>". */
function trocarCampos<T extends Estrutura>(e: T, campos: Campo[]): T {
  const valem = new Set(ativos(campos).map((c) => c.id));
  return { ...e, campos: emOrdem(campos), agrupamento: (e.agrupamento ?? []).filter((n) => valem.has(n.campoId)), temQuantidade: temQuantidade(campos) };
}

/** O que se configura num campo. `null` tira a configuração: o banco não aceita `undefined`. */
export interface MudancaCampo { nome?: string; opcoes?: string[]; cores?: Record<string, number>; padrao?: string | null; obrigatorio?: boolean }
export function configurarCampo(campo: Campo, { padrao, obrigatorio, ...resto }: MudancaCampo): Campo {
  const novo: Campo = { ...campo, ...resto };
  if (padrao) novo.padrao = padrao; else if (padrao === null) delete novo.padrao;
  if (obrigatorio) novo.obrigatorio = true; else if (obrigatorio === false) delete novo.obrigatorio;
  return novo;
}

/** Aplica uma mudança nos campos e acerta o que depende deles. */
export const mudarCampos = (e: Estrutura, mudar: (c: Campo) => Campo): Estrutura => trocarCampos(e, e.campos.map(mudar));
/** O campo novo entra depois do último, contando os removidos. */
export const incluirCampo = (e: Estrutura, campo: Campo): Estrutura =>
  trocarCampos(e, [...e.campos, { ...campo, ordem: Math.max(-1, ...e.campos.map(lugar)) + 1 }]);
export const removerCampo = (e: Estrutura, id: string): Estrutura => mudarCampos(e, (c) => (c.id === id ? comRemovido(c, true) : c));

/** O campo volta com o mesmo `id`, e por isso com os dados. Lança `RangeError` se não puder voltar. */
export function trazerDeVolta(e: Estrutura, id: string): Estrutura {
  const nova = mudarCampos(e, (c) => (c.id === id ? comRemovido(c, false) : c));
  conferirEstrutura(e.campos, nova.campos);
  return nova;
}

/**
 * Passa para o outro lado do campo vizinho que está na tela: os removidos no meio do caminho não contam.
 * Muda a `ordem` só deste campo, para não disputar com o que outra pessoa fizer nos outros.
 */
export function moverCampo(e: Estrutura, id: string, passo: -1 | 1): Estrutura {
  const naTela = ativos(e.campos);
  const vizinho = naTela[naTela.findIndex((c) => c.id === id) + passo];
  const este = e.campos.find((c) => c.id === id);
  if (!vizinho || !este) return e;
  const resto = e.campos.filter((c) => c !== este);
  const onde = resto.indexOf(vizinho) + (passo === 1 ? 1 : 0);
  const [antes, depois] = [resto[onde - 1], resto[onde]];
  const [de, ate] = [antes ? lugar(antes) : lugar(depois!) - 2, depois ? lugar(depois) : lugar(antes!) + 2];
  const meio = (de + ate) / 2;
  if (meio > de && meio < ate) return trocarCampos(e, [...resto, { ...este, ordem: meio }]);
  // Não cabe mais número entre os dois: empurra os seguintes, só até onde for preciso.
  let ultimo = de;
  const seguintes = [este, ...resto.slice(onde)].map((c) => {
    const ordem = c !== este && lugar(c) > ultimo ? lugar(c) : ultimo + 1;
    ultimo = ordem;
    return ordem === c.ordem ? c : { ...c, ordem };
  });
  return trocarCampos(e, [...resto.slice(0, onde), ...seguintes]);
}

// ---------- Duas pessoas ao mesmo tempo ----------

/**
 * O que gravar quando alguém mudou a lista enquanto eu editava. `base` é o que eu vi ao começar, `minha` é como deixei
 * e `atual` é como está agora. Vale o que cada um mexeu; se os dois mexeram na mesma coisa, vale a minha.
 * Campo criado pela outra pessoa sempre fica.
 */
export function juntarEstrutura(base: Estrutura, minha: Estrutura, atual: Estrutura): Estrutura {
  const daBase = new Map(base.campos.map((c) => [c.id, c]));
  const deAgora = new Map(atual.campos.map((c) => [c.id, c]));
  const faltam = base.campos.filter((c) => !minha.campos.some((m) => m.id === c.id));
  const meus = [...minha.campos, ...faltam.map((c) => comRemovido(c, true))].map((meu) => {
    const [era, agora] = [daBase.get(meu.id), deAgora.get(meu.id)];
    if (!era || !agora) return meu;
    const removido = !!meu.removido === !!era.removido ? agora.removido : meu.removido;
    const junto = comRemovido(agora, !!removido);
    if (meu.nome !== era.nome) junto.nome = meu.nome;
    if (meu.opcoes && !igual(meu.opcoes, era.opcoes)) junto.opcoes = meu.opcoes;
    if (meu.ordem !== era.ordem) junto.ordem = meu.ordem;
    for (const chave of ['cores', 'obrigatorio', 'padrao'] as const) {
      if (igual(meu[chave], era[chave])) continue;
      if (meu[chave] === undefined) delete junto[chave]; else Object.assign(junto, { [chave]: meu[chave] });
    }
    return junto;
  });
  const dela = atual.campos.filter((c) => !meus.some((m) => m.id === c.id));
  return trocarCampos({
    ...atual,
    agrupamento: igual(minha.agrupamento, base.agrupamento) ? atual.agrupamento : minha.agrupamento,
    unidades: igual(minha.unidades, base.unidades) ? atual.unidades : minha.unidades,
  }, [...meus, ...dela]);
}

/**
 * A versão que vale de cada campo gravado. Duas gravações feitas sem uma saber da outra podem deixar o mesmo campo em
 * duas versões: vale a última. O servidor usa a mesma regra (servidor/src/conferir.ts) e apaga as que perderam.
 */
export function versoesQueValem(campos: Campo[]): Campo[] {
  const ids = [...new Set(campos.map((c) => c.id))];
  return ids.map((id) => campos.findLast((c) => c.id === id)!);
}

/**
 * Os campos como a tela usa: um de cada, em ordem, e no máximo um de quantidade (o segundo vai para os removidos, de
 * onde ainda pode voltar). Se faltar `ordem`, vale a posição.
 */
export function arrumarCampos(campos: Campo[]): Campo[] {
  const unicos = emOrdem(versoesQueValem(campos).map((c, i) => ({ ...c, ordem: c.ordem ?? i })));
  const primeira = unicos.find(ehQuantidade);
  return unicos.map((c) => (ehQuantidade(c) && c !== primeira ? comRemovido(c, true) : c));
}

/** A lista como a tela usa. `temQuantidade` sai dos campos: o gravado pode ter ficado para trás. */
export const arrumarLista = (l: Lista): Lista => trocarCampos(l, arrumarCampos(l.campos ?? []));

// ---------- Puxar de outra lista ----------

const chave = (nome: string) => nome.trim().toLocaleLowerCase('pt-BR');
const comNome = (campos: Campo[], nome: string) => ativos(campos).find((c) => chave(c.nome) === nome);
const campoProduto = (e: Estrutura) => ativos(e.campos).find((c) => c.tipo === 'texto' && (c.id === 'produto' || chave(c.nome) === 'produto'));

export const podePuxarProdutos = (e: Estrutura): boolean => !!campoProduto(e);

/** Listas que podem servir de origem: outra, em uso, e com um campo de texto que dê nome aos itens. */
export const servemDeOrigem = (listas: Lista[], daqui: string): Lista[] =>
  listas.filter((l) => l.id !== daqui && !l.arquivada && ativos(l.campos).some((c) => c.tipo === 'texto'));

/**
 * Troca o Produto digitado por um campo que puxa os itens de `origem`, e agrupa pelo Tipo e pelo Subtipo de lá.
 * Os outros grupos, como Cliente, continuam.
 * Os campos trocados vão para os removidos: o que já foi preenchido neles não se perde.
 */
export function puxarProdutos(e: Estrutura, origem: Lista, novoId: string): Estrutura {
  const produto = campoProduto(e);
  if (!produto) return e;
  const niveis: NivelGrupo[] = [];
  const saem = new Set([produto.id]);
  for (const nome of ['tipo', 'subtipo']) {
    const [la, aqui] = [comNome(origem.campos, nome), comNome(e.campos, nome)];
    if (la) niveis.push({ campoId: novoId, campoRefId: la.id });
    else if (aqui) niveis.push({ campoId: aqui.id });
    if (la && aqui) saem.add(aqui.id);
  }
  const novo: Campo = { id: novoId, nome: produto.nome, tipo: 'referencia', listaRef: origem.id, listaRefNome: origem.nome, ordem: produto.ordem };
  const campos = [novo, ...e.campos.map((c) => (saem.has(c.id) ? comRemovido(c, true) : c))];
  // Os níveis novos entram no lugar do primeiro que trocam; se não trocam nenhum, no fim.
  const troca = (n: NivelGrupo) => saem.has(n.campoId) || niveis.some((x) => x.campoId === n.campoId);
  const onde = e.agrupamento.findIndex(troca);
  const ficam = e.agrupamento.filter((n) => !troca(n));
  return trocarCampos({ ...e, agrupamento: ficam.toSpliced(onde < 0 ? ficam.length : onde, 0, ...niveis) }, campos);
}

/**
 * O servidor deixou de aceitar esta ligação porque quem a criou perdeu o acesso à outra lista. O campo continua aqui
 * e volta a valer sozinho quando o acesso voltar.
 */
export const referenciaSuspensa = (campo: Campo, lista: Pick<Lista, 'referencias'>): boolean =>
  campo.tipo === 'referencia' && !!campo.listaRef && !lista.referencias.includes(campo.listaRef);

/** Para o lugar dos dados que não dá para ler. `nome` é o atual da lista, se for conhecido. Nunca mostrar "Sem nome". */
export function textoSemAcesso(campo: Pick<Campo, 'listaRefNome'>, nome = campo.listaRefNome): string {
  return nome ? `Sem acesso à lista ${nome}` : 'Sem acesso à lista de onde vem este campo';
}

// ---------- Agrupar ----------

const mesmoNivel = (a: NivelGrupo, b: NivelGrupo) => a.campoId === b.campoId && (a.campoRefId ?? '') === (b.campoRefId ?? '');

/** O nome de um nível: "Tipo" ou, se vem da lista puxada, "Tipo, de Produtos". */
export function nomeDoNivel(nivel: NivelGrupo, e: Pick<Lista, 'campos'>, listasRef: Map<string, Lista>): string {
  const campo = e.campos.find((c) => c.id === nivel.campoId);
  if (!nivel.campoRefId) return campo?.nome.trim() ?? 'Campo removido';
  const origem = listasRef.get(campo?.listaRef ?? '');
  const la = origem?.campos.find((c) => c.id === nivel.campoRefId);
  return la ? `${la.nome.trim()}, de ${origem!.nome}` : campo ? textoSemAcesso(campo) : 'Campo removido';
}

/** Por onde ainda dá para agrupar. Quantidade fica de fora: quase todo item teria o próprio grupo. */
export function niveisPossiveis(e: Estrutura, listasRef: Map<string, Lista>): { nivel: NivelGrupo; nome: string }[] {
  return ativos(e.campos).filter((c) => c.tipo !== 'quantidade').flatMap((c) => {
    const deLa = c.tipo === 'referencia' ? listasRef.get(c.listaRef ?? '')?.campos ?? [] : [];
    return [{ campoId: c.id }, ...ativos(deLa).filter((r) => r.tipo !== 'quantidade').map((r) => ({ campoId: c.id, campoRefId: r.id }))];
  }).filter((n) => !e.agrupamento.some((a) => mesmoNivel(a, n))).map((nivel) => ({ nivel, nome: nomeDoNivel(nivel, e, listasRef) }));
}
