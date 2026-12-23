// @vitest-environment jsdom
// Ligar e desligar o aparelho, com o Google e o navegador imitados. O caminho inteiro está em tests/e2e/avisos.spec.ts.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Aparelho } from './controle';

const falso = vi.hoisted(() => ({
  passos: [] as string[], auth: { currentUser: { uid: 'ana' } as { uid: string } | null }, aparelho: null as unknown, inscrito: true,
  fid: 'f1', registrar: null as null | (() => Promise<string>), negadas: [] as string[], online: true, travado: false,
}));
vi.mock('./firebase', () => ({ auth: falso.auth, db: {} }));
vi.mock('firebase/firestore', () => ({
  doc: (_: unknown, caminho: string) => caminho,
  serverTimestamp: () => 'agora',
  runTransaction: async (_: unknown, fazer: (t: object) => Promise<void>) => {
    if (falso.travado) return new Promise(() => {});
    const uma = (o: string) => (caminho: string) => {
      if (falso.negadas.some((e) => caminho.startsWith(`empresas/${e}/`))) throw new Error('negado');
      falso.passos.push(`${o} ${caminho}`);
    };
    return fazer({ set: uma('gravou'), delete: uma('apagou') });
  },
}));
vi.mock('./controle', async (original) => ({
  ...(await original<typeof import('./controle')>()),
  lerControle: async () => ({ aparelho: falso.aparelho }),
  gravarControle: async (m: { aparelho: unknown }) => { falso.aparelho = m.aparelho; falso.passos.push(m.aparelho ? 'guardou' : 'esqueceu'); return true; },
  esvaziarBanco: async (nome: string) => { falso.passos.push(`esvaziou ${nome}`); return true; },
}));
vi.mock('./mensagens', () => ({
  registrar: async () => (falso.registrar ? falso.registrar() : falso.fid),
  cancelar: async () => { falso.passos.push('cancelou'); },
}));
const inscricao = { unsubscribe: async () => { falso.inscrito = false; falso.passos.push('desinscreveu'); return true; } };
const avisoNaBarra = { close: () => falso.passos.push('fechou aviso') };
Object.defineProperty(navigator, 'onLine', { get: () => falso.online });
Object.defineProperty(navigator, 'serviceWorker', { value: { getRegistration: async () => ({
  pushManager: { getSubscription: async () => (falso.inscrito ? inscricao : null) }, getNotifications: async () => [avisoNaBarra],
}) } });
const { desligarAparelho, ligarAparelho } = await import('./aparelho');

const caminho = (e: string, fid = 'f1') => `empresas/${e}/membros/ana/aparelhos/${fid}`;
const deAna = (mais: Partial<Aparelho> = {}): Aparelho => ({ uid: 'ana', fid: 'f1', empresas: ['e1', 'e2'], ...mais });
const LOCAL = ['desinscreveu', 'esvaziou firebase-messaging-database', 'esvaziou firebase-installations-database', 'esqueceu', 'fechou aviso'];
beforeEach(() => {
  Object.assign(falso, { passos: [], aparelho: null, inscrito: true, fid: 'f1', registrar: null, negadas: [], online: true, travado: false });
  falso.auth.currentUser = { uid: 'ana' };
});

describe('ligar', () => {
  test('grava em todas as empresas, e guarda antes de gravar', async () => {
    falso.inscrito = false;
    await ligarAparelho('ana', ['e1', 'e2']);
    expect(falso.aparelho).toEqual(deAna());
    expect(falso.passos.slice(-3)).toEqual(['guardou', `gravou ${caminho('e1')}`, `gravou ${caminho('e2')}`]);
  });
  test('código novo: o novo entra e o velho sai', async () => {
    falso.aparelho = deAna();
    falso.fid = 'f2';
    await ligarAparelho('ana', ['e1', 'e2']);
    expect(falso.passos).toEqual(['guardou', ...['e1', 'e2'].map((e) => `apagou ${caminho(e)}`), ...['e1', 'e2'].map((e) => `gravou ${caminho(e, 'f2')}`)]);
  });
  test('uma empresa que recusa não impede as outras; se todas recusam, falha', async () => {
    falso.negadas = ['e1'];
    await ligarAparelho('ana', ['e1', 'e2']);
    expect(falso.passos).toContain(`gravou ${caminho('e2')}`);
    falso.negadas = ['e1', 'e2'];
    await expect(ligarAparelho('ana', ['e1', 'e2'])).rejects.toThrow('negado');
  });
  test('o cadastro que ficou de outra pessoa é refeito do zero', async () => {
    falso.aparelho = { uid: 'bia', fid: 'velho', empresas: ['e1'] };
    await ligarAparelho('ana', ['e1']);
    expect(falso.passos.slice(0, 3)).toEqual(LOCAL.slice(0, 3));
    expect(falso.passos.some((p) => p.startsWith('apagou'))).toBe(false); // o documento é da outra: só ela pode apagar
  });
  test('o navegador parou de receber por conta própria: refaz do zero', async () => {
    falso.aparelho = deAna();
    falso.inscrito = false;
    await ligarAparelho('ana', ['e1']);
    expect(falso.passos[0]).toBe('esvaziou firebase-messaging-database');
  });
});

describe('desligar', () => {
  test('com internet: apaga em todas as empresas, cancela, e limpa o aparelho', async () => {
    falso.aparelho = deAna();
    await desligarAparelho();
    expect(falso.passos.slice(0, 3).sort()).toEqual([`apagou ${caminho('e1')}`, `apagou ${caminho('e2')}`, 'cancelou'].sort());
    expect(falso.passos.slice(3)).toEqual(LOCAL);
  });
  test('sem internet: só a parte do aparelho, na hora', async () => {
    falso.aparelho = deAna();
    falso.online = false;
    await desligarAparelho();
    expect(falso.passos).toEqual(LOCAL);
  });
  test('outra pessoa já entrou: não usa a conta dela para apagar o cadastro alheio', async () => {
    falso.aparelho = deAna();
    falso.auth.currentUser = { uid: 'bia' };
    await desligarAparelho();
    expect(falso.passos).toEqual(LOCAL);
  });
  test('internet que não responde: desiste em 3 segundos e limpa mesmo assim', async () => {
    vi.useFakeTimers();
    falso.aparelho = deAna();
    falso.travado = true;
    const fim = desligarAparelho();
    await vi.advanceTimersByTimeAsync(3100);
    await fim;
    vi.useRealTimers();
    expect(falso.passos).toEqual(['cancelou', ...LOCAL]);
  });
  test('aparelho que nunca foi ligado: nada a fazer', async () => {
    await desligarAparelho();
    expect(falso.passos).toEqual([]);
  });
  test('sair no meio da ligação: ela não grava nada em nome de quem saiu', async () => {
    let responder = (_: string) => {};
    falso.registrar = () => new Promise((sim) => { responder = sim; });
    const ligando = ligarAparelho('ana', ['e1']);
    await vi.waitFor(() => expect(falso.passos).toHaveLength(3)); // esperando o Google
    const desligando = desligarAparelho();
    responder('f1');
    await Promise.all([ligando, desligando]);
    expect(falso.aparelho).toBeNull();
    expect(falso.passos.some((p) => /gravou|guardou/.test(p))).toBe(false);
  });
});
