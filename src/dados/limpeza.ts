// Apaga do aparelho a cópia das listas quando a pessoa sai, para a próxima não encontrar nada.
import { clearIndexedDbPersistence } from 'firebase/firestore';
import { app, db } from './firebase';

// Fica marcada enquanto a limpeza não termina. Se o app fechar no meio, a próxima abertura continua.
const CHAVE = 'smartlist:limpar';
const PRAZO_MS = 5000;

/** O uid de quem saiu e ainda não teve os dados apagados; null se não há limpeza a fazer. */
export function limpezaPendente(): string | null {
  try {
    return localStorage.getItem(CHAVE);
  } catch {
    return null;
  }
}

export function marcarLimpeza(uid: string | null): void {
  try {
    if (uid === null) localStorage.removeItem(CHAVE);
    else localStorage.setItem(CHAVE, uid);
  } catch { /* sem localStorage só se perde a retomada; a limpeza de agora acontece igual */ }
}

/** Resultado da promessa, ou false se ela falhar ou demorar demais: uma aba travada não pode prender quem está saindo. */
export function comPrazo(promessa: Promise<unknown>): Promise<boolean> {
  return new Promise((pronto) => {
    const relogio = setTimeout(() => pronto(false), PRAZO_MS);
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

/** Tira do aparelho tudo o que o Firestore guardou. Devolve false se algo legível pode ter ficado. */
export async function limparCopia(): Promise<boolean> {
  const esvaziou = await comPrazo(esvaziar());
  const apagou = await comPrazo(clearIndexedDbPersistence(db));
  return esvaziou || apagou;
}
