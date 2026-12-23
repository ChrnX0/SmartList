// Apaga do aparelho a cópia das listas quando a pessoa sai, para a próxima não encontrar nada.
import { clearIndexedDbPersistence } from 'firebase/firestore';
import { app, db } from './firebase';

// ---------- De quem é a cópia ----------
// Fica num banco próprio e não no localStorage, que o navegador leva ao disco com atraso: depois de uma queda
// ele voltaria dizendo que a cópia é da pessoa anterior, e o app apagaria a de quem está usando.

export type Controle = {
  dono: string | null; // o uid de quem são as listas guardadas no aparelho
  saindo: string | null; // o uid de quem tocou em Sair e ainda não teve os dados apagados
};
const TABELA = 'controle';

// Sem IndexedDB o Firestore também não guarda cópia: não há o que controlar.
const semBanco = () => typeof indexedDB === 'undefined' || !indexedDB;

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

/** Estas informações já ficaram no localStorage; o que sobrou lá pode estar velho e não vale mais. */
export function apagarChavesAntigas(): void {
  try {
    for (const chave of ['smartlist:dono', 'smartlist:limpar']) localStorage.removeItem(chave);
  } catch { /* ninguém mais as lê */ }
}

/** Devolve null se não der para ler; aí não se sabe de quem é a cópia, e ninguém deve ver o app. */
export async function lerControle(): Promise<Controle | null> {
  if (semBanco()) return { dono: null, saindo: null };
  let lido: Controle | null = null;
  await comPrazo(usarControle('readonly', (tabela) => {
    const [dono, saindo] = [tabela.get('dono'), tabela.get('saindo')];
    return () => { lido = { dono: dono.result ?? null, saindo: saindo.result ?? null }; };
  }));
  return lido;
}

/** Termina só quando está no disco. Devolve false se não conseguiu. */
export async function gravarControle(mudancas: Partial<Controle>): Promise<boolean> {
  if (semBanco()) return true;
  return comPrazo(usarControle('readwrite', (tabela) => {
    for (const [chave, uid] of Object.entries(mudancas)) {
      if (uid === null) tabela.delete(chave);
      else tabela.put(uid, chave);
    }
    return () => true;
  }));
}

// ---------- Entre as abas ----------

// Mudar esta chave avisa as outras abas: elas também mostram os dados antigos e precisam recarregar.
export const CHAVE_RECOMECAR = 'smartlist:recomecar';
export function avisarOutrasAbas(): void {
  try {
    localStorage.setItem(CHAVE_RECOMECAR, String(Date.now()));
  } catch { /* sem localStorage as abas não se falam; elas ainda percebem a troca pela conta */ }
}

/**
 * Uma limpeza por vez entre as abas: uma atrasada não pode apagar o que a próxima pessoa já gravou.
 * Rejeita se a vez não chegar em 20 segundos: uma aba suspensa pelo celular não pode prender as outras para sempre.
 */
export async function umaPorVez<T>(fazer: () => Promise<T>): Promise<T> {
  const travas = navigator.locks as LockManager | undefined; // navegador antigo não tem
  if (!travas) return fazer();
  const espera = new AbortController();
  const relogio = setTimeout(() => espera.abort(), 20_000);
  try {
    return await (travas.request('smartlist:limpeza', { signal: espera.signal }, () => {
      clearTimeout(relogio); // o prazo é só para a vez chegar
      return fazer();
    }) as Promise<T>);
  } finally {
    clearTimeout(relogio);
  }
}

// ---------- Apagar ----------

/** Resultado da promessa, ou false se ela falhar ou demorar demais: uma aba travada não pode prender quem está saindo. */
export function comPrazo(promessa: Promise<unknown>, prazoMs = 5000): Promise<boolean> {
  return new Promise((pronto) => {
    const relogio = setTimeout(() => pronto(false), prazoMs);
    promessa.then((valor) => pronto(valor !== false), (erro) => { console.error(erro); pronto(false); })
      .finally(() => clearTimeout(relogio));
  });
}

/**
 * Esvazia as tabelas do banco do Firestore sem apagar o banco. Serve para quando outra aba o segura aberto:
 * nesse caso o navegador adia a exclusão, mas deixa apagar o conteúdo.
 * Devolve false se o banco não existe com este nome.
 */
function esvaziar(): Promise<boolean> {
  return new Promise((sim, nao) => {
    // O nome que o Firestore dá ao banco dele (indexedDbStoragePrefix, no código do SDK).
    const pedido = indexedDB.open(`firestore/${app.name}/${app.options.projectId}/main`);
    let existe = true;
    // Só acontece se o banco não existia. Cancela: um banco vazio criado aqui quebraria o Firestore depois.
    pedido.onupgradeneeded = () => { existe = false; pedido.transaction!.abort(); };
    pedido.onerror = () => (existe ? nao(pedido.error) : sim(false));
    pedido.onsuccess = () => {
      const banco = pedido.result;
      banco.onversionchange = () => banco.close();
      // Estas só têm contadores e controle de abas, e o Firestore não abre sem elas.
      const tabelas = [...banco.objectStoreNames].filter((t) => !/Global$|^owner$|^clientMetadata$/.test(t));
      const fim = (terminar: () => void) => () => { banco.close(); terminar(); };
      if (tabelas.length === 0) return fim(() => sim(false))();
      const transacao = banco.transaction(tabelas, 'readwrite');
      for (const tabela of tabelas) transacao.objectStore(tabela).clear();
      transacao.oncomplete = fim(() => sim(true));
      transacao.onabort = fim(() => nao(transacao.error));
    };
  });
}

/**
 * O que empresa.ts guarda sobre a cópia de cada pessoa. Sai só depois da cópia: `fora` existe porque ela pode continuar
 * contando uma empresa de que a pessoa saiu. Sem a cópia, o app volta a perguntar tudo ao servidor, e não faz falta.
 * Vale para qualquer conta: sem cópia no aparelho, nenhuma destas chaves tem uso.
 */
function apagarChavesDaCopia() {
  try {
    for (const chave of Object.keys(localStorage)) if (/^smartlist:(fora|escondidos):/.test(chave)) localStorage.removeItem(chave);
  } catch { /* sem localStorage não há chaves */ }
}

/** Tira do aparelho tudo o que o Firestore guardou. Devolve false se algo legível pode ter ficado. */
export async function limparCopia(): Promise<boolean> {
  const esvaziou = await comPrazo(esvaziar());
  const apagou = await comPrazo(clearIndexedDbPersistence(db));
  if (!esvaziou && !apagou) return false;
  apagarChavesDaCopia();
  return true;
}
