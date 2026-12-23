// Segunda cópia dos registros de pendentes.ts, num IndexedDB. O navegador leva o localStorage ao disco com atraso: se ele
// morre de repente, o registro some, e a pessoa nunca saberia de uma recusa. Aqui ele chega ao disco na hora.
// Quem lê e conta continua sendo pendentes.ts, no localStorage; este arquivo só devolve, ao abrir, o que faltar lá.
// O banco é só disto: mudar a versão do 'smartlist' poderia travar outra aba, a saída ou o service worker.
import { comPrazo } from './controle';
import type { Operacao } from './pendentes';

/**
 * Fica no lugar do registro apagado. Sem esta marca, ele voltaria: pelo localStorage que ainda não tinha ido ao disco,
 * ou por uma gravação atrasada de outra aba.
 */
export type Apagada = { id: string; apagada: number }; // a hora em que foi apagado
export type Linha = Operacao | Apagada;

const TABELA = 'operacoes';
/** Folga de sobra para o localStorage chegar ao disco; depois disso, a marca não serve para mais nada. */
const UM_DIA = 86_400_000;

let banco: IDBDatabase | null = null;
let abrindo = false;
let ligada = false; // fica falso sem IndexedDB ou se ele não abrir: aí vale só o localStorage
let esperando: (() => void)[] = []; // o que foi pedido antes de o banco abrir, na ordem
let juntar: (daCopia: Linha[]) => Linha[] = () => [];
let pronta: Promise<void> = Promise.resolve();

/** Abre a cópia. `aoAbrir` recebe tudo o que há nela e devolve o que falta gravar. */
export function ligarCopia(aoAbrir: typeof juntar): void {
  if (typeof indexedDB === 'undefined' || !indexedDB) return;
  juntar = aoAbrir;
  ligada = true;
  pronta = abrir();
}

/** Termina quando o que estava na cópia já foi devolvido, ou quando se sabe que não há cópia. Se o navegador travar, não termina. */
export const copiaPronta = (): Promise<void> => pronta;
export const esperarCopia = (prazoMs: number): Promise<boolean> => comPrazo(pronta, prazoMs);

function abrir(): Promise<void> {
  abrindo = true;
  return new Promise((pronto) => {
    const terminar = () => {
      abrindo = false;
      for (const fazer of esperando.splice(0)) fazer();
    };
    const desistir = (erro: unknown) => {
      console.error(erro);
      banco = null;
      ligada = false;
      terminar();
      pronto();
    };
    try {
      const pedido = indexedDB.open('smartlist-pendentes', 1);
      pedido.onupgradeneeded = () => void pedido.result.createObjectStore(TABELA, { keyPath: 'id' });
      pedido.onerror = () => desistir(pedido.error);
      pedido.onsuccess = () => {
        banco = pedido.result;
        banco.onclose = () => { banco = null; }; // o navegador fechou por conta própria: o próximo uso abre de novo
        banco.onversionchange = () => { banco?.close(); banco = null; };
        // Primeiro junta as duas cópias; o que já estava pedido vem depois, na mesma ordem.
        try {
          void transacao((tabela) => {
            const pedidoTudo = tabela.getAll() as IDBRequest<Linha[]>;
            pedidoTudo.onsuccess = () => {
              for (const linha of pedidoTudo.result) if ('apagada' in linha && Math.abs(Date.now() - linha.apagada) > UM_DIA) tabela.delete(linha.id);
              for (const linha of juntar(pedidoTudo.result)) tabela.put(linha);
            };
          }).then(pronto);
          terminar();
        } catch (erro) { desistir(erro); }
      };
    } catch (erro) { desistir(erro); }
  });
}

/** Termina quando está no disco, ou quando não deu. Pode lançar erro na hora, se o banco foi fechado. */
function transacao(usar: (tabela: IDBObjectStore) => void): Promise<void> {
  const t = banco!.transaction(TABELA, 'readwrite', { durability: 'strict' });
  const fim = new Promise<void>((pronto) => {
    t.oncomplete = () => pronto();
    t.onabort = () => {
      if (t.error?.name !== 'ConstraintError') console.error(t.error); // já existia: não é defeito, ver `porNaCopia`
      pronto();
    };
  });
  usar(t.objectStore(TABELA));
  return fim;
}

/** As transações do banco andam na ordem em que foram pedidas. Com ele aberto, o pedido sai antes de esta função voltar. */
function pedir(usar: (tabela: IDBObjectStore) => void): Promise<void> {
  if (!ligada) return Promise.resolve();
  return new Promise((pronto) => {
    const fazer = () => {
      if (!ligada) return pronto();
      try {
        void transacao(usar).then(pronto);
      } catch (erro) {
        // O banco caiu sem avisar. Ao abrir de novo, ele é comparado com o localStorage e se acerta.
        console.error(erro);
        banco = null;
        void abrir();
        pronto();
      }
    };
    if (banco) return fazer();
    esperando.push(fazer);
    if (!abrindo) void abrir();
  });
}

/** Registro novo. `add` só grava se não houver nada com este código: um registro já apagado não volta. */
export function porNaCopia(op: Operacao): void {
  void pedir((tabela) => {
    tabela.add(op);
    tabela.transaction.commit?.(); // não espera mais nada: o navegador já pode gravar, mesmo que a página morra agora
  });
}

/** Muda um registro, a não ser que ele já tenha sido apagado. */
export function mudarNaCopia(op: Operacao): void {
  void pedir((tabela) => {
    const atual = tabela.get(op.id) as IDBRequest<Linha | undefined>;
    atual.onsuccess = () => { if (!atual.result || !('apagada' in atual.result)) tabela.put(op); };
  });
}

export function apagarDaCopia(ids: string[]): void {
  void pedir((tabela) => {
    for (const id of ids) tabela.put({ id, apagada: Date.now() } satisfies Apagada);
    tabela.transaction.commit?.();
  });
}

/**
 * Apaga `ids` e tudo o mais que houver desta pessoa, menos o que `poupar` disser. `aoAchar` recebe o que só estava aqui.
 * Espere por `copiaEmDia` para saber que terminou.
 */
export function apagarPessoaDaCopia(uid: string, ids: string[], poupar: (id: string) => boolean, aoAchar: (ids: string[]) => void): void {
  void pedir((tabela) => {
    const tudo = tabela.getAll() as IDBRequest<Linha[]>;
    tudo.onsuccess = () => {
      const achados = tudo.result.filter((l) => 'uid' in l && l.uid === uid && !poupar(l.id)).map((l) => l.id);
      for (const id of new Set([...ids, ...achados])) tabela.put({ id, apagada: Date.now() } satisfies Apagada);
      aoAchar(achados);
    };
  });
}

/** Espera o que já foi pedido chegar ao disco. Devolve false se passar do prazo: uma cópia travada não pode prender quem sai. */
export const copiaEmDia = (prazoMs: number): Promise<boolean> => comPrazo(pedir((tabela) => void tabela.count()), prazoMs);
