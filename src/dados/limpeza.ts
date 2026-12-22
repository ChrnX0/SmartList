// Apaga do aparelho a cópia das listas quando a pessoa sai, para a próxima não encontrar nada.
import { clearIndexedDbPersistence } from 'firebase/firestore';
import { app, db } from './firebase';

// O localStorage pode falhar; sem ele só se perde a memória entre aberturas, e a limpeza de agora acontece igual.
function lerChave(chave: string): string | null {
  try {
    return localStorage.getItem(chave);
  } catch {
    return null;
  }
}
function gravarChave(chave: string, valor: string | null): void {
  try {
    if (valor === null) localStorage.removeItem(chave);
    else localStorage.setItem(chave, valor);
  } catch { /* ver acima */ }
}

/** O uid de quem saiu e ainda não teve os dados apagados. Se o app fechar no meio da limpeza, a próxima abertura continua. */
export const limpezaPendente = () => lerChave('smartlist:limpar');
export const marcarLimpeza = (uid: string | null) => gravarChave('smartlist:limpar', uid);

/** De quem é a cópia das listas guardada no aparelho. Serve para quando a sessão acaba sem o botão Sair. */
export const donoDaCopia = () => lerChave('smartlist:dono');
export const registrarDono = (uid: string | null) => gravarChave('smartlist:dono', uid);

// Mudar esta chave avisa as outras abas: elas também mostram os dados antigos e precisam recarregar.
export const CHAVE_RECOMECAR = 'smartlist:recomecar';
export const avisarOutrasAbas = () => gravarChave(CHAVE_RECOMECAR, String(Date.now()));

/** Uma limpeza por vez entre as abas: uma atrasada não pode apagar o que a próxima pessoa já gravou. */
export function umaPorVez<T>(fazer: () => Promise<T>): Promise<T> {
  const travas = navigator.locks as LockManager | undefined; // navegador antigo não tem
  return travas ? (travas.request('smartlist:limpeza', fazer) as Promise<T>) : fazer();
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
