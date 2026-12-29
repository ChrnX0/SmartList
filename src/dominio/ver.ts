// O jeito de ver uma lista: o que mostrar, em que ordem, dividido por quais campos e com que cara. Não muda os itens.
import { estaVazio } from './nome';
import type { Campo, Item, Lista, Modo, NivelGrupo, Ordem } from './tipos';

export interface Ver {
  /** Por campo, as marcas que aparecem (ver `marcasDe`), em `resumo`: assim o que é da empresa não fica escrito no aparelho. */
  so: Record<string, string[]>;
  ordem: Ordem | null; // nulo: a ordem da lista, que muda ao arrastar
  esconde: string[]; // campos que não aparecem para esta pessoa
  grupos: string[] | null; // `chaveNivel`, de fora para dentro; nulo: os da lista
  modo?: Modo; // sem nada: lista
  raia?: string; // o campo que separa o quadro
  dia?: string; // o campo de data do calendário
}
export const TUDO: Ver = { so: {}, ordem: null, esconde: [], grupos: null };
export const MODOS: Modo[] = ['lista', 'tabela', 'quadro', 'galeria', 'calendario'];

/** O que veio do aparelho ou do banco. Estragado ou de outro formato: mostra tudo. */
export function verDe(x: unknown): Ver {
  const v = x as Partial<Ver> | null;
  const textos = (t: unknown) => Array.isArray(t) && t.every((y) => typeof y === 'string');
  if (!v || typeof v.so !== 'object' || !v.so || !Object.values(v.so).every(textos) || !textos(v.esconde) || (v.grupos && !textos(v.grupos))) return TUDO;
  const ordem = typeof v.ordem?.campoId === 'string' ? { campoId: v.ordem.campoId, desc: v.ordem.desc === true } : null;
  return {
    so: v.so, ordem, esconde: v.esconde!, grupos: v.grupos ?? null,
    ...(MODOS.includes(v.modo!) && { modo: v.modo }), ...(typeof v.raia === 'string' && { raia: v.raia }), ...(typeof v.dia === 'string' && { dia: v.dia }),
  };
}

/** Como a lista abre para todos, antes de qualquer visão ou mudança da pessoa. */
export const verDaLista = ({ jeito: j }: Pick<Lista, 'jeito'>): Ver => ({
  ...TUDO, ordem: j?.ordem ?? null, ...(j?.modo && { modo: j.modo }), ...(j?.raia && { raia: j.raia }), ...(j?.dia && { dia: j.dia }),
});

/** Um número curto no lugar do texto. */
export function resumo(texto: string): string {
  let n = 5381;
  for (const letra of texto) n = (Math.imul(n, 33) ^ letra.codePointAt(0)!) >>> 0;
  return n.toString(36);
}

const textoDe = (i: Pick<Item, 'valores'>, id: string) => { const v = i.valores[id]; return v === null || v === undefined || v === false || estaVazio(String(v)) ? '' : String(v).trim(); };
export const chaveNivel = (n: NivelGrupo) => `${n.campoId}/${n.campoRefId ?? ''}`;
const valem = (lista: Pick<Lista, 'campos'>) => new Map(lista.campos.filter((c) => !c.removido).map((c) => [c.id, c]));
/** Quantidade muda a cada baixa, e número quase nunca se repete: não servem para escolher tocando. */
export const servePraFiltrar = (c: Campo) => !c.removido && c.tipo !== 'quantidade' && c.tipo !== 'numero';

// ---------- Datas ----------

const doisDigitos = (n: number) => String(n).padStart(2, '0');
/** "AAAA-MM-DD" no relógio do aparelho. */
export const diaDe = (d: Date): string => `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;
/** O dia tantos dias depois. Ao meio-dia, para o horário de verão não pular um. */
export function maisDias(dia: string, dias: number): string {
  const d = new Date(`${dia}T12:00:00`);
  d.setDate(d.getDate() + dias);
  return diaDe(d);
}
export const DATAS = [
  { id: '@atrasado', nome: 'Atrasado' }, { id: '@hoje', nome: 'Hoje' }, { id: '@semana', nome: 'Próximos 7 dias' }, { id: '@depois', nome: 'Depois disso' },
] as const;

/** Por onde o valor deste campo pode ser achado num filtro. Vazio: ''. */
export function marcasDe(i: Pick<Item, 'valores'>, campo: Pick<Campo, 'id' | 'tipo'> | undefined, id: string, hoje: string): string[] {
  const texto = textoDe(i, id);
  if (campo?.tipo !== 'data' || !texto) return [texto];
  if (texto < hoje) return ['@atrasado'];
  if (texto === hoje) return ['@hoje', '@semana'];
  return [texto <= maisDias(hoje, 7) ? '@semana' : '@depois'];
}

// ---------- Aplicar ----------

/** Tira o que se refere a um campo que já não existe: um filtro invisível esconderia itens sem ninguém saber por quê. */
export function arrumarVer(ver: Ver, lista: Pick<Lista, 'campos'>): Ver {
  const campos = valem(lista);
  const { raia, dia, ...resto } = ver;
  return {
    ...resto,
    so: Object.fromEntries(Object.entries(ver.so).filter(([id, o]) => o.length > 0 && campos.has(id) && servePraFiltrar(campos.get(id)!))),
    ordem: ver.ordem && campos.has(ver.ordem.campoId) ? ver.ordem : null,
    esconde: ver.esconde.filter((id) => campos.has(id)),
    grupos: ver.grupos?.filter((g) => campos.has(g.split('/')[0]!)) ?? null,
    ...(raia && campos.has(raia) && { raia }), ...(dia && campos.get(dia)?.tipo === 'data' && { dia }),
  };
}

export function niveisDe(ver: Ver, lista: Pick<Lista, 'campos' | 'agrupamento'>): NivelGrupo[] {
  if (!ver.grupos) return lista.agrupamento;
  const campos = valem(lista);
  return ver.grupos.flatMap((g) => {
    const [campoId = '', campoRefId] = g.split('/');
    return campos.has(campoId) ? [{ campoId, ...(campoRefId && { campoRefId }) }] : [];
  });
}

export function passa(ver: Ver, i: Pick<Item, 'valores'>, lista: Pick<Lista, 'campos'>, hoje: string): boolean {
  return Object.entries(ver.so).every(([id, marcas]) => marcasDe(i, lista.campos.find((c) => c.id === id), id, hoje).some((m) => marcas.includes(resumo(m))));
}

/** Onde fica o lugar que a pessoa deu ao item arrastando. O "#" não aparece em nenhum `id` de campo. */
export const LUGAR = '#lugar';
/** O lugar do item na ordem da lista: o que a pessoa deu ou, sem ele, a hora em que foi incluído. Os dois na mesma escala. */
export const lugarDe = (i: Pick<Item, 'valores' | 'criadoEm'>): number => {
  const v = i.valores[LUGAR];
  return typeof v === 'number' ? v : i.criadoEm?.toMillis() ?? Number.MAX_SAFE_INTEGER;
};
/** Um lugar entre dois vizinhos. Sem um deles, um minuto antes ou depois do outro. */
export const lugarEntre = (antes: number | undefined, depois: number | undefined): number =>
  (antes === undefined ? (depois ?? 0) - 60_000 : depois === undefined ? antes + 60_000 : (antes + depois) / 2);

/**
 * Compara dois itens pelo campo escolhido ou, sem nenhum, pelo lugar na lista. Zero se empatam. Quem não tem valor fica no
 * fim, nas duas direções. `nome`: o texto de pessoa e de item de outra lista, que no banco são códigos.
 */
export function comparador(ver: Ver, lista: Pick<Lista, 'campos'>, nome: (i: Item, c: Campo) => string = (i, c) => textoDe(i, c.id)): (a: Item, b: Item) => number {
  const campo = lista.campos.find((c) => c.id === ver.ordem?.campoId);
  if (!campo) return (a, b) => lugarDe(a) - lugarDe(b);
  const vezes = ver.ordem!.desc ? -1 : 1;
  const lugar = (o: string) => { const n = (campo.opcoes ?? []).indexOf(o); return n < 0 ? Infinity : n; };
  const codigo = campo.tipo === 'pessoa' || campo.tipo === 'referencia';
  return (a, b) => {
    if (campo.tipo === 'quantidade') return (Math.max(0, a.pedida - a.baixada) - Math.max(0, b.pedida - b.baixada)) * vezes;
    const [x, y] = codigo ? [nome(a, campo), nome(b, campo)] : [textoDe(a, campo.id), textoDe(b, campo.id)];
    if (!x || !y) return Number(!x) - Number(!y);
    // Na escolha vale a ordem das opções, como Alta, Média e Baixa.
    if (campo.tipo === 'escolha' && lugar(x) !== lugar(y)) return (lugar(x) < lugar(y) ? -1 : 1) * vezes;
    return (campo.tipo === 'numero' ? Number(x) - Number(y) : x.localeCompare(y, 'pt-BR', { numeric: true })) * vezes;
  };
}

/** Os dois mostram o mesmo? O que está desligado não conta. */
export function mesmoVer(a: Ver, b: Ver): boolean {
  const chave = (v: Ver) => JSON.stringify([
    Object.entries(v.so).filter(([, o]) => o.length > 0).map(([id, o]) => [id, [...o].sort()]).sort(), v.ordem && [v.ordem.campoId, v.ordem.desc], [...v.esconde].sort(), v.grupos,
    v.modo ?? 'lista', v.modo === 'quadro' ? v.raia ?? '' : '', v.modo === 'calendario' ? v.dia ?? '' : '',
  ]);
  return chave(a) === chave(b);
}

export const quantosFiltros = (v: Ver): number => Object.values(v.so).filter((o) => o.length > 0).length;

// ---------- Quadro, calendário e cor da linha ----------

/** Os campos que podem separar o quadro: os que têm um punhado de valores para escolher. */
export const servemDeRaia = (lista: Pick<Lista, 'campos'>): Campo[] =>
  lista.campos.filter((c) => !c.removido && ['escolha', 'pessoa', 'marcacao', 'referencia'].includes(c.tipo));
/** O que separa agora: o escolhido, o do grupo de fora, o que tem cara de andamento ou o primeiro que serve. `nome`: o campo do nome, que não separa nada. */
export function raiaDe(lista: Pick<Lista, 'campos' | 'agrupamento'>, ver: Ver, nome?: string): Campo | undefined {
  const servem = servemDeRaia(lista).filter((c) => c.id !== nome);
  const grupo = niveisDe(ver, lista)[0];
  return servem.find((c) => c.id === ver.raia) ?? servem.find((c) => /situa|status|andamento|etapa/i.test(c.nome)) ?? servem.find((c) => c.id === grupo?.campoId && !grupo.campoRefId) ?? servem[0];
}
export function diaDoCalendario(lista: Pick<Lista, 'campos'>, ver: Ver): Campo | undefined {
  const datas = lista.campos.filter((c) => !c.removido && c.tipo === 'data');
  return datas.find((c) => c.id === ver.dia) ?? datas[0];
}

/** O valor que manda pintar a linha deste item, e o campo dele. Vale o primeiro campo que pinta. */
export function pintura(lista: Pick<Lista, 'campos'>, i: Pick<Item, 'valores'>, hoje: string): { campo: Campo; valor: string } | null {
  for (const campo of lista.campos) {
    if (campo.removido || !campo.pinta?.length) continue;
    const texto = textoDe(i, campo.id);
    const valor = !texto ? '' : campo.tipo === 'marcacao' ? 'sim' : campo.tipo === 'data' ? marcasDe(i, campo, campo.id, hoje)[0]! : texto;
    if (valor && campo.pinta.includes(valor)) return { campo, valor };
  }
  return null;
}
