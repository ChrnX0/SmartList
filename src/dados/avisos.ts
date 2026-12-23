// Os avisos no celular, do lado de quem recebe: ligar este aparelho e escolher as listas.
// O módulo de mensagens do Firebase só é carregado quando este aparelho está ligado, ou quando a pessoa liga.
import { doc, FieldPath, updateDoc } from 'firebase/firestore';
import { useSyncExternalStore } from 'react';
import type { Lista } from '../dominio/tipos';
import { desligarAparelho, ligarAparelho, observarAparelho } from './aparelho';
import { lerControle } from './controle';
import { empresaAberta, minhasEmpresas, observarEmpresa } from './empresa';
import { auth, db } from './firebase';
import { enviar } from './pendentes';
import { avisosConfigurados } from './variaveis';

/**
 * Como este aparelho está. `desconfigurado`: faltam as chaves do projeto, e o app nem mostra o botão. `sem-suporte`: o navegador
 * não recebe avisos. `negado`: a pessoa bloqueou, e só as configurações do celular desfazem.
 */
export type EstadoAvisos = 'desconfigurado' | 'sem-suporte' | 'vendo' | 'desligado' | 'pedindo' | 'ligado' | 'negado' | 'falhou';

const temSuporte = () => 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window && !!window.indexedDB;

let estado: EstadoAvisos = !avisosConfigurados ? 'desconfigurado' : !temSuporte() ? 'sem-suporte' : 'vendo';
const nesteAparelho = estado === 'vendo';
const observadores = new Set<() => void>();
function mudar(novo: EstadoAvisos) {
  if (!nesteAparelho || novo === estado) return;
  estado = novo;
  observadores.forEach((avisar) => avisar());
}
function observar(avisar: () => void) {
  observadores.add(avisar);
  return () => void observadores.delete(avisar);
}
export const useEstadoAvisos = (): EstadoAvisos => useSyncExternalStore(observar, () => estado);

/** Este aparelho está ligado para quem está usando agora? */
const ligadoAqui = async () => (await lerControle())?.aparelho?.uid === (auth.currentUser?.uid ?? null);

async function conferir() {
  if (!nesteAparelho || estado === 'pedindo') return;
  const ligado = await ligadoAqui();
  if ((estado as EstadoAvisos) === 'pedindo') return; // tocou no botão enquanto isto lia
  if (Notification.permission === 'denied') mudar('negado');
  else if (ligado && Notification.permission === 'granted') mudar('ligado');
  else if (estado !== 'falhou') mudar('desligado');
}

/** Liga este aparelho em todas as empresas da pessoa. Só chamar por um toque: é aqui que o celular pede a permissão. Rejeita se falhar. */
export async function ligarAvisos(): Promise<'ligado' | 'negado' | 'sem-suporte'> {
  if (!nesteAparelho) return 'sem-suporte';
  mudar('pedindo');
  try {
    // Antes de qualquer espera: o navegador só aceita o pedido logo depois do toque.
    if ((await Notification.requestPermission()) !== 'granted') {
      // Fechar a pergunta sem responder não é negar: o celular pode perguntar de novo.
      mudar(Notification.permission === 'denied' ? 'negado' : 'desligado');
      return 'negado';
    }
    await ligarAparelho(auth.currentUser?.uid ?? '', minhasEmpresas());
    if (!(await ligadoAqui())) throw new Error('A conta mudou enquanto ligava');
    mudar('ligado');
    return 'ligado';
  } catch (erro) {
    mudar('falhou');
    throw erro;
  }
}

/** Liga ou desliga os avisos de uma lista. Vale para a pessoa, em todos os aparelhos dela, e funciona sem internet. */
export function definirAviso(lista: Pick<Lista, 'id' | 'nome'>, valor: boolean): void {
  const atual = empresaAberta();
  if (!atual) throw new Error('Nenhuma empresa aberta');
  const caminho = `empresas/${atual.empresa.id}/membros/${atual.eu.uid}`;
  // Só o campo desta lista: outro aparelho pode ter mudado o de outra.
  enviar({ caminho, descricao: `${valor ? 'Ligar' : 'Desligar'} os avisos da lista ${lista.nome}`, esperado: { [`avisos.${lista.id}`]: valor } },
    () => updateDoc(doc(db, caminho), new FieldPath('avisos', lista.id), valor));
}

/**
 * Mantém o cadastro em dia enquanto a pessoa está dentro: o código do aparelho pode mudar, e ela pode entrar em outra empresa.
 * Nunca pede permissão. Sem internet não faz nada; tenta de novo quando ela volta.
 */
export function vigiarAvisos(): () => void {
  if (!nesteAparelho) return () => {};
  let feito = ''; // as empresas em que já renovou desde que o app abriu
  let ativo = true;
  const renovar = async () => {
    await conferir();
    const uid = auth.currentUser?.uid;
    if (!ativo || !uid || !(await ligadoAqui())) return;
    if (Notification.permission !== 'granted') return desligarAparelho(); // bloqueou nas configurações do celular
    const empresas = minhasEmpresas();
    const quais = empresas.join();
    if (empresas.length === 0 || quais === feito || !navigator.onLine) return;
    feito = quais;
    await ligarAparelho(uid, empresas).catch((erro: unknown) => { feito = ''; console.error(erro); });
  };
  const olhar = () => void renovar().catch(console.error);
  const aoVoltar = () => { if (document.visibilityState === 'visible') olhar(); };
  const parar = [observarEmpresa(olhar), observarAparelho(() => void conferir())];
  window.addEventListener('online', olhar);
  document.addEventListener('visibilitychange', aoVoltar);
  olhar();
  return () => {
    ativo = false;
    parar.forEach((p) => p());
    window.removeEventListener('online', olhar);
    document.removeEventListener('visibilitychange', aoVoltar);
    mudar('vendo');
  };
}
