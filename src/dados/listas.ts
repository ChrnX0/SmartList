// Os espaços e as listas da empresa aberta, sempre atualizados pelo banco, e tudo o que grava neles.
// O estado fica aqui, e não numa tela, para a pessoa ir e voltar entre as telas sem carregar de novo.
import {
  arrayRemove, arrayUnion, collection, doc, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
  type QueryConstraint, type QuerySnapshot,
} from 'firebase/firestore';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { arrumarCampos, conferirEstrutura, igual, juntarEstrutura, referenciasDe, type Estrutura } from '../dominio/estrutura';
import { MODELOS } from '../dominio/modelos';
import type { Campo, Espaco, Lista } from '../dominio/tipos';
import { conferirCadastro, empresaAberta, observarEmpresa, useEmpresa } from './empresa';
import { db } from './firebase';
import { ler } from './itens';
import { enviar, type Json } from './pendentes';

export const NOME_MAXIMO = 80;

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
  crus: new Map<string, Lista>(), // como estão no banco, antes de `arrumarCampos`
  espacos: [] as Espaco[],
  situacao: { confirmado: false, falhou: false } as SituacaoListas,
});
let d = vazio();
const observadores = new Set<() => void>();

function observar(avisar: () => void) {
  observadores.add(avisar);
  return () => void observadores.delete(avisar);
}

/** As listas que a pessoa pode ver, também as arquivadas; da mais nova para a mais antiga. */
export const useListas = (): Lista[] => useSyncExternalStore(observar, () => d.listas);
/** Todos os espaços da empresa, também os arquivados e os que não têm lista para esta pessoa. */
export const useEspacos = (): Espaco[] => useSyncExternalStore(observar, () => d.espacos);
export const useSituacaoListas = (): SituacaoListas => useSyncExternalStore(observar, () => d.situacao);

function publicar() {
  const situacao = { confirmado: fontes.length > 0 && fontes.every((f) => f.confirmado), falhou: fontes.some((f) => f.falhou) };
  if (!igual(situacao, d.situacao)) d.situacao = situacao;
  observadores.forEach((avisar) => avisar());
}

// ---------- Ouvir o banco ----------

/** Uma busca que se mantém ligada: tenta de novo quando é recusada ou quando o servidor não responde. */
interface Fonte { confirmado: boolean; falhou: boolean; parar: () => void; insistir: () => void }
let fontes: Fonte[] = [];

const RESPOSTA = 10_000;

/**
 * Depois que a pessoa é removida e volta, a busca pode ficar muda, sem resposta nem erro (ver empresa.ts). Medido no
 * emulador, com duas abas: desligar e pedir de novo basta para ela responder.
 */
function acompanhar(caminho: string, filtros: QueryConstraint[], guardar: (s: QuerySnapshot | null) => void): Fonte {
  let tentativas = 0;
  let marcada: ReturnType<typeof setTimeout> | undefined;
  let desligar = () => {};
  const fonte: Fonte = {
    confirmado: false,
    falhou: false,
    parar: () => { clearTimeout(marcada); desligar(); },
    insistir: () => { if (!fonte.confirmado) deNovo(); },
  };

  /** Espera o dobro a cada vez, até 5 minutos: a recusa pode ser definitiva. */
  function marcar() {
    clearTimeout(marcada);
    marcada = setTimeout(() => {
      // Sem internet ou com o app guardado não há o que perguntar; `aoVoltar` pergunta depois.
      if (navigator.onLine && document.visibilityState === 'visible') deNovo();
    }, Math.min(RESPOSTA * 2 ** tentativas, 5 * 60_000));
  }

  function deNovo() {
    tentativas++;
    desligar();
    ligar();
  }

  function ligar() {
    marcar();
    desligar = onSnapshot(query(collection(db, caminho), ...filtros), { includeMetadataChanges: true }, (s) => {
      if (!s.metadata.fromCache) {
        fonte.confirmado = true;
        fonte.falhou = false;
        tentativas = 0;
        clearTimeout(marcada);
      }
      // Depois de uma recusa, a cópia do aparelho ainda tem o que a pessoa não pode mais ver.
      if (fonte.falhou) return;
      guardar(s);
      publicar();
    }, (erro) => {
      console.error(erro);
      fonte.confirmado = false;
      fonte.falhou = true;
      if (erro.code === 'permission-denied') {
        guardar(null);
        void conferirCadastro(caminho.split('/')[1]!); // quase sempre quer dizer que a pessoa saiu da empresa
      }
      marcar();
      publicar();
    });
  }
  ligar();
  return fonte;
}

const maisNova = (a: Lista, b: Lista) => (b.criadoEm?.toMillis() ?? 0) - (a.criadoEm?.toMillis() ?? 0) || a.nome.localeCompare(b.nome, 'pt-BR');
const naOrdem = (a: Espaco, b: Espaco) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR');

function guardarListas(s: QuerySnapshot | null) {
  const lidas = (s?.docs ?? []).map((l) => ler<Lista>(l));
  d.crus = new Map(lidas.map((l) => [l.id, l]));
  d.listas = lidas.map((l) => ({ ...l, campos: arrumarCampos(l.campos ?? []) })).sort(maisNova);
}

/** Troca de empresa, de conta ou de papel: esquece tudo antes de buscar de novo, para nada da anterior ficar na tela. */
function seguirEmpresa() {
  const atual = empresaAberta();
  const chave = atual ? `${atual.empresa.id}/${atual.eu.uid}/${atual.eu.organizador}` : '';
  if (chave === d.chave) return;
  esquecer();
  d.chave = chave;
  if (atual) {
    const e = `empresas/${atual.empresa.id}`;
    // As regras recusam uma busca que possa trazer lista proibida: só o organizador pede todas.
    const minhas = atual.eu.organizador ? [] : [where('leitores', 'array-contains', atual.eu.uid)];
    fontes = [
      acompanhar(`${e}/listas`, minhas, guardarListas),
      acompanhar(`${e}/espacos`, [], (s) => { d.espacos = (s?.docs ?? []).map((x) => ler<Espaco>(x)).sort(naOrdem); }),
    ];
  }
  publicar();
}

function esquecer() {
  fontes.forEach((f) => f.parar());
  fontes = [];
  d = vazio();
}

const aoVoltar = () => { if (document.visibilityState === 'visible') fontes.forEach((f) => f.insistir()); };

/** Começa a acompanhar a empresa que estiver aberta. Devolve como parar, o que também esquece o que foi lido. */
export function vigiarListas(): () => void {
  const soltar = observarEmpresa(seguirEmpresa);
  seguirEmpresa();
  window.addEventListener('online', aoVoltar);
  document.addEventListener('visibilitychange', aoVoltar);
  return () => {
    soltar();
    window.removeEventListener('online', aoVoltar);
    document.removeEventListener('visibilitychange', aoVoltar);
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
 * pelo código. O servidor pode liberar a leitura um instante depois: a recusada é pedida de novo.
 */
export function useListasRef(lista: Pick<Lista, 'campos'> | null): ListasRef {
  const minhas = useListas();
  const empresaId = useEmpresa()?.empresa.id;
  const [outras, setOutras] = useState(() => new Map<string, Lista | null>()); // null: recusada
  const ids = lista ? referenciasDe(lista.campos) : [];
  const faltam = ids.filter((id) => !minhas.some((l) => l.id === id)).sort().join(' ');
  useEffect(() => {
    setOutras(new Map());
    if (!empresaId || !faltam) return;
    const mudar = (id: string, l: Lista | null) => setOutras((antes) => new Map(antes).set(id, l));
    const parar = faltam.split(' ').map((id) => {
      let tentativas = 0;
      let marcada: ReturnType<typeof setTimeout> | undefined;
      let desligar = () => {};
      const ligar = () => {
        desligar = onSnapshot(doc(db, `empresas/${empresaId}/listas/${id}`), (s) => {
          tentativas = 0;
          if (s.exists() || !s.metadata.fromCache) mudar(id, s.exists() ? ler<Lista>(s) : null);
        }, () => {
          mudar(id, null);
          marcada = setTimeout(ligar, Math.min(RESPOSTA * 2 ** tentativas++, 5 * 60_000));
        });
      };
      ligar();
      return () => { clearTimeout(marcada); desligar(); };
    });
    return () => parar.forEach((p) => p());
  }, [empresaId, faltam]);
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
  return { e: `empresas/${atual.empresa.id}`, uid: atual.eu.uid };
}

function exigirNome(nome: string): string {
  const limpo = nome.trim();
  if (!limpo || limpo.length > NOME_MAXIMO) throw new RangeError('Nome vazio ou comprido demais');
  return limpo;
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

/** Cria a lista pronta para usar, só com quem criou. `base`: um dos modelos, ou 'vazia', com um campo de nome. */
export function criarLista(espacoId: string, nome: string, base: keyof typeof MODELOS | 'vazia'): string {
  const { e, uid } = exigirEmpresa();
  const dados: Omit<Lista, 'id' | 'criadoEm'> = {
    // Cópia: o modelo é o mesmo para todas as listas e nunca pode mudar.
    ...(structuredClone(base === 'vazia' ? VAZIA : MODELOS[base]) as Estrutura),
    nome: exigirNome(nome), espacoId, papeis: { [uid]: 'editor' }, papeisEspaco: {}, leitores: [uid], leitoresRef: [], referencias: [],
    estruturaPor: uid, duplicadaDe: null, arquivada: false, concluidaEm: null, criadoPor: uid,
  };
  const nova = doc(collection(db, `${e}/listas`));
  enviar({ caminho: nova.path, descricao: `Criação da lista ${dados.nome}`, esperado: { criadoPor: uid } }, () => setDoc(nova, { ...dados, criadoEm: serverTimestamp() }));
  return nova.id;
}

/**
 * Grava campos, grupos e unidades. `lista` é a que a pessoa viu ao começar a editar e `e` é como ela deixou: o que outra
 * pessoa mudou no meio do caminho fica. Lança `RangeError`, com o texto para a tela, se a mudança não puder ser feita.
 */
export function salvarEstrutura(lista: Lista, e: Estrutura): void {
  const { e: empresa, uid } = exigirEmpresa();
  conferirEstrutura(lista.campos, e.campos);
  const cru = d.crus.get(lista.id) ?? lista;
  const antes = { ...cru, campos: arrumarCampos(cru.campos) };
  const depois = juntarEstrutura(lista, e, antes);
  conferirEstrutura(antes.campos, depois.campos); // a outra pessoa também pode ter criado um campo de quantidade

  const mudou: Partial<Estrutura> = {};
  if (!igual(depois.agrupamento, cru.agrupamento)) mudou.agrupamento = depois.agrupamento;
  if (!igual(depois.unidades, cru.unidades)) mudou.unidades = depois.unidades;
  const mudouCampos = !igual(depois.campos, cru.campos);
  if (mudouCampos && depois.temQuantidade !== cru.temQuantidade) mudou.temQuantidade = depois.temQuantidade;
  if (!mudouCampos && Object.keys(mudou).length === 0) return;

  const caminho = `${empresa}/listas/${lista.id}`;
  const alvo = doc(db, caminho);
  const esperado = { ...mudou, ...(mudouCampos && { campos: depois.campos }) } as unknown as Record<string, Json>;
  enviar({ caminho, descricao: `Campos da lista ${lista.nome}`, esperado }, () => {
    if (!mudouCampos) return updateDoc(alvo, mudou);
    const assinatura = { referencias: referenciasDe(depois.campos), estruturaPor: uid };
    const lote = writeBatch(db);
    const soNovos = igual(depois.campos.slice(0, cru.campos.length), cru.campos);
    // Gravar `campos` inteiro apagaria o campo que outra pessoa acabou de criar e que ainda não chegou aqui. Por isso
    // saem só as versões conhecidas e entram as novas, no mesmo lote: o que este aparelho não conhece fica.
    if (!soNovos) lote.update(alvo, { campos: arrayRemove(...cru.campos), estruturaPor: uid });
    const entram: Campo[] = soNovos ? depois.campos.slice(cru.campos.length) : depois.campos;
    lote.update(alvo, { ...mudou, campos: arrayUnion(...entram), ...assinatura });
    return lote.commit();
  });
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
