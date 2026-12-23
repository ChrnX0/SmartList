// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

// O Firebase aqui é de mentira: estes testes cuidam só da contagem e dos avisos. Com o banco, ver tests/regras/gravar.test.ts.
const falso = vi.hoisted(() => ({
  auth: { currentUser: { uid: 'ana' } as { uid: string } | null },
  esperar: vi.fn<() => Promise<void>>(),
  lerDoServidor: vi.fn<(caminho: string) => Promise<unknown>>(),
}));
vi.mock('./firebase', () => ({ auth: falso.auth, db: {} }));
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, caminho: string) => caminho,
  getDocFromServer: falso.lerDoServidor,
  waitForPendingWrites: falso.esperar,
}));

type Modulo = typeof import('./pendentes');

/** Cada importação nova é como outra aba, ou o app aberto de novo: só o localStorage é o mesmo. */
async function abrirAba(): Promise<Modulo> {
  vi.resetModules();
  return import('./pendentes');
}

const documento = (dados: Record<string, unknown> | null) =>
  ({ exists: () => dados !== null, get: (campo: string) => dados?.[campo] });

/** Uma gravação que fica aberta até o teste decidir o fim, como acontece sem internet. */
function gravacao() {
  let chegar!: () => void;
  let recusar!: (erro: unknown) => void;
  const promessa = new Promise<void>((sim, nao) => { chegar = sim; recusar = nao; });
  return { gravar: () => promessa, chegar, recusar };
}
const negada = { code: 'permission-denied' };
const baixa = { caminho: 'listas/l1/historico/h1', descricao: 'Baixa de 2 em Morango', historicoNovo: true } as const;
const renomear = { caminho: 'listas/l1', descricao: 'Nome da lista: Loja A', esperado: { nome: 'Loja A' } };
const nunca = () => new Promise<void>(() => {});

let p: Modulo;
beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  localStorage.clear();
  falso.auth.currentUser = { uid: 'ana' };
  falso.esperar.mockReset().mockResolvedValue();
  falso.lerDoServidor.mockReset().mockResolvedValue(documento(null));
  p = await abrirAba();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

test('gravação aberta conta 1; quando chega ao servidor, 0', async () => {
  const { result } = renderHook(() => p.usePendentes());
  expect(result.current).toBe(0);
  const g = gravacao();
  act(() => p.enviar(baixa, g.gravar));
  expect(result.current).toBe(1);
  await act(async () => g.chegar());
  expect(result.current).toBe(0);
  expect(localStorage.length).toBe(0);
});

test('gravação recusada deixa de contar e avisa', async () => {
  const avisar = vi.fn();
  p.aoRecusar(avisar);
  const g = gravacao();
  p.enviar(baixa, g.gravar);
  g.recusar(negada);
  await vi.waitFor(() => expect(avisar).toHaveBeenCalledOnce());
  expect(avisar.mock.calls[0]![0]).toMatchObject([{ descricao: 'Baixa de 2 em Morango' }]);
  expect(p.contarPendentes()).toBe(0);
});

test('erro na hora de gravar também avisa, em vez de quebrar a tela', async () => {
  const avisar = vi.fn();
  p.aoRecusar(avisar);
  p.enviar(renomear, () => { throw new Error('dado inválido'); });
  await vi.waitFor(() => expect(avisar).toHaveBeenCalledOnce());
});

test('histórico que já está no servidor: a resposta se perdeu, então não há aviso', async () => {
  falso.lerDoServidor.mockResolvedValue(documento({ uid: 'ana' }));
  const avisar = vi.fn();
  p.aoRecusar(avisar);
  p.enviar(baixa, () => Promise.reject(negada));
  await vi.waitFor(() => expect(p.contarPendentes()).toBe(0));
  expect(falso.lerDoServidor).toHaveBeenCalledWith(baixa.caminho);
  expect(avisar).not.toHaveBeenCalled();
  expect(localStorage.length).toBe(0);
});

test('histórico no mesmo endereço, mas de outra pessoa, não é a minha gravação: avisa', async () => {
  falso.lerDoServidor.mockResolvedValue(documento({ uid: 'bia' }));
  const avisar = vi.fn();
  p.aoRecusar(avisar);
  p.enviar({ ...baixa, caminho: 'listas/l1/historico/estorno_h1' }, () => Promise.reject(negada));
  await vi.waitFor(() => expect(avisar).toHaveBeenCalledOnce());
});

test('se não dá para conferir a recusa, avisa', async () => {
  falso.lerDoServidor.mockRejectedValue({ code: 'unavailable' });
  const avisar = vi.fn();
  p.aoRecusar(avisar);
  p.enviar(baixa, () => Promise.reject(negada));
  await vi.waitFor(() => expect(avisar).toHaveBeenCalledOnce());
  expect(avisar.mock.calls[0]![0]).toMatchObject([{ incerta: true }]); // a resposta pode ter só se perdido
});

test('renomear lista, recusado, avisa mesmo que o documento exista', async () => {
  falso.lerDoServidor.mockResolvedValue(documento({ uid: 'ana', nome: 'Loja A' }));
  const avisar = vi.fn();
  p.aoRecusar(avisar);
  p.enviar(renomear, () => Promise.reject(negada));
  await vi.waitFor(() => expect(avisar).toHaveBeenCalledOnce());
  expect(falso.lerDoServidor).not.toHaveBeenCalled();
});

test('duas abas somam, e uma percebe a mudança da outra', async () => {
  const outra = await abrirAba();
  const { result } = renderHook(() => p.usePendentes());
  const g = gravacao();
  p.enviar(baixa, nunca);
  outra.enviar(renomear, g.gravar);
  act(() => void window.dispatchEvent(new StorageEvent('storage'))); // o navegador avisa as outras abas assim
  expect(result.current).toBe(2);
  expect(outra.contarPendentes()).toBe(2);
  g.chegar();
  await vi.waitFor(() => expect(outra.contarPendentes()).toBe(1));
  expect(p.contarPendentes()).toBe(1);
});

test('no celular dividido, cada pessoa só vê o que é dela', async () => {
  p.enviar(baixa, nunca);
  falso.auth.currentUser = { uid: 'bia' };
  const daBia = await abrirAba();
  const avisar = vi.fn();
  daBia.aoRecusar(avisar);
  expect(daBia.contarPendentes()).toBe(0);
  expect(await daBia.conferirAntigas()).toEqual([]);
  expect(avisar).not.toHaveBeenCalled();

  // A alteração da Ana espera por ela, e a recusa aparece quando ela volta.
  falso.auth.currentUser = { uid: 'ana' };
  expect(await (await abrirAba()).conferirAntigas()).toMatchObject([{ descricao: baixa.descricao }]);
});

test('sem onde guardar (navegação privada, memória cheia), grava e conta do mesmo jeito', async () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('cheio', 'QuotaExceededError'); });
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('negado', 'SecurityError'); });
  const g = gravacao();
  const gravar = vi.fn(g.gravar);
  p.enviar(baixa, gravar);
  expect(gravar).toHaveBeenCalledOnce();
  expect(p.contarPendentes()).toBe(1);
  g.chegar();
  await vi.waitFor(() => expect(p.contarPendentes()).toBe(0));
});

test('a recusa continua guardada até a pessoa tocar no aviso', async () => {
  p.enviar(baixa, () => Promise.reject(negada));
  await vi.waitFor(() => expect(p.contarPendentes()).toBe(0));

  const depois = await abrirAba(); // fechou o app sem ver o aviso
  const avisar = vi.fn();
  depois.aoRecusar(avisar);
  expect(avisar).toHaveBeenCalledOnce();
  depois.dispensarRecusas(avisar.mock.calls[0]![0]);

  const avisarDeNovo = vi.fn();
  (await abrirAba()).aoRecusar(avisarDeNovo);
  expect(avisarDeNovo).not.toHaveBeenCalled();
});

test('esquecerPessoa apaga só o que é dela', async () => {
  p.enviar(baixa, nunca);
  falso.auth.currentUser = { uid: 'bia' };
  p.enviar(baixa, nunca);
  p.esquecerPessoa('ana');
  expect(p.contarPendentes()).toBe(1);
  expect(localStorage.length).toBe(1);
});

// ---------- conferirAntigas: o app foi fechado antes da resposta ----------

test('conferirAntigas espera o envio e devolve só o histórico que não está no servidor', async () => {
  p.enviar(baixa, nunca);
  p.enviar({ ...baixa, caminho: 'listas/l1/historico/h2', descricao: 'Baixa de 3 em Uva' }, nunca);
  falso.lerDoServidor.mockImplementation(async (c) => documento(c.endsWith('h2') ? { uid: 'ana' } : null));
  const envio = gravacao();
  falso.esperar.mockImplementation(envio.gravar);

  const nova = await abrirAba();
  const resultado = nova.conferirAntigas();
  await new Promise((r) => setTimeout(r, 20));
  expect(falso.lerDoServidor).not.toHaveBeenCalled(); // ainda não enviou: seria cedo para julgar
  expect(nova.contarPendentes()).toBe(2);
  envio.chegar();
  const ops = await resultado;
  expect(ops).toMatchObject([{ descricao: 'Baixa de 2 em Morango' }]);
  expect(ops[0]!.incerta).toBeFalsy();
  expect(nova.contarPendentes()).toBe(0);
});

test('conferirAntigas não julga o que esta aba acabou de enviar', async () => {
  p.enviar(baixa, nunca);
  expect(await p.conferirAntigas()).toEqual([]);
  expect(p.contarPendentes()).toBe(1);
});

test.each([
  ['igual ao esperado', { nome: 'Loja A' }, renomear.esperado, 0],
  ['diferente do esperado', { nome: 'Nome antigo' }, renomear.esperado, 1],
  ['documento não existe', null, renomear.esperado, 1],
  ['era para sumir e sumiu', null, null, 0],
  ['era para sumir e continua lá', { nome: 'x' }, null, 1],
  ['listas e mapas também comparam', { campos: [{ nome: 'x', id: 'a' }] }, { campos: [{ id: 'a', nome: 'x' }] }, 0],
  ['nada para comparar', { nome: 'x' }, {}, 1],
])('conferirAntigas compara os campos: %s', async (_nome, noServidor, esperado, avisos) => {
  p.enviar({ ...renomear, esperado }, nunca);
  falso.lerDoServidor.mockResolvedValue(documento(noServidor));
  const ops = await (await abrirAba()).conferirAntigas();
  expect(ops).toHaveLength(avisos);
  if (avisos) expect(ops[0]!.incerta).toBe(true);
});

const tipo = { id: 'tipo', nome: 'Linha' };
test.each([
  ['a minha versão está lá, com campo de outra pessoa junto', [{ id: 'dela', nome: 'Prazo' }, { nome: 'Linha', id: 'tipo' }], 0],
  ['ficou só a versão antiga', [{ id: 'tipo', nome: 'Tipo' }], 1],
  ['outra pessoa mudou este mesmo campo depois: não dá para saber', [{ id: 'tipo', nome: 'Dela' }], 1],
  ['mesmo conteúdo em outro campo não prova nada', [{ id: 'outro', nome: 'Linha' }], 1],
  ['o campo não é uma lista', 'x', 1],
])('parte de uma lista confere só o que esta pessoa mudou: %s', async (_nome, campos, avisos) => {
  p.enviar({ ...renomear, esperado: { unidades: ['kg'] }, porId: { campos: [tipo] } }, nunca);
  falso.lerDoServidor.mockResolvedValue(documento({ campos, unidades: ['kg'] }));
  expect(await (await abrirAba()).conferirAntigas()).toHaveLength(avisos);
});

test('parte de uma lista e campo comum na mesma gravação: precisa achar os dois', async () => {
  p.enviar({ ...renomear, esperado: { unidades: ['kg'] }, porId: { campos: [tipo] } }, nunca);
  falso.lerDoServidor.mockResolvedValue(documento({ campos: [tipo], unidades: ['caixa'] }));
  expect(await (await abrirAba()).conferirAntigas()).toHaveLength(1);
});

test('parte de uma lista mudada duas vezes: a segunda confirma a primeira, mas só no mesmo item', async () => {
  p.enviar({ ...renomear, esperado: {}, porId: { campos: [tipo] } }, nunca);
  p.enviar({ ...renomear, esperado: {}, porId: { campos: [{ ...tipo, nome: 'Grupo' }] } }, nunca);
  p.enviar({ ...renomear, esperado: {}, porId: { campos: [{ id: 'cor', nome: 'Cor' }] } }, nunca);
  const guardado = Object.entries(localStorage) as [string, string][];
  falso.lerDoServidor.mockResolvedValue(documento({ campos: [{ id: 'tipo', nome: 'Grupo' }, { id: 'cor', nome: 'Cor' }] }));
  expect(await (await abrirAba()).conferirAntigas()).toEqual([]);
  for (const [chave, valor] of guardado) localStorage.setItem(chave, valor);
  falso.lerDoServidor.mockResolvedValue(documento({ campos: [{ id: 'tipo', nome: 'Tipo' }, { id: 'cor', nome: 'Cor' }] }));
  expect(await (await abrirAba()).conferirAntigas()).toHaveLength(2);
});

test.each([
  ['pôs, e está lá junto com outras pessoas', true, ['caio', 'ana'], 0],
  ['pôs, e não está', true, ['caio'], 1],
  ['tirou, e não está', false, ['caio'], 0],
  ['tirou, e continua lá', false, ['ana', 'caio'], 1],
  ['tirou, e o campo nem existe', false, undefined, 0],
])('lista de textos confere só o texto desta gravação: %s', async (_nome, deve, criadores, avisos) => {
  p.enviar({ ...renomear, esperado: {}, contem: { criadores: { ana: deve } } }, nunca);
  falso.lerDoServidor.mockResolvedValue(documento({ criadores }));
  expect(await (await abrirAba()).conferirAntigas()).toHaveLength(avisos);
});

test('pôs e tirou o mesmo texto: o fim confirma os dois; o de outra pessoa não conta', async () => {
  p.enviar({ ...renomear, esperado: {}, contem: { criadores: { ana: true } } }, nunca);
  p.enviar({ ...renomear, esperado: {}, contem: { criadores: { ana: false } } }, nunca);
  p.enviar({ ...renomear, esperado: {}, contem: { criadores: { bia: true } } }, nunca);
  falso.lerDoServidor.mockResolvedValue(documento({ criadores: [] }));
  expect(await (await abrirAba()).conferirAntigas()).toHaveLength(1);
});

test('renomear duas vezes: o nome final confirma as duas; se nenhuma chegou, avisa das duas', async () => {
  p.enviar(renomear, nunca);
  p.enviar({ ...renomear, descricao: 'Nome da lista: Loja B', esperado: { nome: 'Loja B' } }, nunca);
  const guardado = Object.entries(localStorage) as [string, string][];
  falso.lerDoServidor.mockResolvedValue(documento({ nome: 'Loja B' }));
  expect(await (await abrirAba()).conferirAntigas()).toEqual([]);

  for (const [chave, valor] of guardado) localStorage.setItem(chave, valor);
  falso.lerDoServidor.mockResolvedValue(documento({ nome: 'Antigo' }));
  expect(await (await abrirAba()).conferirAntigas()).toHaveLength(2);
});

const convite = (dados: object = {}) => ({ email: 'bia', papeisLista: {}, ...dados });
const criar = { caminho: 'convites/bia', descricao: 'Convite', esperado: convite() };
const cancelar = { caminho: 'convites/bia', descricao: 'Cancelar convite', esperado: null, antes: convite({ papeisLista: { l1: 'editor' } }) };
const recriar = { ...criar, descricao: 'Convite de novo', recria: true } as const;
/** Faz as gravações, perde a resposta de todas e devolve o que o app avisa ao abrir de novo com o servidor assim. */
async function reabrirCom(servidor: Record<string, unknown> | null, ...ops: Parameters<Modulo['enviar']>[0][]) {
  localStorage.clear();
  p = await abrirAba();
  for (const op of ops) p.enviar(op, nunca);
  falso.lerDoServidor.mockResolvedValue(documento(servidor));
  return (await (await abrirAba()).conferirAntigas()).map((op) => `${op.descricao}${op.incerta ? ' (incerta)' : ''}`);
}

test('criar e apagar o mesmo documento em seguida, em qualquer ordem: a mais nova confirma a anterior', async () => {
  expect(await reabrirCom(null, criar, cancelar)).toEqual([]);
  expect(await reabrirCom(convite(), cancelar, recriar)).toEqual([]);
  // Apagar que não valeu, sem nada depois que o explique, continua sendo avisado.
  expect(await reabrirCom(convite(), criar, cancelar)).toEqual(['Cancelar convite (incerta)']);
});

test('cancelar e convidar de novo, e a fila se perde: o convite antigo não confirma nenhuma das duas', async () => {
  expect(await reabrirCom(convite({ papeisLista: { l1: 'editor' } }), cancelar, recriar))
    .toEqual(['Cancelar convite (incerta)', 'Convite de novo (incerta)']);
});

test('convidar de novo igual ao que era: não dá para saber se o cancelamento chegou, então avisa', async () => {
  expect(await reabrirCom(convite(), { ...cancelar, antes: convite() }, recriar)).toEqual(['Cancelar convite (incerta)']);
  expect(await reabrirCom(convite(), { ...cancelar, antes: undefined }, recriar)).toEqual(['Cancelar convite (incerta)']);
});

test('remover que não valeu continua avisado, mesmo que depois a pessoa tenha mudado de papel', async () => {
  const remover = { caminho: 'membros/bia', descricao: 'Remover Bia', esperado: null };
  const papel = { caminho: 'membros/bia', descricao: 'Tirar Bia da organização', esperado: { organizador: false } };
  expect(await reabrirCom({ organizador: false }, remover, papel)).toEqual(['Remover Bia (incerta)']);
});

test('gravação posterior que foi recusada não confirma a anterior', async () => {
  const reabrirComRecusa = async (servidor: Record<string, unknown> | null, antes: typeof criar | typeof cancelar, recusada: typeof recriar | typeof cancelar) => {
    localStorage.clear();
    p = await abrirAba();
    p.enviar(antes, nunca);
    p.enviar(recusada, () => Promise.reject(negada));
    await vi.waitFor(() => expect(p.haRecusas()).toBe(true));
    falso.lerDoServidor.mockResolvedValue(documento(servidor));
    return (await (await abrirAba()).conferirAntigas()).map((op) => op.descricao);
  };
  expect(await reabrirComRecusa(null, criar, cancelar)).toEqual(['Convite']);
  expect(await reabrirComRecusa(convite(), cancelar, recriar)).toEqual(['Cancelar convite']);
});

test('sem permissão para conferir: avisa que pode não ter sido aceita', async () => {
  p.enviar(baixa, nunca);
  falso.lerDoServidor.mockRejectedValue(negada);
  expect(await (await abrirAba()).conferirAntigas()).toMatchObject([{ incerta: true }]);
});

test('a internet cai durante a conferência: tenta de novo, sem alarme falso', async () => {
  p.enviar(baixa, nunca);
  falso.lerDoServidor.mockRejectedValueOnce({ code: 'unavailable' }).mockResolvedValue(documento({ uid: 'ana' }));
  const resultado = (await abrirAba()).conferirAntigas();
  await vi.waitFor(() => expect(falso.lerDoServidor).toHaveBeenCalledOnce());
  await new Promise((r) => setTimeout(r, 0));
  window.dispatchEvent(new Event('online'));
  expect(await resultado).toEqual([]);
});

test('trocar de pessoa no meio da conferência não quebra nem perde o registro', async () => {
  p.enviar(baixa, nunca);
  const nova = await abrirAba();
  falso.esperar.mockImplementation(async () => {
    falso.auth.currentUser = { uid: 'bia' };
    throw { code: 'cancelled' }; // é assim que o Firestore avisa
  });
  expect(await nova.conferirAntigas()).toEqual([]);
  falso.auth.currentUser = { uid: 'ana' };
  expect(nova.contarPendentes()).toBe(1);
});

// ---------- Várias abas ----------

/** Web Locks de mentira: quem está em `vivas` é aba aberta; `fechar` libera a trava, como o navegador faz. */
function travas() {
  const vivas = new Set<string>();
  const esperando = new Map<string, (() => void)[]>();
  vi.stubGlobal('navigator', Object.create(navigator, { locks: { value: {
    query: async () => ({ held: [...vivas].map((name) => ({ name, mode: 'exclusive' })), pending: [] }),
    request: (name: string, opcoes: { mode?: string }, fazer: () => unknown) => {
      if (opcoes.mode !== 'shared') { vivas.add(name); return nunca(); }
      return new Promise((r) => {
        const seguir = () => r(fazer());
        if (vivas.has(name)) esperando.set(name, [...(esperando.get(name) ?? []), seguir]);
        else seguir();
      });
    },
  } } }));
  return {
    fechar(name: string) { vivas.delete(name); esperando.get(name)?.forEach((f) => f()); },
    nomes: () => [...vivas],
  };
}
afterEach(() => vi.unstubAllGlobals());

test('não julga o que é de outra aba aberta; quando ela fecha, confere sozinha', async () => {
  const t = travas();
  const dona = await abrirAba();
  const [travaDona] = t.nomes();
  const fica = await abrirAba();
  dona.enviar(renomear, nunca);
  falso.lerDoServidor.mockResolvedValue(documento({ nome: 'Outro' })); // diferente: seria aviso falso
  const parar = fica.vigiarAntigas();
  await new Promise((r) => setTimeout(r, 20));
  expect(falso.lerDoServidor).not.toHaveBeenCalled();
  expect(fica.contarPendentes()).toBe(1);

  t.fechar(travaDona!);
  await vi.waitFor(() => expect(fica.contarPendentes()).toBe(0));
  const { result } = renderHook(() => fica.useRecusas());
  expect(result.current).toMatchObject([{ descricao: renomear.descricao, incerta: true }]);
  parar();
});

test('recusa de uma aba aparece na outra e some das duas', async () => {
  const outra = await abrirAba();
  const naPrimeira = renderHook(() => p.useRecusas());
  const naOutra = renderHook(() => outra.useRecusas());
  await act(async () => p.enviar(renomear, () => Promise.reject(negada)));
  const [chave] = Object.keys(localStorage);
  act(() => void window.dispatchEvent(new StorageEvent('storage', { key: chave!, newValue: localStorage.getItem(chave!) })));
  expect(naOutra.result.current).toHaveLength(1);
  act(() => outra.dispensarRecusas(naOutra.result.current));
  expect(naOutra.result.current).toEqual([]);
  act(() => void window.dispatchEvent(new StorageEvent('storage', { key: chave!, newValue: null })));
  expect(naPrimeira.result.current).toEqual([]);
});

test('sem espaço para marcar a recusa: o aviso aparece mesmo assim e a conferência não repete em laço', async () => {
  const t = travas();
  const dona = await abrirAba();
  dona.enviar(baixa, nunca);
  t.fechar(t.nomes()[0]!);
  const fica = await abrirAba();
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('cheio', 'QuotaExceededError'); });
  const parar = fica.vigiarAntigas();
  const { result } = renderHook(() => fica.useRecusas());
  await vi.waitFor(() => expect(result.current).toHaveLength(1));
  await new Promise((r) => setTimeout(r, 100));
  expect(falso.lerDoServidor.mock.calls.length).toBeLessThanOrEqual(4); // duas olhadas, no máximo duas vezes
  expect(fica.contarPendentes()).toBe(0);
  act(() => fica.dispensarRecusas(result.current));
  expect(result.current).toEqual([]);
  expect(localStorage.length).toBe(0);
  parar();
});
