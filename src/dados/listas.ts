// Os espaços e as listas da empresa aberta, sempre atualizados pelo banco, e tudo o que grava neles.
// O estado fica aqui, e não numa tela, para a pessoa ir e voltar entre as telas sem carregar de novo.
import {
  arrayRemove, arrayUnion, collection, doc, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
  type DocumentSnapshot, type FirestoreError, type QueryConstraint, type QuerySnapshot, type SnapshotMetadata, type Unsubscribe,
} from 'firebase/firestore';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { arrumarCampos, arrumarLista, conferirEstrutura, igual, juntarEstrutura, referenciasDe, versoesQueValem, type Estrutura } from '../dominio/estrutura';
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
/** As das listas puxadas, que duram só enquanto a tela delas está aberta. */
const avulsas = new Set<Fonte>();

const RESPOSTA = 10_000;

/**
 * Depois que a pessoa é removida e volta, a busca pode ficar muda, sem resposta nem erro (ver empresa.ts). Medido no
 * emulador, com duas abas: desligar e pedir de novo basta para ela responder.
 */
function acompanhar<S extends { metadata: SnapshotMetadata }>(
  escutar: (dados: (s: S) => void, falhou: (erro: FirestoreError) => void) => Unsubscribe,
  guardar: (s: S | null) => void, // null: recusado
  desconfiar = false, // só aceita resposta do servidor, desde o começo
): Fonte {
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
    desligar = escutar((s) => {
      if (!s.metadata.fromCache) {
        fonte.confirmado = true;
        fonte.falhou = desconfiar = false;
        tentativas = 0;
        clearTimeout(marcada);
      }
      // Depois de uma recusa, a cópia do aparelho ainda tem o que a pessoa não pode mais ver.
      if (desconfiar) return;
      guardar(s);
      publicar();
    }, (erro) => {
      console.error(erro);
      fonte.confirmado = false;
      fonte.falhou = desconfiar = true;
      if (erro.code === 'permission-denied') guardar(null);
      marcar();
      publicar();
    });
  }
  ligar();
  return fonte;
}

/** Uma coleção da empresa inteira, ou o que os filtros deixarem. */
const colecao = (empresaId: string, nome: string, filtros: QueryConstraint[], guardar: (s: QuerySnapshot | null) => void) =>
  acompanhar<QuerySnapshot>(
    (dados, falhou) => onSnapshot(query(collection(db, `empresas/${empresaId}/${nome}`), ...filtros), { includeMetadataChanges: true }, dados, falhou),
    (s) => {
      guardar(s);
      if (!s) void conferirCadastro(empresaId); // quase sempre quer dizer que a pessoa saiu da empresa
    },
  );

const maisNova = (a: Lista, b: Lista) => (b.criadoEm?.toMillis() ?? 0) - (a.criadoEm?.toMillis() ?? 0) || a.nome.localeCompare(b.nome, 'pt-BR');
const naOrdem = (a: Espaco, b: Espaco) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR');

function guardarListas(s: QuerySnapshot | null) {
  const lidas = (s?.docs ?? []).map((l) => ler<Lista>(l));
  d.crus = new Map(lidas.map((l) => [l.id, l]));
  d.listas = lidas.map(arrumarLista).sort(maisNova);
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

const aoVoltar = () => { if (document.visibilityState === 'visible') [...fontes, ...avulsas].forEach((f) => f.insistir()); };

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
      return [id, acompanhar<DocumentSnapshot>((dados, falhou) => onSnapshot(alvo, { includeMetadataChanges: true }, dados, falhou), guardar, suspensa || d.recusadas.has(id))];
    }));
    desta.current = agora;
    agora.forEach((f) => avulsas.add(f));
    return () => agora.forEach((f) => { f.parar(); avulsas.delete(f); });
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
  // Cópia: o modelo é o mesmo para todas as listas e nunca pode mudar.
  const modelo = structuredClone(base === 'vazia' ? VAZIA : MODELOS[base]) as Estrutura;
  const dados: Omit<Lista, 'id' | 'criadoEm'> = {
    ...modelo, campos: arrumarCampos(modelo.campos),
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
 *
 * Grava só os campos que esta pessoa mudou, criou ou moveu. Se outra mudar um campo diferente, mesmo sem internet, valem
 * as duas mudanças; se for o mesmo campo, vale a versão inteira de quem chegou por último ao servidor.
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
  // Os que ninguém mudou, mas que no banco estão sem `ordem` ou com a segunda quantidade. A marca `auto` faz esta versão
  // perder para a mudança que outra pessoa tenha feito no campo sem este aparelho saber.
  const gravadas = new Map(versoesQueValem(cru.campos).map((c) => [c.id, c]));
  const acertos = antes.campos.filter((c) => !meus.some((m) => m.id === c.id) && !igual(c, gravadas.get(c.id)));
  const entram: Campo[] = [...meus, ...acertos.map((c) => ({ ...c, auto: true as const }))];
  // Saem as versões conhecidas desses campos. A nova sai também: se já estava lá, volta no fim, e a última é a que vale.
  const antigas = cru.campos.filter((c) => entram.some((x) => x.id === c.id));
  const saem = [...antigas, ...meus.filter((c) => estavam.has(c.id))];
  const [refAntes, refDepois] = [referenciasDe(antes.campos), referenciasDe(depois.campos)];
  const refSaem = refAntes.filter((id) => !refDepois.includes(id));
  const refEntram = refDepois.filter((id) => !refAntes.includes(id));

  enviar({ ...op, porId: { campos: meus as unknown as { id: string }[] } }, () => {
    const lote = writeBatch(db);
    if (saem.length > 0) {
      lote.update(alvo, { campos: arrayRemove(...saem), estruturaPor: uid, ...(refSaem.length > 0 && { referencias: arrayRemove(...refSaem) }) });
    }
    lote.update(alvo, { ...mudou, campos: arrayUnion(...entram), estruturaPor: uid, ...(refEntram.length > 0 && { referencias: arrayUnion(...refEntram) }) });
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
