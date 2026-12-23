// Os campos, os grupos e as unidades de uma lista: o que pode mudar e como juntar o que duas pessoas mudaram.
// Nada é apagado: campo que sai fica marcado com `removido`, e os valores dele continuam nos itens.
import type { Campo, Lista, NivelGrupo } from './tipos';

export type Estrutura = Pick<Lista, 'campos' | 'agrupamento' | 'unidades' | 'temQuantidade'>;

const UMA_QUANTIDADE = 'A lista já tem um campo de quantidade';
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
  const existentes = new Map(antes.map((c) => [c.id, c]));
  for (const campo of depois) {
    if (!campo.nome.trim()) throw new RangeError('Todo campo precisa de um nome');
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

const trocarCampos = (e: Estrutura, campos: Campo[]): Estrutura => {
  const valem = new Set(ativos(campos).map((c) => c.id));
  // Agrupar por campo removido poria todos os itens em "Sem <campo>".
  return { ...e, campos, agrupamento: e.agrupamento.filter((n) => valem.has(n.campoId)), temQuantidade: temQuantidade(campos) };
};

/** Aplica uma mudança nos campos e acerta o que depende deles. */
export const mudarCampos = (e: Estrutura, mudar: (c: Campo) => Campo): Estrutura => trocarCampos(e, e.campos.map(mudar));
export const incluirCampo = (e: Estrutura, campo: Campo): Estrutura => trocarCampos(e, [...e.campos, campo]);
export const removerCampo = (e: Estrutura, id: string): Estrutura => mudarCampos(e, (c) => (c.id === id ? comRemovido(c, true) : c));

/** O campo volta com o mesmo `id`, e por isso com os dados. Lança `RangeError` se não puder voltar. */
export function trazerDeVolta(e: Estrutura, id: string): Estrutura {
  const nova = mudarCampos(e, (c) => (c.id === id ? comRemovido(c, false) : c));
  conferirEstrutura(e.campos, nova.campos);
  return nova;
}

/** Troca de lugar com o campo vizinho que está na tela: os removidos no meio do caminho não contam. */
export function moverCampo(e: Estrutura, id: string, passo: -1 | 1): Estrutura {
  const naTela = ativos(e.campos);
  const vizinho = naTela[naTela.findIndex((c) => c.id === id) + passo];
  if (!vizinho) return e;
  const [de, para] = [id, vizinho.id].map((x) => e.campos.findIndex((c) => c.id === x)) as [number, number];
  const campos = [...e.campos];
  [campos[de], campos[para]] = [campos[para]!, campos[de]!];
  return { ...e, campos };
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
    return junto;
  });
  const porId = new Map(meus.map((c) => [c.id, c]));
  const [ordemMinha, ordemBase] = [meus.map((c) => c.id), base.campos.map((c) => c.id)];
  const mexiNaOrdem = !igual(ordemMinha, [...ordemBase, ...ordemMinha.filter((id) => !daBase.has(id))]);
  const primeiro = mexiNaOrdem ? ordemMinha : atual.campos.map((c) => c.id);
  const ordem = [...new Set([...primeiro, ...ordemMinha, ...deAgora.keys()])];
  return trocarCampos({
    ...atual,
    agrupamento: igual(minha.agrupamento, base.agrupamento) ? atual.agrupamento : minha.agrupamento,
    unidades: igual(minha.unidades, base.unidades) ? atual.unidades : minha.unidades,
  }, ordem.map((id) => porId.get(id) ?? deAgora.get(id)!));
}

/**
 * Acerta o que duas gravações feitas sem uma saber da outra podem deixar: o mesmo campo em duas versões (vale a última)
 * ou dois campos de quantidade (o segundo vai para os removidos, de onde ainda pode voltar).
 */
export function arrumarCampos(campos: Campo[]): Campo[] {
  const unicos = campos.filter((c, i) => campos.findLastIndex((x) => x.id === c.id) === i);
  const primeira = unicos.find(ehQuantidade);
  if (unicos.length === campos.length && unicos.filter(ehQuantidade).length < 2) return campos;
  return unicos.map((c) => (ehQuantidade(c) && c !== primeira ? comRemovido(c, true) : c));
}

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
  const novo: Campo = { id: novoId, nome: produto.nome, tipo: 'referencia', listaRef: origem.id, listaRefNome: origem.nome };
  const campos = e.campos.flatMap((c) => (c === produto ? [novo, comRemovido(c, true)] : [saem.has(c.id) ? comRemovido(c, true) : c]));
  return trocarCampos({ ...e, agrupamento: niveis }, campos);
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
