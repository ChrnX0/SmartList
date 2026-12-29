// Os espaços e as listas da empresa aberta, sempre atualizados pelo banco, e tudo o que grava neles.
// O estado fica aqui, e não numa tela, para a pessoa ir e voltar entre as telas sem carregar de novo.
import {
  arrayRemove, arrayUnion, collection, deleteField, doc, FieldPath, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
  type DocumentSnapshot, type QueryConstraint, type QuerySnapshot,
} from 'firebase/firestore';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { arrumarCampos, arrumarLista, conferirEstrutura, conferirTamanho, igual, juntarEstrutura, referenciasDe, type Estrutura } from '../dominio/estrutura';
import { nomeOuEmail } from '../dominio/convite';
import { extrasDe } from '../dominio/dia';
import { tituloItem } from '../dominio/item';
import { MODELOS } from '../dominio/modelos';
import { exigirNome, NOME_MAXIMO } from '../dominio/nome';
import type { Espaco, Item, Jeito, Lista, Papel } from '../dominio/tipos';
import { comparador, LUGAR, TUDO } from '../dominio/ver';
import { conferirCadastro, empresaAberta, observarEmpresa, useEmpresa } from './empresa';
import { acompanhar, type Fonte } from './escuta';
import { db } from './firebase';
import { ler, prepararCopia, type Ref } from './itens';
import { enviar, type Json } from './pendentes';

export { NOME_MAXIMO };

export interface SituacaoListas {
  /** O servidor já respondeu. Antes disso, "não há listas" pode ser só a cópia do aparelho, incompleta. */
  confirmado: boolean;
  /** O servidor recusou ou a busca caiu; o app continua tentando. */
  falhou: boolean;
}

// ---------- Estado ----------

const vazio = () => ({
  chave: '', // empresa, pessoa e papel a que os dados abaixo pertencem
  listas: [] as Lista[],
  crus: new Map<string, Lista>(), // como estão no banco, antes de `arrumarLista`
  espacos: [] as Espaco[],
  recusadas: new Set<string>(), // listas puxadas que o servidor não deixou ler: a cópia do aparelho não serve
  situacao: { confirmado: false, falhou: false } as SituacaoListas,
});
let d = vazio();
const observadores = new Set<() => void>();

function observar(avisar: () => void) {
  observadores.add(avisar);
  return () => void observadores.delete(avisar);
}

/** As listas que a pessoa pode ver, também as arquivadas, na ordem em que a empresa as pôs. */
export const useListas = (): Lista[] => useSyncExternalStore(observar, () => d.listas);
/** Quantas versões a mais de um mesmo campo o banco guarda nesta lista. O servidor as junta em segundos, se houver conexão. */
export function repetidosNoBanco(listaId: string): number {
  const campos = d.crus.get(listaId)?.campos ?? [];
  return campos.length - new Set(campos.map((c) => c.id)).size;
}
/** Todos os espaços da empresa, também os arquivados e os que não têm lista para esta pessoa. */
export const useEspacos = (): Espaco[] => useSyncExternalStore(observar, () => d.espacos);
export const useSituacaoListas = (): SituacaoListas => useSyncExternalStore(observar, () => d.situacao);

function publicar() {
  const situacao = { confirmado: fontes.length > 0 && fontes.every((f) => f.confirmado), falhou: fontes.some((f) => f.falhou) };
  if (!igual(situacao, d.situacao)) d.situacao = situacao;
  observadores.forEach((avisar) => avisar());
}

// ---------- Ouvir o banco ----------

let fontes: Fonte[] = [];

/** Uma coleção da empresa inteira, ou o que os filtros deixarem. */
const colecao = (empresaId: string, nome: string, filtros: QueryConstraint[], guardar: (s: QuerySnapshot | null) => void) =>
  acompanhar<QuerySnapshot>(
    (dados, falhou) => onSnapshot(query(collection(db, `empresas/${empresaId}/${nome}`), ...filtros), { includeMetadataChanges: true }, dados, falhou),
    (s) => {
      guardar(s);
      if (!s) void conferirCadastro(empresaId); // quase sempre quer dizer que a pessoa saiu da empresa
    },
    publicar,
  );

/** O lugar que a pessoa deu ou, sem ele, a hora da criação: a lista nova entra no fim. */
export const lugarDaLista = (l: Pick<Lista, 'jeito' | 'criadoEm'>): number => l.jeito?.lugar ?? l.criadoEm?.toMillis() ?? Number.MAX_SAFE_INTEGER;
const peloLugar = (a: Lista, b: Lista) => lugarDaLista(a) - lugarDaLista(b) || a.nome.localeCompare(b.nome, 'pt-BR');
const naOrdem = (a: Espaco, b: Espaco) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR');

function guardarListas(s: QuerySnapshot | null) {
  const lidas = (s?.docs ?? []).map((l) => ler<Lista>(l));
  d.crus = new Map(lidas.map((l) => [l.id, l]));
  d.listas = lidas.map(arrumarLista).sort(peloLugar);
}

/** Troca de empresa, de conta ou de papel: esquece tudo antes de buscar de novo, para nada da anterior ficar na tela. */
function seguirEmpresa() {
  const atual = empresaAberta();
  const chave = atual ? `${atual.empresa.id}/${atual.eu.uid}/${atual.eu.organizador}` : '';
  if (chave === d.chave) return;
  esquecer();
  d.chave = chave;
  if (atual) {
    const { id } = atual.empresa;
    // As regras recusam uma busca que possa trazer lista proibida: só o organizador pede todas.
    const minhas = atual.eu.organizador ? [] : [where('leitores', 'array-contains', atual.eu.uid)];
    fontes = [
      colecao(id, 'listas', minhas, guardarListas),
      colecao(id, 'espacos', [], (s) => { d.espacos = (s?.docs ?? []).map((x) => ler<Espaco>(x)).sort(naOrdem); }),
    ];
  }
  publicar();
}

function esquecer() {
  fontes.forEach((f) => f.parar());
  fontes = [];
  d = vazio();
}

/** Começa a acompanhar a empresa que estiver aberta. Devolve como parar, o que também esquece o que foi lido. */
export function vigiarListas(): () => void {
  const soltar = observarEmpresa(seguirEmpresa);
  seguirEmpresa();
  return () => {
    soltar();
    esquecer();
    publicar();
  };
}

// ---------- Listas de onde esta puxa dados ----------

export interface ListasRef {
  listas: Map<string, Lista>;
  /** As que o servidor não deixou ler: ver `textoSemAcesso`. */
  negadas: Set<string>;
}

/**
 * As listas de onde esta puxa dados. Quem não é organizador pode ler uma delas sem ter papel nela, mas só pedindo direto
 * pelo código. O servidor pode liberar a leitura depois: a recusada é pedida de novo.
 */
export function useListasRef(lista: Pick<Lista, 'campos' | 'referencias'> | null): ListasRef {
  const minhas = useListas();
  const empresaId = useEmpresa()?.empresa.id;
  const [outras, setOutras] = useState(() => new Map<string, Lista | null>()); // null: recusada
  const ids = lista ? referenciasDe(lista.campos) : [];
  const faltam = ids.filter((id) => !minhas.some((l) => l.id === id)).sort().join(' ');
  const ligadas = lista?.referencias.join(' ') ?? '';
  const desta = useRef(new Map<string, Fonte>());
  useEffect(() => {
    setOutras(new Map());
    if (!empresaId || !faltam) return;
    const agora = new Map(faltam.split(' ').map((id) => {
      const guardar = (s: DocumentSnapshot | null) => {
        if (s && !s.exists() && s.metadata.fromCache) return; // não está no aparelho, mas pode existir
        if (!s) d.recusadas.add(id);
        else if (!s.metadata.fromCache) d.recusadas.delete(id);
        setOutras((antes) => new Map(antes).set(id, s?.exists() ? arrumarLista(ler<Lista>(s)) : null));
      };
      const alvo = doc(db, `empresas/${empresaId}/listas/${id}`);
      const suspensa = !ligadas.split(' ').includes(id);
      return [id, acompanhar<DocumentSnapshot>((dados, falhou) => onSnapshot(alvo, { includeMetadataChanges: true }, dados, falhou), guardar, publicar, suspensa || d.recusadas.has(id))];
    }));
    desta.current = agora;
    return () => agora.forEach((f) => f.parar());
    // `ligadas` só diz como começar; o efeito abaixo cuida de quando muda.
  }, [empresaId, faltam]);
  // O servidor acabou de mexer nas ligações: a que foi recusada pode ter voltado a valer.
  const ligadasAntes = useRef(ligadas);
  useEffect(() => {
    if (ligadasAntes.current !== ligadas) desta.current.forEach((f) => f.insistir());
    ligadasAntes.current = ligadas;
  }, [ligadas]);
  const lidas = ids.map((id) => [id, minhas.find((x) => x.id === id) ?? outras.get(id)] as const);
  return {
    listas: new Map(lidas.flatMap(([id, l]) => (l ? [[id, l] as const] : []))),
    negadas: new Set(lidas.flatMap(([id, l]) => (l === null ? [id] : []))),
  };
}

// ---------- Gravar ----------

function exigirEmpresa() {
  const atual = empresaAberta();
  if (!atual) throw new Error('Nenhuma empresa aberta');
  return { e: `empresas/${atual.empresa.id}`, uid: atual.eu.uid, atual };
}

/** Só organizador pode. */
export function criarEspaco(nome: string): string {
  const { e } = exigirEmpresa();
  const dados: Omit<Espaco, 'id'> = {
    nome: exigirNome(nome), ordem: Math.max(0, ...d.espacos.map((s) => s.ordem)) + 1, papeis: {}, criadores: [], arquivado: false,
  };
  const novo = doc(collection(db, `${e}/espacos`));
  enviar({ caminho: novo.path, descricao: `Criação do espaço ${dados.nome}`, esperado: { nome: dados.nome } }, () => setDoc(novo, dados));
  return novo.id;
}

const VAZIA: Estrutura = { campos: [{ id: 'nome', nome: 'Nome', tipo: 'texto' }], agrupamento: [], temQuantidade: false, unidades: [] };

/** Cria a lista pronta para usar, só com quem criou. `base`: um dos modelos, os campos de outra lista ou 'vazia', com um campo de nome. */
export function criarLista(espacoId: string, nome: string, base: keyof typeof MODELOS | 'vazia' | Estrutura, jeito?: Jeito): string {
  const { uid } = exigirEmpresa();
  // Cópia: o modelo é o mesmo para todas as listas e nunca pode mudar.
  const { campos, agrupamento, temQuantidade, unidades } = structuredClone(typeof base === 'object' ? base : base === 'vazia' ? VAZIA : MODELOS[base]) as Estrutura;
  const arrumados = arrumarCampos(campos);
  return gravarNova({ campos: arrumados, agrupamento, temQuantidade, unidades, nome, espacoId, papeis: { [uid]: 'editor' }, referencias: referenciasDe(arrumados), duplicadaDe: null, jeito });
}

/** `comItens` recebe o endereço da lista e devolve o que enviar logo depois dela. Se der erro, a lista nem é criada. */
function gravarNova({ jeito, ...dados }: Estrutura & Pick<Lista, 'nome' | 'espacoId' | 'papeis' | 'referencias' | 'duplicadaDe' | 'jeito'>, comItens?: (id: string) => () => void): string {
  const { e, uid } = exigirEmpresa();
  const nome = exigirNome(dados.nome);
  const inteira: Omit<Lista, 'id' | 'criadoEm'> = {
    ...dados, nome, papeisEspaco: {}, leitores: Object.keys(dados.papeis), leitoresRef: [], estruturaPor: uid, arquivada: false, concluidaEm: null, criadoPor: uid,
    ...(jeito && Object.keys(jeito).length > 0 && { jeito }),
  };
  const nova = doc(collection(db, `${e}/listas`));
  const enviarItens = comItens?.(nova.id);
  // "Criação" no começo: é assim que as telas sabem que a lista ainda não chegou ao servidor, ou que ele a recusou.
  enviar({ caminho: nova.path, descricao: `Criação da lista ${nome}`, esperado: { criadoPor: uid } }, () => setDoc(nova, { ...inteira, criadoEm: serverTimestamp() }));
  enviarItens?.();
  return nova.id;
}

/**
 * Cópia da lista no mesmo espaço, com os itens dados ou, com null, sem nenhum. Os campos mantêm o `id`: é por ele que o
 * servidor sabe quais ligações com outras listas a cópia pode ter.
 * Nasce só com quem duplicou, e o servidor depois dá acesso a quem tem a original. Copiar daqui os papéis devolveria o
 * acesso a quem outro organizador acabou de tirar, sem este aparelho saber.
 * A lista vai numa gravação própria e primeiro: as regras só aceitam item em lista que já existe.
 * `titulo`: o nome de cada item para o aviso de recusa. Se lançar erro, nada foi gravado, e dá para tentar de novo.
 */
export function duplicarLista(lista: Lista, nome: string, itens: Item[] | null, titulo: Ref['titulo'] = (i) => tituloItem(i, lista, new Map(), new Map())): string {
  const { uid, atual } = exigirEmpresa();
  const { campos, agrupamento, temQuantidade, unidades } = structuredClone(arrumarLista(lista));
  // A cópia fica ao lado da original, com a mesma cara. Os itens vão numerados: sem isso, todos teriam a mesma hora.
  const { lugar: _, ...jeito } = lista.jeito ?? {};
  const pelaOrdem = itens && [...itens].sort(comparador(TUDO, lista)).map((i, n) => ({ ...i, valores: { ...i.valores, ...extrasDe(i, true), [LUGAR]: n } }));
  return gravarNova({
    campos, agrupamento, temQuantidade, unidades, jeito, nome, espacoId: lista.espacoId, referencias: referenciasDe(campos), duplicadaDe: lista.id,
    papeis: { [uid]: 'editor' },
  }, pelaOrdem ? (id) => prepararCopia({ empresaId: atual.empresa.id, listaId: id, titulo }, pelaOrdem, nome.trim()) : undefined);
}

/**
 * Grava campos, grupos e unidades. `lista` é a que a pessoa viu ao começar a editar e `e` é como ela deixou: o que outra
 * pessoa mudou no meio do caminho fica. Lança `RangeError`, com o texto para a tela, se a mudança não puder ser feita.
 *
 * Grava só os campos que esta pessoa mudou, criou ou moveu. Se outra mudar um campo diferente, mesmo sem internet, valem
 * as duas mudanças. Quando uma não viu a mudança da outra, vale o que chegou por último ao servidor, inteiro, em três casos:
 * o mesmo campo, até se uma delas só o moveu; as unidades; e os grupos.
 */
export function salvarEstrutura(lista: Lista, e: Estrutura): void {
  const { e: empresa, uid } = exigirEmpresa();
  conferirEstrutura(lista.campos, e.campos);
  const cru = d.crus.get(lista.id) ?? lista;
  const antes = arrumarLista(cru);
  const depois = juntarEstrutura(arrumarLista(lista), { ...e, campos: arrumarCampos(e.campos) }, antes);
  conferirEstrutura(antes.campos, depois.campos); // a outra pessoa também pode ter criado um campo de quantidade

  const mudou: Partial<Estrutura> = {};
  if (!igual(depois.agrupamento, antes.agrupamento)) mudou.agrupamento = depois.agrupamento;
  if (!igual(depois.unidades, antes.unidades)) mudou.unidades = depois.unidades;
  const estavam = new Map(antes.campos.map((c) => [c.id, c]));
  const meus = depois.campos.filter((c) => !igual(c, estavam.get(c.id)));
  if (meus.length === 0 && Object.keys(mudou).length === 0) return;

  const caminho = `${empresa}/listas/${lista.id}`;
  const alvo = doc(db, caminho);
  // `temQuantidade` fica fora da conferência: outra pessoa também o muda, e quem manda são os campos.
  const op = { caminho, descricao: `Campos da lista ${lista.nome}`, esperado: { ...mudou } as unknown as Record<string, Json> };
  if (meus.length === 0) {
    enviar(op, () => updateDoc(alvo, mudou));
    return;
  }

  if (depois.temQuantidade !== cru.temQuantidade) mudou.temQuantidade = depois.temQuantidade;
  // Saem as versões conhecidas desses campos. A nova sai também: se já estava lá, volta no fim, e a última é a que vale.
  const antigas = cru.campos.filter((c) => meus.some((x) => x.id === c.id));
  conferirTamanho(cru.campos.length, cru.campos.length - antigas.length + meus.length);
  const saem = [...antigas, ...meus.filter((c) => estavam.has(c.id))];
  const [refAntes, refDepois] = [referenciasDe(antes.campos), referenciasDe(depois.campos)];
  const refSaem = refAntes.filter((id) => !refDepois.includes(id));
  const refEntram = refDepois.filter((id) => !refAntes.includes(id));

  enviar({ ...op, porId: { campos: meus as unknown as { id: string }[] } }, () => {
    const lote = writeBatch(db);
    if (saem.length > 0) {
      lote.update(alvo, { campos: arrayRemove(...saem), estruturaPor: uid, ...(refSaem.length > 0 && { referencias: arrayRemove(...refSaem) }) });
    }
    lote.update(alvo, { ...mudou, campos: arrayUnion(...meus), estruturaPor: uid, ...(refEntram.length > 0 && { referencias: arrayUnion(...refEntram) }) });
    return lote.commit();
  });
}

// ---------- Quem tem acesso ----------
// Só organizador pode. Cada função grava só a entrada daquela pessoa, nunca o mapa inteiro: assim dois organizadores ao
// mesmo tempo não apagam a mudança um do outro.

/** Nome da pessoa para o texto do aviso. */
function nomeDe(uid: string): string {
  const m = exigirEmpresa().atual.membros.get(uid);
  return nomeOuEmail(m?.nome, m?.email);
}

/** Dá, troca ou, com null, tira o papel direto de uma pessoa na lista. */
export function definirPapel(lista: Lista, uid: string, papel: Papel | null): void {
  if ((lista.papeis[uid] ?? null) === papel) return;
  const caminho = `${exigirEmpresa().e}/listas/${lista.id}`;
  // `leitores` muda junto para valer já, sem esperar o servidor. Quem também entra pelo espaço continua nele.
  const leitores = papel ? [arrayUnion(uid)] : lista.papeisEspaco[uid] ? [] : [arrayRemove(uid)];
  enviar({ caminho, descricao: `Acesso de ${nomeDe(uid)} à lista ${lista.nome}`, esperado: { [`papeis.${uid}`]: papel } },
    () => updateDoc(doc(db, caminho), new FieldPath('papeis', uid), papel ?? deleteField(), ...leitores.flatMap((l) => ['leitores', l])));
}

/** O mesmo no espaço. Quem leva a mudança a cada lista dele é o servidor. */
export function definirPapelEspaco(espaco: Espaco, uid: string, papel: Papel | null): void {
  if ((espaco.papeis[uid] ?? null) === papel) return;
  const caminho = `${exigirEmpresa().e}/espacos/${espaco.id}`;
  enviar({ caminho, descricao: `Acesso de ${nomeDe(uid)} ao espaço ${espaco.nome}`, esperado: { [`papeis.${uid}`]: papel } },
    () => updateDoc(doc(db, caminho), new FieldPath('papeis', uid), papel ?? deleteField()));
}

/** Deixa, ou não, uma pessoa criar listas no espaço. */
export function definirCriador(espaco: Espaco, uid: string, pode: boolean): void {
  if (espaco.criadores.includes(uid) === pode) return;
  const caminho = `${exigirEmpresa().e}/espacos/${espaco.id}`;
  enviar({ caminho, descricao: `Criação de listas por ${nomeDe(uid)} no espaço ${espaco.nome}`, esperado: {}, contem: { criadores: { [uid]: pode } } },
    () => updateDoc(doc(db, caminho), { criadores: pode ? arrayUnion(uid) : arrayRemove(uid) }));
}

// ---------- Nome, espaço e arquivamento ----------

/** Só organizador pode. Quem troca o acesso que vinha de um espaço pelo do outro é o servidor, alguns segundos depois. */
export function mudarDeEspaco(lista: Lista, espaco: Espaco): void {
  if (lista.espacoId === espaco.id) return;
  const caminho = `${exigirEmpresa().e}/listas/${lista.id}`;
  enviar({ caminho, descricao: `Mudança da lista ${lista.nome} para o espaço ${espaco.nome}`, esperado: { espacoId: espaco.id } },
    () => updateDoc(doc(db, caminho), { espacoId: espaco.id }));
}

/** Organizador ou quem criou a lista. O nome guardado nos campos que puxam dela fica: as telas mostram o atual a quem a lê. */
export function renomearLista(lista: Lista, nome: string): void {
  const caminho = `${exigirEmpresa().e}/listas/${lista.id}`;
  const limpo = exigirNome(nome);
  enviar({ caminho, descricao: `Mudança do nome da lista ${lista.nome} para ${limpo}`, esperado: { nome: limpo } }, () => updateDoc(doc(db, caminho), { nome: limpo }));
}

/** Só organizador pode. */
export function renomearEspaco(espaco: Espaco, nome: string): void {
  const caminho = `${exigirEmpresa().e}/espacos/${espaco.id}`;
  const limpo = exigirNome(nome);
  enviar({ caminho, descricao: `Mudança do nome do espaço ${espaco.nome} para ${limpo}`, esperado: { nome: limpo } }, () => updateDoc(doc(db, caminho), { nome: limpo }));
}

/** A cor, o ícone, o lugar e como a lista abre. Cada parte vai sozinha: quem muda a cor não desfaz a ordem que outra pessoa acertou. */
export function mudarJeito(lista: Lista, mudou: { [K in keyof Jeito]?: Jeito[K] | null }): void {
  const partes = Object.entries(mudou).filter(([k, v]) => !igual(lista.jeito?.[k as keyof Jeito] ?? null, v ?? null));
  if (partes.length === 0) return;
  const caminho = `${exigirEmpresa().e}/listas/${lista.id}`;
  enviar({ caminho, descricao: `Aparência da lista ${lista.nome}`, esperado: Object.fromEntries(partes.map(([k, v]) => [`jeito.${k}`, (v ?? null) as Json])) },
    () => updateDoc(doc(db, caminho), Object.fromEntries(partes.map(([k, v]) => [`jeito.${k}`, v ?? deleteField()]))));
}

/** Só organizador pode. O lugar do espaço entre os outros; pode ter vírgula. */
export function ordenarEspaco(espaco: Espaco, ordem: number): void {
  const caminho = `${exigirEmpresa().e}/espacos/${espaco.id}`;
  enviar({ caminho, descricao: `Mudança de lugar do espaço ${espaco.nome}`, esperado: { ordem } }, () => updateDoc(doc(db, caminho), { ordem }));
}

const verbo = (valor: boolean) => (valor ? 'Arquivar' : 'Desarquivar');

/** Organizador ou quem criou a lista. */
export function arquivarLista(lista: Lista, valor: boolean): void {
  const caminho = `${exigirEmpresa().e}/listas/${lista.id}`;
  enviar({ caminho, descricao: `${verbo(valor)} a lista ${lista.nome}`, esperado: { arquivada: valor } }, () => updateDoc(doc(db, caminho), { arquivada: valor }));
}

/** Só organizador pode. As listas do espaço continuam abertas. */
export function arquivarEspaco(espaco: Espaco, valor: boolean): void {
  const caminho = `${exigirEmpresa().e}/espacos/${espaco.id}`;
  enviar({ caminho, descricao: `${verbo(valor)} o espaço ${espaco.nome}`, esperado: { arquivado: valor } }, () => updateDoc(doc(db, caminho), { arquivado: valor }));
}
