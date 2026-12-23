// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const falso = vi.hoisted(() => ({
  auth: { currentUser: { uid: 'ana' } as { uid: string } | null }, aparelho: null as null | { uid: string }, empresas: ['e1'] as string[],
  resposta: 'granted', pedidos: 0, ligar: vi.fn(), desligar: vi.fn(), enviar: vi.fn(), avisar: () => {}, online: true,
}));
vi.stubEnv('VITE_FIREBASE_API_KEY', 'x'); vi.stubEnv('VITE_FIREBASE_AUTH_DOMAIN', 'x'); vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'x');
vi.stubEnv('VITE_FIREBASE_APP_ID', 'x'); vi.stubEnv('VITE_VAPID_KEY', 'x'); vi.stubEnv('VITE_FIREBASE_MESSAGING_SENDER_ID', '0');
const permissao = { permission: 'default', requestPermission: async () => { falso.pedidos++; permissao.permission = falso.resposta; return falso.resposta; } };
vi.stubGlobal('Notification', permissao);
vi.stubGlobal('PushManager', class {});
vi.stubGlobal('indexedDB', {});
Object.defineProperty(navigator, 'serviceWorker', { value: {} });
Object.defineProperty(navigator, 'onLine', { get: () => falso.online });
vi.mock('./firebase', () => ({ auth: falso.auth, db: {} }));
vi.mock('firebase/firestore', () => ({ doc: (_: unknown, c: string) => c, updateDoc: (...a: unknown[]) => a, FieldPath: class { partes: string[]; constructor(...p: string[]) { this.partes = p; } } }));
vi.mock('./aparelho', () => ({ ligarAparelho: falso.ligar, desligarAparelho: falso.desligar, observarAparelho: () => () => {} }));
vi.mock('./controle', () => ({ lerControle: async () => ({ aparelho: falso.aparelho }) }));
vi.mock('./pendentes', () => ({ enviar: falso.enviar }));
vi.mock('./empresa', () => ({
  empresaAberta: () => ({ empresa: { id: 'e1' }, eu: { uid: 'ana' } }), minhasEmpresas: () => falso.empresas,
  observarEmpresa: (f: () => void) => { falso.avisar = f; return () => {}; },
}));
const { definirAviso, ligarAvisos, useEstadoAvisos, vigiarAvisos } = await import('./avisos');
const { cleanup, renderHook, waitFor } = await import('@testing-library/react');

let parar = () => {};
const abrir = async (esperado: string) => {
  const { result } = renderHook(() => useEstadoAvisos());
  parar = vigiarAvisos();
  await waitFor(() => expect(result.current).toBe(esperado));
  return result;
};
beforeEach(() => {
  Object.assign(falso, { aparelho: null, empresas: ['e1'], resposta: 'granted', pedidos: 0, online: true });
  permissao.permission = 'default';
  falso.ligar.mockReset().mockImplementation(async (uid: string) => { falso.aparelho = { uid }; });
  falso.desligar.mockReset(); falso.enviar.mockReset();
});
afterEach(() => { parar(); cleanup(); });
const sossego = () => new Promise((r) => setTimeout(r, 20));

test('abrir o app não pede permissão nem liga nada', async () => {
  await abrir('desligado');
  await sossego();
  expect(falso.pedidos).toBe(0);
  expect(falso.ligar).not.toHaveBeenCalled();
});

test('o toque pede, liga em todas as empresas e muda o estado', async () => {
  falso.empresas = ['e1', 'e2'];
  const estado = await abrir('desligado');
  let continuar = () => {};
  falso.ligar.mockImplementationOnce((uid: string) => new Promise<void>((sim) => { continuar = () => { falso.aparelho = { uid }; sim(); }; }));
  const fim = ligarAvisos();
  await waitFor(() => expect(estado.current).toBe('pedindo'));
  continuar();
  expect(await fim).toBe('ligado');
  expect(falso.pedidos).toBe(1);
  expect(falso.ligar).toHaveBeenCalledWith('ana', ['e1', 'e2']);
  await waitFor(() => expect(estado.current).toBe('ligado'));
});

test('negar não liga; fechar a pergunta sem responder deixa perguntar de novo', async () => {
  const estado = await abrir('desligado');
  falso.resposta = 'default';
  expect(await ligarAvisos()).toBe('negado');
  await waitFor(() => expect(estado.current).toBe('desligado'));
  falso.resposta = 'denied';
  expect(await ligarAvisos()).toBe('negado');
  await waitFor(() => expect(estado.current).toBe('negado'));
  expect(falso.ligar).not.toHaveBeenCalled();
});

test('falha ao ligar aparece, e tentar de novo funciona', async () => {
  const estado = await abrir('desligado');
  falso.ligar.mockRejectedValueOnce(new Error('caiu'));
  await expect(ligarAvisos()).rejects.toThrow('caiu');
  await waitFor(() => expect(estado.current).toBe('falhou'));
  expect(await ligarAvisos()).toBe('ligado');
});

test('já ligado: ao abrir renova, e de novo quando a pessoa entra em outra empresa; sem internet, espera', async () => {
  falso.aparelho = { uid: 'ana' };
  permissao.permission = 'granted';
  falso.online = false;
  await abrir('ligado');
  await sossego();
  expect(falso.ligar).not.toHaveBeenCalled();
  falso.online = true;
  window.dispatchEvent(new Event('online'));
  await waitFor(() => expect(falso.ligar).toHaveBeenLastCalledWith('ana', ['e1']));
  falso.avisar();
  await sossego();
  expect(falso.ligar).toHaveBeenCalledTimes(1);
  falso.empresas = ['e1', 'e2'];
  falso.avisar();
  await waitFor(() => expect(falso.ligar).toHaveBeenLastCalledWith('ana', ['e1', 'e2']));
  expect(falso.pedidos).toBe(0);
});

test('ligado para outra pessoa: para esta, está desligado, e nada é renovado', async () => {
  falso.aparelho = { uid: 'bia' };
  permissao.permission = 'granted';
  await abrir('desligado');
  await sossego();
  expect(falso.ligar).not.toHaveBeenCalled();
});

test('a pessoa bloqueou nas configurações do celular: desliga o aparelho', async () => {
  falso.aparelho = { uid: 'ana' };
  permissao.permission = 'denied';
  await abrir('negado');
  await waitFor(() => expect(falso.desligar).toHaveBeenCalled());
  expect(falso.ligar).not.toHaveBeenCalled();
});

test('desligar uma lista grava só o campo dela, no cadastro da própria pessoa', () => {
  definirAviso({ id: 'l1', nome: 'Pedido' }, false);
  const [operacao, gravar] = falso.enviar.mock.calls[0]!;
  expect(operacao).toEqual({ caminho: 'empresas/e1/membros/ana', descricao: 'Desligar os avisos da lista Pedido', esperado: { 'avisos.l1': false } });
  expect(gravar()).toEqual(['empresas/e1/membros/ana', { partes: ['avisos', 'l1'] }, false]);
});
