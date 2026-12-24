// Apaga do aparelho a cópia das listas quando a pessoa sai, para a próxima não encontrar nada.
import { clearIndexedDbPersistence } from 'firebase/firestore';
import { comPrazo, esvaziarBanco } from './controle';
import { app, db } from './firebase';

export { comPrazo, gravarControle, lerControle } from './controle';

/** Estas informações já ficaram no localStorage; o que sobrou lá pode estar velho e não vale mais. */
export function apagarChavesAntigas(): void {
  try {
    for (const chave of ['smartlist:dono', 'smartlist:limpar']) localStorage.removeItem(chave);
  } catch { /* ninguém mais as lê */ }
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

const SAINDO = 'smartlist:saindo';
/**
 * Segura uma trava do toque em Sair até o fim, para as outras abas saberem que a marca `saindo` é de agora. Se a aba
 * fechar, o navegador solta. Não espera mais de 2 segundos por ela: a trava só protege a marca, e a saída é mais importante.
 */
export async function saindoNestaAba<T>(fazer: () => Promise<T>): Promise<T> {
  const travas = navigator.locks as LockManager | undefined;
  if (!travas) return fazer();
  let comecou = false;
  const espera = new AbortController();
  const relogio = setTimeout(() => espera.abort(), 2000);
  try {
    return await (travas.request(SAINDO, { mode: 'shared', signal: espera.signal }, () => {
      clearTimeout(relogio);
      comecou = true;
      return fazer();
    }) as Promise<T>);
  } catch (erro) {
    if (comecou) throw erro;
    return fazer();
  } finally {
    clearTimeout(relogio);
  }
}

/** Faz só se nenhuma aba estiver saindo. Sem travas no navegador, não dá para saber, e não faz. */
export async function seNinguemSai(fazer: () => Promise<unknown>): Promise<void> {
  const travas = navigator.locks as LockManager | undefined;
  await travas?.request(SAINDO, { ifAvailable: true }, async (trava) => { if (trava) await fazer(); });
}

// ---------- Apagar ----------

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
  // O nome que o Firestore dá ao banco dele (indexedDbStoragePrefix, no código do SDK). As tabelas poupadas só têm
  // contadores e controle de abas, e ele não abre sem elas.
  const esvaziou = await comPrazo(esvaziarBanco(`firestore/${app.name}/${app.options.projectId}/main`, /Global$|^owner$|^clientMetadata$/));
  const apagou = await comPrazo(clearIndexedDbPersistence(db));
  if (!esvaziou && !apagou) return false;
  apagarChavesDaCopia();
  return true;
}
