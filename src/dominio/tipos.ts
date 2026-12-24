// Formato dos dados do app. Os nomes são os mesmos gravados no banco.
// Só o tipo é importado: este módulo não carrega o Firebase.
import type { Timestamp } from 'firebase/firestore';
import type { Ver } from './ver';

/**
 * Data do relógio do servidor. Nula quer dizer "não aconteceu".
 * As leituras usam `serverTimestamps: 'estimate'`: enquanto a gravação não chega lá, vem uma data estimada, não nula.
 */
export type DataServidor = Timestamp | null;

export type Papel = 'editor' | 'baixa' | 'leitor'; // organizador fica em membros
export type TipoCampo = 'texto' | 'numero' | 'escolha' | 'data' | 'pessoa' | 'marcacao' | 'quantidade' | 'referencia';
export interface Campo {
  id: string;
  nome: string;
  tipo: TipoCampo;
  opcoes?: string[];
  /** De 0 a 7, por opção. Sem escolha aqui, a cor sai do lugar da opção: ver `corDaOpcao`. */
  cores?: Record<string, number>;
  /** O item não entra sem este campo preenchido. */
  obrigatorio?: boolean;
  /** Como o item novo já vem preenchido, no texto que a pessoa escreveria. */
  padrao?: string;
  listaRef?: string;
  listaRefNome?: string; // o nome da outra lista quando foi escolhida, para explicar a quem não pode mais lê-la
  removido?: boolean;
  /** O lugar na tela; pode ter vírgula. A posição no banco não diz nada; só serve se faltar `ordem`: ver `arrumarCampos`. */
  ordem?: number;
}
export interface NivelGrupo { campoId: string; campoRefId?: string } // campoRefId: agrupar por campo da lista referenciada
export type Valor = string | number | boolean | null; // referencia = itemId; pessoa = uid; data = "AAAA-MM-DD"
export type TipoHistorico = 'criacao' | 'baixa' | 'estorno' | 'restauracao' | 'edicao' | 'exclusao' | 'recuperacao';

export interface Empresa {
  id: string;
  nome: string;
  criadoPor: string;
  criadoEm: DataServidor;
}

export interface Membro {
  id: string;
  uid: string;
  nome: string;
  email: string;
  fotoUrl: string;
  organizador: boolean;
  avisos: Record<string, boolean>; // por listaId
}

export interface Convite {
  id: string; // e-mail em minúsculas
  email: string;
  organizador: boolean;
  papeisEspaco: Record<string, Papel>; // por espacoId
  papeisLista: Record<string, Papel>; // por listaId
  criadoPor: string;
  // Copiados no convite porque quem ainda não aceitou não pode ler a empresa nem os membros.
  nomeEmpresa: string;
  convidadoPorNome: string;
}

export interface Espaco {
  id: string;
  nome: string;
  ordem: number;
  papeis: Record<string, Papel>; // por uid
  criadores: string[];
  arquivado: boolean;
}

export interface Lista {
  id: string;
  nome: string;
  espacoId: string;
  campos: Campo[];
  agrupamento: NivelGrupo[];
  temQuantidade: boolean;
  unidades: string[];
  papeis: Record<string, Papel>; // por uid
  papeisEspaco: Record<string, Papel>; // por uid, mantido pelo servidor
  leitores: string[]; // mantido pelo servidor
  leitoresRef: string[]; // mantido pelo servidor
  referencias: string[]; // listaIds
  estruturaPor: string | null; // uid de quem gravou campos ou referências
  duplicadaDe: string | null;
  arquivada: boolean;
  concluidaEm: DataServidor;
  criadoPor: string;
  criadoEm: DataServidor;
}

/** Um jeito de ver a lista, guardado com nome. `equipe`: aparece para todos que receberam a lista; senão, só para `dono`. */
export interface Visao {
  id: string;
  nome: string;
  dono: string; // uid
  equipe: boolean;
  ver: Ver;
}

export interface Item {
  id: string;
  valores: Record<string, Valor>; // por campoId
  pedida: number; // milésimos
  baixada: number; // milésimos
  unidade: string;
  dataPedido: string; // "AAAA-MM-DD"
  restauradoEm: DataServidor;
  concluidoEm: DataServidor;
  excluidoEm: DataServidor;
  criadoPor: string;
  criadoEm: DataServidor;
  ultimo: { id: string; tipo: TipoHistorico; uid: string; em: Timestamp };
}

export interface Historico {
  id: string;
  itemId: string;
  tipo: TipoHistorico;
  quantidade: number; // milésimos; negativa em estorno e restauração
  alvo: string | null; // no estorno, o id da baixa desfeita
  mudancas: Record<string, { de: Valor; para: Valor }> | null;
  uid: string;
  em: Timestamp; // relógio do aparelho
  registradoEm: DataServidor; // relógio do servidor
  silencioso: boolean; // não gera aviso
}
