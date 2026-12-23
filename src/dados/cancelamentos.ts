// O que aconteceu com cada convite cancelado. Apagar o convite dá certo no servidor mesmo que a pessoa já tenha entrado,
// então o fim da gravação não prova nada: a prova é a lista de pessoas, lida do servidor depois de o convite ser apagado.
// Cada cancelamento fica guardado no aparelho até a pessoa ver o resultado, mesmo que o app feche antes ou esteja em
// várias abas. Todas as abas conferem; como perguntam a mesma coisa, chegam à mesma resposta.
import { collection, deleteDoc, doc, getDocFromServer, getDocsFromServer } from 'firebase/firestore';
import { useSyncExternalStore } from 'react';
import { auth, db } from './firebase';
import { agora, enviar, esperarConexao, falhaPassageira, observarPendentes, operacoesDaPessoa, type Json } from './pendentes';

export interface Cancelamento {
  uid: string; // quem cancelou
  empresaId: string;
  nomeEmpresa: string;
  email: string;
  em: number;
  /**
   * Ausente enquanto não se sabe. `entrou`: a pessoa já é da empresa. `cancelado`: não é, e não há convite.
   * `convidado`: não é, mas há convite; outro organizador o refez, ou o cancelamento não valeu. `incerto`: sem acesso para saber.
   * `sem-efeito`: ninguém cancelou; o app tirou o convite de quem já tinha entrado, porque ele não mudava nada.
   */
  resultado?: 'entrou' | 'cancelado' | 'convidado' | 'incerto' | 'sem-efeito';
  nome?: string; // só em `sem-efeito`: de quem já entrou
}

// Uma chave por convite: duas abas gravam ao mesmo tempo sem uma apagar o que é da outra.
const PREFIXO = 'smartlist:cancelamento:';
const caminhoDe = (c: Pick<Cancelamento, 'empresaId' | 'email'>) => `empresas/${c.empresaId}/convites/${c.email}`;
const chaveDe = (c: Pick<Cancelamento, 'uid' | 'empresaId' | 'email'>) => `${PREFIXO}${c.uid}:${caminhoDe(c)}`;

const reserva = new Map<string, Cancelamento>(); // só para quando o localStorage não deixa gravar
const observadores = new Set<() => void>();
const avisarMudanca = () => observadores.forEach((avisar) => avisar());

function ler(chave: string): Cancelamento | null {
  try {
    const guardado = JSON.parse(localStorage.getItem(chave) ?? 'null') as Cancelamento | null;
    if (guardado) return guardado;
  } catch { /* vale a reserva */ }
  return reserva.get(chave) ?? null;
}

function guardar(c: Cancelamento) {
  const chave = chaveDe(c);
  try {
    localStorage.setItem(chave, JSON.stringify(c));
    reserva.delete(chave);
  } catch {
    reserva.set(chave, c);
  }
  avisarMudanca();
}

function apagar(chave: string) {
  reserva.delete(chave);
  try { localStorage.removeItem(chave); } catch { /* ninguém consegue ler também */ }
}

function daPessoa(uid = auth.currentUser?.uid ?? ''): Cancelamento[] {
  let chaves = [...reserva.keys()];
  try { chaves = [...new Set([...chaves, ...Object.keys(localStorage)])]; } catch { /* só a reserva */ }
  return chaves.filter((chave) => chave.startsWith(`${PREFIXO}${uid}:`)).map(ler).filter((c) => c !== null).sort((a, b) => a.em - b.em);
}

/** A pessoa viu o resultado, ou ele deixou de importar: ela convidou de novo ou removeu quem entrou. */
export function esquecerCancelamento(c: Pick<Cancelamento, 'uid' | 'empresaId' | 'email'>): void {
  apagar(chaveDe(c));
  avisarMudanca();
}

/** Usado quando a pessoa sai deste aparelho, junto com `esquecerPessoa`. */
export function esquecerCancelamentos(uid: string): void {
  for (const c of daPessoa(uid)) apagar(chaveDe(c));
  avisarMudanca();
}

/** `antes` é o convite como estava; ver `NovaOperacao`. */
export function registrarCancelamento(novo: Omit<Cancelamento, 'uid' | 'em' | 'resultado'>, antes?: Record<string, Json>): void {
  const c = { ...novo, uid: auth.currentUser?.uid ?? '', em: agora() };
  const caminho = caminhoDe(c);
  // A gravação é registrada primeiro: outra aba que visse só o cancelamento acharia que ela já terminou.
  enviar({ caminho, descricao: `Cancelar o convite de ${c.email}`, esperado: null, antes }, () => deleteDoc(doc(db, caminho)));
  guardar(c);
}

/** Usa o mesmo lugar dos cancelamentos: fica guardado até a pessoa ver, vale para todas as abas, e "Sair" pergunta antes. */
export function registrarSemEfeito(c: Omit<Cancelamento, 'em' | 'resultado'>): void {
  const atual = ler(chaveDe(c));
  if (atual && !atual.resultado) return; // ela está cancelando este convite: quem avisa é o cancelamento
  guardar({ ...c, em: agora(), resultado: 'sem-efeito' });
}

// ---------- Descobrir o que aconteceu ----------

async function perguntar(c: Cancelamento): Promise<NonNullable<Cancelamento['resultado']>> {
  // O convite primeiro. Se ele não existe, ninguém entra mais, e a lista lida em seguida já traz quem entrou com ele.
  // Na ordem contrária, a pessoa poderia entrar entre as duas perguntas e o app diria "cancelado".
  const haConvite = await getDocFromServer(doc(db, caminhoDe(c))).then((d) => d.exists(), (erro: unknown) => {
    if (falhaPassageira(erro)) throw erro;
    return null; // só o organizador vê o convite, mas quem deixou de ser ainda vê a lista
  });
  const membros = await getDocsFromServer(collection(db, `empresas/${c.empresaId}/membros`));
  if (membros.docs.some((m) => String(m.get('email')).toLowerCase() === c.email)) return 'entrou';
  if (haConvite === null) return 'incerto';
  return haConvite ? 'convidado' : 'cancelado';
}

async function conferir(c: Cancelamento) {
  let resultado: Cancelamento['resultado'];
  while (!resultado) {
    try {
      resultado = await perguntar(c);
    } catch (erro) {
      if (falhaPassageira(erro)) await esperarConexao();
      else resultado = 'incerto';
    }
    if (auth.currentUser?.uid !== c.uid) return; // fica guardado para quando ela voltar
  }
  // Enquanto isso, a pessoa pode ter dispensado o aviso em outra aba ou cancelado de novo.
  const atual = ler(chaveDe(c));
  if (atual?.em === c.em && atual.resultado === c.resultado) guardar({ ...c, resultado });
}

/** O resultado pode ter ficado velho. O antigo continua valendo até o servidor responder. */
export function conferirDeNovo(c: Cancelamento): void {
  void conferir(c).catch(console.error);
}

const emCurso = new Set<string>();

function conferirTodos() {
  const operacoes = operacoesDaPessoa();
  for (const c of daPessoa()) {
    const marca = `${chaveDe(c)} ${c.em}`;
    if (c.resultado || emCurso.has(marca)) continue;
    const envios = operacoes.filter((op) => op.caminho === caminhoDe(c) && op.esperado === null);
    if (envios.some((op) => !op.recusada)) continue; // ainda não chegou ao servidor; quem sabe é pendentes.ts
    if (envios.some((op) => op.recusada && !op.incerta && op.em >= c.em)) {
      esquecerCancelamento(c); // o servidor recusou, e o aviso de recusa já diz isso
      continue;
    }
    emCurso.add(marca);
    void conferir(c).catch(console.error).finally(() => emCurso.delete(marca));
  }
}

/** Confere agora e a cada gravação que termina, nesta ou em outra aba. Devolve como parar. */
export function vigiarCancelamentos(): () => void {
  const parar = observarPendentes(conferirTodos);
  observadores.add(conferirTodos);
  conferirTodos();
  return () => { parar(); observadores.delete(conferirTodos); };
}

// ---------- Mostrar ----------

/** Há cancelamento sem resultado, ou com um que a pessoa precisa saber. "Cancelado" é o que ela pediu: não precisa. */
export const haCancelamentosPorVer = (): boolean => daPessoa().some((c) => c.resultado !== 'cancelado');

let ultimos: Cancelamento[] = [];
function lerDaTela(): Cancelamento[] {
  const novos = daPessoa();
  // O React compara por identidade: sem mudança de verdade, precisa receber a mesma lista.
  if (JSON.stringify(novos) !== JSON.stringify(ultimos)) ultimos = novos;
  return ultimos;
}

function observar(avisar: () => void) {
  observadores.add(avisar);
  window.addEventListener('storage', avisar);
  return () => { observadores.delete(avisar); window.removeEventListener('storage', avisar); };
}

/** Os cancelamentos desta pessoa que ela ainda não dispensou, de todas as empresas e abas. */
export const useCancelamentos = (): Cancelamento[] => useSyncExternalStore(observar, lerDaTela);
