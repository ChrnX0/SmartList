// Segunda cópia dos registros de pendentes.ts, num IndexedDB. O navegador leva o localStorage ao disco com atraso: se ele
// morre de repente, o registro some, e a pessoa nunca saberia de uma recusa. Aqui ele chega ao disco na hora.
// Quem lê e conta continua sendo pendentes.ts, no localStorage; este arquivo só devolve, ao abrir, o que faltar lá.
// O banco é só disto: mudar a versão do 'smartlist' poderia travar outra aba, a saída ou o service worker.
import { comPrazo, semBanco } from './controle';
import type { Operacao } from './pendentes';

/**
 * Fica no lugar do registro apagado. Sem esta marca, ele voltaria: pelo localStorage que ainda não tinha ido ao disco,
 * ou por uma gravação atrasada de outra aba.
 */
export type Apagada = { id: string; apagada: number }; // a hora em que foi apagado
export type Linha = Operacao | Apagada;

const TABELA = 'operacoes';
/** Folga de sobra para o localStorage chegar ao disco. A marca vencida ainda vale na abertura que a encontra, e só então é apagada. */
const UM_DIA = 86_400_000;

let banco: IDBDatabase | null = null;
let abrindo = false;
let ligada = false; // fica falso sem IndexedDB ou se ele não abrir: aí vale só o localStorage
let esperando: (() => void)[] = []; // o que foi pedido antes de o banco abrir, na ordem
let juntar: (daCopia: Linha[]) => Linha[] = () => [];
let pronta: Promise<void> = Promise.resolve();

/** Abre a cópia. `aoAbrir` recebe tudo o que há nela e devolve o que falta gravar. */
export function ligarCopia(aoAbrir: typeof juntar): void {
  if (semBanco()) return;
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
          }).then(() => pronto());
          terminar();
        } catch (erro) { desistir(erro); }
      };
    } catch (erro) { desistir(erro); }
  });
}

/** Termina quando está no disco, ou com false quando não deu. Pode lançar erro na hora, se o banco foi fechado. */
function transacao(usar: (tabela: IDBObjectStore) => void): Promise<boolean> {
  const t = banco!.transaction(TABELA, 'readwrite', { durability: 'strict' });
  const fim = new Promise<boolean>((pronto) => {
    t.oncomplete = () => pronto(true);
    t.onabort = () => {
      if (t.error?.name !== 'ConstraintError') console.error(t.error); // já existia: não é defeito, ver `porNaCopia`
      pronto(false);
    };
  });
  usar(t.objectStore(TABELA));
  return fim;
}

/**
 * As transações do banco andam na ordem em que foram pedidas. Com ele aberto, o pedido sai antes de esta função voltar.
 * Devolve false se não deu.
 */
function pedir(usar: (tabela: IDBObjectStore) => void): Promise<boolean> {
  if (!ligada) return Promise.resolve(false);
  return new Promise((pronto) => {
    let refeito = false;
    const fazer = () => {
      if (!ligada) return pronto(false);
      try {
        void transacao(usar).then(pronto);
      } catch (erro) {
        // O banco caiu sem avisar: abre de novo e refaz o pedido, uma vez só.
        console.error(erro);
        banco = null;
        if (refeito) return pronto(false);
        refeito = true;
        esperando.push(fazer);
        if (!abrindo) void abrir();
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

// O que já foi mandado apagar, para `copiaEmDia` conferir se saiu mesmo.
const apagados = new Set<string>();
const pessoasFora = new Map<string, (id: string) => boolean>(); // de quem saiu, e o que poupar
let apagando: Promise<unknown> = Promise.resolve();

/** `escolher` entrega os códigos a apagar. Cada um vira uma marca; se ela não couber no disco, o registro sai sem deixar marca. */
function apagar(escolher: (tabela: IDBObjectStore, entregar: (ids: string[]) => void) => void) {
  const tentar = (tirar: (tabela: IDBObjectStore, id: string) => void) => pedir((tabela) => escolher(tabela, (ids) => {
    for (const id of ids) tirar(tabela, id);
    tabela.transaction.commit?.();
  }));
  const fim = tentar((tabela, id) => void tabela.put({ id, apagada: Date.now() } satisfies Apagada))
    .then((coube) => coube || tentar((tabela, id) => void tabela.delete(id)));
  apagando = Promise.all([apagando, fim]);
}

export function apagarDaCopia(ids: string[]): void {
  for (const id of ids) apagados.add(id);
  apagar((_, entregar) => entregar(ids));
}

/**
 * Apaga `ids` e tudo o mais que houver desta pessoa, menos o que `poupar` disser. `aoAchar` recebe o que só estava aqui.
 * Espere por `copiaEmDia` para saber que terminou.
 */
export function apagarPessoaDaCopia(uid: string, ids: string[], poupar: (id: string) => boolean, aoAchar: (ids: string[]) => void): void {
  for (const id of ids) apagados.add(id);
  pessoasFora.set(uid, poupar);
  apagar((tabela, entregar) => {
    const tudo = tabela.getAll() as IDBRequest<Linha[]>;
    tudo.onsuccess = () => {
      const achados = tudo.result.filter((l) => 'uid' in l && l.uid === uid && !poupar(l.id)).map((l) => l.id);
      entregar([...new Set([...ids, ...achados])]);
      aoAchar(achados);
    };
  });
}

/**
 * Espera o que já foi pedido chegar ao disco. Devolve true só se conferiu que nada do que foi mandado apagar ficou.
 * Passado o prazo, devolve false: uma cópia travada não pode prender quem sai.
 */
export function copiaEmDia(prazoMs: number): Promise<boolean> {
  if (semBanco()) return Promise.resolve(true);
  const ficou = (l: Linha) => 'uid' in l && (apagados.has(l.id) || pessoasFora.get(l.uid)?.(l.id) === false);
  return comPrazo((async () => {
    await apagando;
    let limpa = false;
    const leu = await pedir((tabela) => {
      const tudo = tabela.getAll() as IDBRequest<Linha[]>;
      tudo.onsuccess = () => { limpa = !tudo.result.some(ficou); };
    });
    return leu && limpa;
  })(), prazoMs);
}
