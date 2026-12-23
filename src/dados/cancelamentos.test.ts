// @vitest-environment jsdom
// O que o app conclui de cada resposta do servidor. O Firebase é de mentira; com o banco, ver tests/e2e/empresa.spec.ts.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const falso = vi.hoisted(() => ({
  auth: { currentUser: { uid: 'ana' } as { uid: string } | null },
  apagar: vi.fn<() => Promise<void>>(),
  membros: vi.fn<() => Promise<unknown>>(),
  convite: vi.fn<() => Promise<unknown>>(),
}));
vi.mock('./firebase', () => ({ auth: falso.auth, db: {} }));
vi.mock('firebase/firestore', () => ({
  collection: (_: unknown, caminho: string) => caminho,
  doc: (_: unknown, caminho: string) => caminho,
  deleteDoc: falso.apagar,
  getDocsFromServer: falso.membros,
  getDocFromServer: falso.convite,
  waitForPendingWrites: () => Promise.resolve(),
}));

type Modulo = typeof import('./cancelamentos');
/** Cada importação nova é como outra aba, ou o app aberto de novo. */
async function abrirAba(): Promise<Modulo> {
  vi.resetModules();
  return import('./cancelamentos');
}
const pessoas = (...emails: string[]) => ({ docs: emails.map((email) => ({ get: () => email })) });
const convite = { empresaId: 'e1', nomeEmpresa: 'Sorvetes Teste', email: 'bia@teste.com' };
const erro = (code: string) => Object.assign(new Error(code), { code });

let m: Modulo;
let parar: () => void;
let tela: { current: ReturnType<Modulo['useCancelamentos']> };
beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  localStorage.clear();
  falso.auth.currentUser = { uid: 'ana' };
  falso.apagar.mockReset().mockResolvedValue();
  falso.membros.mockReset().mockResolvedValue(pessoas('ana@teste.com'));
  falso.convite.mockReset().mockResolvedValue({ exists: () => false });
  m = await abrirAba();
  parar = m.vigiarCancelamentos();
  tela = renderHook(() => m.useCancelamentos()).result;
});
afterEach(() => { parar(); cleanup(); vi.restoreAllMocks(); });

const cancelar = () => act(async () => m.registrarCancelamento(convite));
const resultados = () => tela.current.map((c) => c.resultado);

test('só pergunta e só conclui depois que o servidor apagou o convite', async () => {
  let chegar!: () => void;
  falso.apagar.mockReturnValue(new Promise((sim) => { chegar = sim; }));
  await cancelar();
  expect(resultados()).toEqual([undefined]);
  expect(falso.membros).not.toHaveBeenCalled();
  await act(async () => chegar());
  await vi.waitFor(() => expect(resultados()).toEqual(['cancelado']));
});

test('quem já está na lista do servidor entrou, mesmo com o e-mail em maiúsculas', async () => {
  falso.membros.mockResolvedValue(pessoas('ana@teste.com', 'Bia@Teste.com'));
  await cancelar();
  await vi.waitFor(() => expect(resultados()).toEqual(['entrou']));
});

test('convite refeito por outro organizador depois do cancelamento: diz que há convite', async () => {
  falso.convite.mockResolvedValue({ exists: () => true });
  await cancelar();
  await vi.waitFor(() => expect(resultados()).toEqual(['convidado']));
});

test('a internet cai na hora de conferir: não conclui nada, e pergunta de novo quando ela volta', async () => {
  falso.membros.mockRejectedValueOnce(erro('unavailable')).mockResolvedValue(pessoas('bia@teste.com'));
  await cancelar();
  await vi.waitFor(() => expect(falso.membros).toHaveBeenCalledOnce());
  expect(resultados()).toEqual([undefined]);
  await act(async () => { window.dispatchEvent(new Event('online')); });
  await vi.waitFor(() => expect(resultados()).toEqual(['entrou']));
});

test('sem acesso para conferir, diz que não sabe', async () => {
  falso.convite.mockRejectedValue(erro('permission-denied'));
  await cancelar();
  await vi.waitFor(() => expect(resultados()).toEqual(['incerto']));
});

test('cancelamento recusado sai daqui: quem avisa é a recusa', async () => {
  falso.apagar.mockRejectedValue(erro('permission-denied'));
  await cancelar();
  await vi.waitFor(() => expect(tela.current).toEqual([]));
  expect(falso.membros).not.toHaveBeenCalled();
});

test('dispensado ou refeito enquanto conferia, o resultado antigo não volta', async () => {
  let responder!: (v: unknown) => void;
  falso.membros.mockReturnValue(new Promise((sim) => { responder = sim; }));
  await cancelar();
  await vi.waitFor(() => expect(falso.membros).toHaveBeenCalled());
  act(() => m.esquecerCancelamento({ ...convite, uid: 'ana' }));
  await act(async () => responder(pessoas('bia@teste.com')));
  expect(tela.current).toEqual([]);
});

test('Bia aceita entre uma pergunta e outra: o resultado é que ela entrou, nunca "cancelado"', async () => {
  // Olga refez o convite; Bia o aceita, e o servidor o apaga, logo depois da primeira resposta.
  const servidor = { convite: true, membros: ['ana@teste.com'] };
  const responder = <T,>(resposta: T) => {
    Object.assign(servidor, { convite: false, membros: ['ana@teste.com', 'bia@teste.com'] });
    return Promise.resolve(resposta);
  };
  falso.membros.mockImplementation(() => responder(pessoas(...servidor.membros)));
  falso.convite.mockImplementation(() => { const existe = servidor.convite; return responder({ exists: () => existe }); });
  await cancelar();
  await vi.waitFor(() => expect(resultados()).toEqual(['entrou']));
});

test('sem poder ver o convite, mas com a pessoa na lista: ela entrou', async () => {
  falso.convite.mockRejectedValue(erro('permission-denied'));
  falso.membros.mockResolvedValue(pessoas('bia@teste.com'));
  await cancelar();
  await vi.waitFor(() => expect(resultados()).toEqual(['entrou']));
});

test('cancelou de novo enquanto conferia: a resposta da primeira vez não vale para a segunda', async () => {
  const respostas: ((v: unknown) => void)[] = [];
  falso.membros.mockImplementation(() => new Promise((sim) => { respostas.push(sim); }));
  vi.spyOn(Date, 'now').mockReturnValue(1_000); // tudo no mesmo instante: o relógio sozinho não separa as duas
  await cancelar();
  await vi.waitFor(() => expect(respostas).toHaveLength(1));
  await cancelar();
  await vi.waitFor(() => expect(respostas).toHaveLength(2));
  await act(async () => respostas[0]!(pessoas('ana@teste.com')));
  expect(resultados()).toEqual([undefined]);
  await act(async () => respostas[1]!(pessoas('bia@teste.com')));
  await vi.waitFor(() => expect(resultados()).toEqual(['entrou']));
});

test('"convidado" conferido de novo: o texto fica até a resposta nova chegar, e então muda', async () => {
  falso.convite.mockResolvedValue({ exists: () => true });
  await cancelar();
  await vi.waitFor(() => expect(resultados()).toEqual(['convidado']));
  falso.convite.mockResolvedValue({ exists: () => false });
  act(() => m.conferirDeNovo(tela.current[0]!));
  expect(resultados()).toEqual(['convidado']);
  await vi.waitFor(() => expect(resultados()).toEqual(['cancelado']));
});

test('falta a pessoa saber: sem resultado ou com um que não é o que ela pediu', async () => {
  expect(m.haCancelamentosPorVer()).toBe(false);
  falso.membros.mockResolvedValue(pessoas('bia@teste.com'));
  await cancelar();
  expect(m.haCancelamentosPorVer()).toBe(true);
  await vi.waitFor(() => expect(resultados()).toEqual(['entrou']));
  expect(m.haCancelamentosPorVer()).toBe(true);
  act(() => m.esquecerCancelamento({ ...convite, uid: 'ana' }));
  expect(m.haCancelamentosPorVer()).toBe(false);
  falso.membros.mockResolvedValue(pessoas());
  await cancelar();
  await vi.waitFor(() => expect(resultados()).toEqual(['cancelado']));
  expect(m.haCancelamentosPorVer()).toBe(false);
});

test('convite sem efeito não toma o lugar de um cancelamento que ainda espera resposta', async () => {
  falso.apagar.mockReturnValue(new Promise(() => {}));
  await cancelar();
  act(() => m.registrarSemEfeito({ ...convite, uid: 'ana', nome: 'Bia' }));
  expect(resultados()).toEqual([undefined]);
  act(() => m.esquecerCancelamento({ ...convite, uid: 'ana' }));
  act(() => m.registrarSemEfeito({ ...convite, uid: 'ana', nome: 'Bia' }));
  expect(resultados()).toEqual(['sem-efeito']);
  expect(m.haCancelamentosPorVer()).toBe(true);
});

test('o resultado espera por quem cancelou, e outra conta não o vê', async () => {
  await cancelar();
  await vi.waitFor(() => expect(resultados()).toEqual(['cancelado']));
  falso.auth.currentUser = { uid: 'caio' };
  const outra = await abrirAba();
  expect(renderHook(() => outra.useCancelamentos()).result.current).toEqual([]);
  falso.auth.currentUser = { uid: 'ana' };
  expect(renderHook(() => outra.useCancelamentos()).result.current).toHaveLength(1);
  outra.esquecerCancelamentos('ana');
  expect(Object.keys(localStorage).filter((c) => c.includes('cancelamento'))).toEqual([]);
});
