// De quem são os dados guardados neste aparelho, e se ele está ligado para receber avisos.
// Fica num banco próprio e não no localStorage, que o navegador leva ao disco com atraso: depois de uma queda
// ele voltaria dizendo que a cópia é da pessoa anterior, e o app apagaria a de quem está usando.
// O service worker também lê daqui, para não mostrar o aviso de uma pessoa a outra: nada de Firebase neste arquivo.

/** O cadastro deste aparelho nos avisos. `fid`: o código que o Google dá a ele. `empresas`: onde o código foi gravado. */
export interface Aparelho { uid: string; fid: string; empresas: string[] }

export type Controle = {
  dono: string | null; // o uid de quem são as listas guardadas no aparelho
  saindo: string | null; // o uid de quem tocou em Sair e ainda não teve os dados apagados
  aparelho: Aparelho | null; // nulo: os avisos estão desligados aqui
  vistos: string[] | null; // os registros que já viraram aviso: o Google pode mandar o mesmo de novo
};
const TABELA = 'controle';
const VAZIO: Controle = { dono: null, saindo: null, aparelho: null, vistos: null };

// Sem IndexedDB o Firestore também não guarda cópia: não há o que controlar.
export const semBanco = () => typeof indexedDB === 'undefined' || !indexedDB;

function abrirControle(): Promise<IDBDatabase> {
  return new Promise((sim, nao) => {
    const pedido = indexedDB.open('smartlist', 1);
    pedido.onupgradeneeded = () => void pedido.result.createObjectStore(TABELA);
    pedido.onsuccess = () => sim(pedido.result);
    pedido.onerror = () => nao(pedido.error);
  });
}

async function usarControle<T>(modo: IDBTransactionMode, fazer: (tabela: IDBObjectStore) => () => T): Promise<T> {
  const banco = await abrirControle();
  try {
    return await new Promise<T>((sim, nao) => {
      // 'strict': só dá por gravado depois de estar no disco.
      const transacao = banco.transaction(TABELA, modo, { durability: 'strict' });
      const resultado = fazer(transacao.objectStore(TABELA));
      transacao.oncomplete = () => sim(resultado());
      transacao.onabort = () => nao(transacao.error);
    });
  } finally {
    banco.close();
  }
}

/** Devolve null se não der para ler; aí não se sabe de quem é a cópia, e ninguém deve ver o app. */
export async function lerControle(): Promise<Controle | null> {
  if (semBanco()) return VAZIO;
  let lido: Controle | null = null;
  await comPrazo(usarControle('readonly', (tabela) => {
    const pedidos = Object.keys(VAZIO).map((chave) => [chave, tabela.get(chave)] as const);
    return () => { lido = Object.fromEntries(pedidos.map(([chave, p]) => [chave, p.result ?? null])) as Controle; };
  }));
  return lido;
}

/** Termina só quando está no disco. Devolve false se não conseguiu. */
export async function gravarControle(mudancas: Partial<Controle>): Promise<boolean> {
  if (semBanco()) return true;
  return comPrazo(usarControle('readwrite', (tabela) => {
    for (const [chave, valor] of Object.entries(mudancas)) {
      if (valor === null) tabela.delete(chave);
      else tabela.put(valor, chave);
    }
    return () => true;
  }));
}

/** Resultado da promessa, ou false se ela falhar ou demorar demais: uma aba travada não pode prender quem está saindo. */
export function comPrazo(promessa: Promise<unknown>, prazoMs = 5000): Promise<boolean> {
  return new Promise((pronto) => {
    const relogio = setTimeout(() => pronto(false), prazoMs);
    promessa.then((valor) => pronto(valor !== false), (erro) => { console.error(erro); pronto(false); })
      .finally(() => clearTimeout(relogio));
  });
}

/**
 * Esvazia as tabelas de um banco do Firebase sem apagar o banco. Serve para quando outra aba o segura aberto:
 * nesse caso o navegador adia a exclusão, mas deixa apagar o conteúdo. `poupar`: as tabelas que ficam.
 * Devolve false se o banco não existe com este nome.
 */
export function esvaziarBanco(nome: string, poupar = /^$/): Promise<boolean> {
  return new Promise((sim, nao) => {
    const pedido = indexedDB.open(nome);
    let existe = true;
    // Só acontece se o banco não existia. Cancela: um banco vazio criado aqui quebraria o Firebase depois.
    pedido.onupgradeneeded = () => { existe = false; pedido.transaction!.abort(); };
    pedido.onerror = () => (existe ? nao(pedido.error) : sim(false));
    pedido.onsuccess = () => {
      const banco = pedido.result;
      banco.onversionchange = () => banco.close();
      const tabelas = [...banco.objectStoreNames].filter((t) => !poupar.test(t));
      const fim = (terminar: () => void) => () => { banco.close(); terminar(); };
      if (tabelas.length === 0) return fim(() => sim(false))();
      const transacao = banco.transaction(tabelas, 'readwrite');
      for (const tabela of tabelas) transacao.objectStore(tabela).clear();
      transacao.oncomplete = fim(() => sim(true));
      transacao.onabort = fim(() => nao(transacao.error));
    };
  });
}
