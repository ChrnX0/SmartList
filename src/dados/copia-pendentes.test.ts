// @vitest-environment jsdom
// As duas cópias dos registros, localStorage e IndexedDB: o que uma queda leva de uma volta pela outra, e o que foi apagado não volta.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { criarBancoFalso } from './bancoFalso';

const falso = vi.hoisted(() => ({
  auth: { currentUser: { uid: 'ana' } as { uid: string } | null },
  lerDoServidor: vi.fn<(caminho: string) => Promise<unknown>>(),
}));
vi.mock('./firebase', () => ({ auth: falso.auth, db: {} }));
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, caminho: string) => caminho,
  getDocFromServer: falso.lerDoServidor,
  waitForPendingWrites: async () => {},
}));

type Conexao = ReturnType<typeof criarBancoFalso>['conexoes'][number];
type Modulo = typeof import('./pendentes') & typeof import('./copia-pendentes');
/** Cada importação nova é como outra aba, ou o app aberto de novo. */
async function abrirAba(): Promise<Modulo> {
  vi.resetModules();
  return { ...(await import('./pendentes')), ...(await import('./copia-pendentes')) };
}
/** O app abre de novo e as duas cópias já foram comparadas. */
async function reabrir() {
  const aba = await abrirAba();
  await aba.copiaPronta();
  return aba;
}

const PREFIXO = 'smartlist:pendente:';
const baixa = { caminho: 'listas/l1/historico/h1', descricao: 'Baixa de 2 em Morango', historicoNovo: true } as const;
const negada = { code: 'permission-denied' };
const nunca = () => new Promise<void>(() => {});
const recusar = () => Promise.reject(negada);
const chaves = () => Object.keys(localStorage).filter((c) => c.startsWith(PREFIXO));
const vivas = () => [...banco.dados.values()].filter((l) => !('apagada' in l));
const guardado = () => Object.entries(localStorage) as [string, string][];
/** O disco volta com o localStorage de antes: foi isso que o navegador tinha gravado quando morreu. */
function voltar(antes: [string, string][]) {
  localStorage.clear();
  for (const [chave, valor] of antes) localStorage.setItem(chave, valor);
}
const deAntes = (id: string, mais: object = {}) =>
  localStorage.setItem(PREFIXO + id, JSON.stringify({ ...baixa, id, uid: 'ana', em: 1, ...mais }));
const avisoDeOutraAba = (key: string, newValue: string | null, oldValue: string | null = null) =>
  window.dispatchEvent(new StorageEvent('storage', { key, newValue, oldValue }));
/** Outra aba, que só conhece o localStorage, apaga um registro. */
function abaAntigaApaga(id: string) {
  const valor = localStorage.getItem(PREFIXO + id);
  localStorage.removeItem(PREFIXO + id);
  avisoDeOutraAba(PREFIXO + id, null, valor);
}

let banco: ReturnType<typeof criarBancoFalso>;
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  localStorage.clear();
  banco = criarBancoFalso();
  vi.stubGlobal('indexedDB', banco.indexedDB);
  falso.auth.currentUser = { uid: 'ana' };
  falso.lerDoServidor.mockReset().mockResolvedValue({ exists: () => false, get: () => undefined });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

// ---------- A queda ----------

test('o localStorage se perde na queda: a pendência volta, é conferida, e a recusa também sobrevive a outra queda', async () => {
  (await reabrir()).enviar(baixa, nunca);
  await banco.sossegar();
  localStorage.clear();
  const depois = await reabrir();
  expect(depois.contarPendentes()).toBe(1);
  expect(await depois.conferirAntigas()).toMatchObject([{ descricao: baixa.descricao }]);
  await banco.sossegar();
  localStorage.clear();
  const outraVez = await reabrir();
  expect(outraVez.haRecusas()).toBe(true);
  expect(outraVez.contarPendentes()).toBe(0);
});

test('a queda leva só a marca de recusada: vale a cópia que sabe da recusa', async () => {
  const p = await reabrir();
  let falhar!: (e: unknown) => void;
  p.enviar(baixa, () => new Promise((_, nao) => { falhar = nao; }));
  const antes = guardado();
  falhar(negada);
  await vi.waitFor(() => expect(p.haRecusas()).toBe(true));
  await banco.sossegar();
  voltar(antes);
  const depois = await reabrir();
  expect([depois.contarPendentes(), depois.haRecusas()]).toEqual([0, true]);
});

test('o toque não espera o disco: com ele travado, o Firestore recebe na hora e a contagem sobe', async () => {
  const p = await reabrir();
  const soltar = banco.travar();
  const gravar = vi.fn(nunca);
  p.enviar(baixa, gravar);
  expect(gravar).toHaveBeenCalledOnce();
  expect(p.contarPendentes()).toBe(1);
  expect(vivas()).toEqual([]);
  soltar();
  await banco.sossegar();
  expect(vivas()).toHaveLength(1);
});

// ---------- O que foi apagado não volta ----------

test.each([
  ['confirmada', async (p: Modulo) => { p.enviar(baixa, async () => {}); await vi.waitFor(() => expect(p.contarPendentes()).toBe(0)); }],
  ['recusa dispensada', async (p: Modulo) => {
    p.enviar(baixa, recusar);
    await vi.waitFor(() => expect(p.haRecusas()).toBe(true));
    p.dispensarRecusas(p.operacoesDaPessoa());
  }],
  ['saída da conta', async (p: Modulo) => { p.enviar(baixa, nunca); p.esquecerPessoa('ana'); }],
])('%s: some dos dois lugares, e não volta por um localStorage velho', async (_nome, apagar) => {
  const p = await reabrir();
  const gravou = vi.spyOn(Storage.prototype, 'setItem');
  await apagar(p);
  await banco.sossegar();
  expect(chaves()).toEqual([]);
  expect(vivas()).toEqual([]);
  voltar(gravou.mock.calls.slice(0, 1) as [string, string][]);
  expect(chaves()).toHaveLength(1);
  const depois = await reabrir();
  expect(depois.operacoesDaPessoa()).toEqual([]);
  expect(chaves()).toEqual([]);
  expect(JSON.stringify([...banco.dados.values()])).not.toMatch(/ana|Morango/); // a marca não diz de quem era nem o quê
});

test('apagar com o pôr ainda na fila do disco: o pôr atrasado não deixa nada', async () => {
  const p = await reabrir();
  const soltar = banco.travar();
  p.enviar(baixa, async () => {});
  await vi.waitFor(() => expect(p.contarPendentes()).toBe(0));
  soltar();
  await banco.sossegar();
  expect(vivas()).toEqual([]);
  expect((await reabrir()).operacoesDaPessoa()).toEqual([]);
});

test('gravar e apagar antes de o banco abrir: a ordem se mantém', async () => {
  const soltar = banco.travar();
  const p = await abrirAba();
  p.enviar(baixa, async () => {});
  p.enviar({ ...baixa, descricao: 'fica' }, nunca);
  await vi.waitFor(() => expect(p.contarPendentes()).toBe(1));
  soltar();
  await banco.sossegar();
  expect(vivas()).toMatchObject([{ descricao: 'fica' }]);
  expect(p.contarPendentes()).toBe(1);
});

test('uma aba apaga e outra, atrasada, grava a recusa ou o registro novo: continua apagado', async () => {
  const p = await reabrir();
  const outra = await reabrir();
  p.enviar(baixa, nunca);
  await banco.sossegar();
  const [op] = p.operacoesDaPessoa();
  outra.esquecerPessoa('ana');
  await banco.sossegar();
  p.mudarNaCopia({ ...op!, recusada: true });
  p.porNaCopia(op!);
  await banco.sossegar();
  expect(vivas()).toEqual([]);
});

test('uma aba abre bem na hora em que a outra apaga e traz o registro de volta: a que apagou o tira de novo', async () => {
  const p = await reabrir();
  p.enviar(baixa, recusar);
  await vi.waitFor(() => expect(p.haRecusas()).toBe(true));
  const [[chave, valor]] = guardado() as [[string, string]];
  p.dispensarRecusas(p.operacoesDaPessoa());
  localStorage.setItem(chave, valor);
  avisoDeOutraAba(chave, valor);
  expect(chaves()).toEqual([]);
});

test('a resposta que chega depois da saída não recria o registro', async () => {
  const p = await reabrir();
  let falhar!: (e: unknown) => void;
  p.enviar(baixa, () => new Promise((_, nao) => { falhar = nao; }));
  p.esquecerPessoa('ana');
  await banco.sossegar();
  falhar(negada);
  await new Promise((r) => setTimeout(r, 20));
  await banco.sossegar();
  expect(chaves()).toEqual([]);
  expect(vivas()).toEqual([]);
});

test('a marca de apagado dura um dia, e é renovada se o localStorage voltar velho', async () => {
  const p = await reabrir();
  p.enviar(baixa, nunca);
  const antes = guardado();
  p.esquecerPessoa('ana');
  await banco.sossegar();
  const amanha = Date.now() + 90_000_000;
  vi.spyOn(Date, 'now').mockReturnValue(amanha);
  voltar(antes);
  await reabrir();
  await banco.sossegar();
  expect([...banco.dados.values()]).toEqual([{ id: antes[0]![0].slice(PREFIXO.length), apagada: amanha }]);
  vi.spyOn(Date, 'now').mockReturnValue(amanha + 90_000_000);
  await reabrir();
  await banco.sossegar();
  expect(banco.dados.size).toBe(0);
});

test('a marca com data no futuro, de um relógio que estava errado, também vence', async () => {
  banco.dados.set('a', { id: 'a', apagada: Date.now() + 90_000_000 } as never);
  await reabrir();
  await banco.sossegar();
  expect(banco.dados.size).toBe(0);
});

test.each([['a marca não cabe', 'cheio', true], ['nem apagar dá', 'gravar', false]] as const)(
  'disco cheio, %s: copiaEmDia diz se ficou algo de quem saiu ou já dispensou', async (_nome, falha, limpo) => {
    const p = await reabrir();
    p.enviar(baixa, recusar);
    p.enviar({ ...baixa, descricao: 'pendente' }, nunca);
    await vi.waitFor(() => expect(p.haRecusas()).toBe(true));
    await banco.sossegar();
    banco.falhas[falha] = true;
    p.dispensarRecusas(p.operacoesDaPessoa().filter((op) => op.recusada));
    expect(await p.copiaEmDia(1000)).toBe(limpo);
    expect(vivas()).toHaveLength(limpo ? 1 : 2);
    p.esquecerPessoa('ana');
    expect(await p.copiaEmDia(1000)).toBe(limpo);
    expect(vivas()).toHaveLength(limpo ? 0 : 2);
    if (limpo) expect((await reabrir()).operacoesDaPessoa()).toEqual([]);
    banco.falhas[falha] = false;
    p.esquecerPessoa('ana'); // com espaço de novo, a segunda tentativa apaga tudo
    expect(await p.copiaEmDia(1000)).toBe(true);
    expect(vivas()).toEqual([]);
  });

test('nem apagar dá, e o registro de quem saiu só está no IndexedDB: copiaEmDia também sabe dele', async () => {
  const p = await reabrir();
  banco.dados.set('so-na-copia', { ...baixa, id: 'so-na-copia', uid: 'ana', em: 1 } as never);
  banco.dados.set('da-bia', { ...baixa, id: 'da-bia', uid: 'bia', em: 1 } as never);
  banco.falhas.gravar = true;
  p.esquecerPessoa('ana');
  expect(await p.copiaEmDia(1000)).toBe(false);
  banco.falhas.gravar = false;
  p.esquecerPessoa('ana');
  expect(await p.copiaEmDia(1000)).toBe(true); // o da Bia fica, e não conta
  expect(vivas()).toMatchObject([{ id: 'da-bia' }]);
});

test('copiaEmDia sem IndexedDB: não há o que ficar. Se ele não abre, não dá para garantir', async () => {
  banco.falhas.abrir = true;
  expect(await (await reabrir()).copiaEmDia(1000)).toBe(false);
  vi.stubGlobal('indexedDB', undefined);
  expect(await (await reabrir()).copiaEmDia(1000)).toBe(true);
});

// ---------- O banco cai ----------

test.each([
  ['o navegador fecha o banco', (c: Conexao) => { c.fechada = true; c.onclose?.(); }],
  ['alguém pede para apagar o banco', (c: Conexao) => { c.onversionchange?.(); }],
])('%s: esta aba o larga, e o próximo registro abre de novo sem erro', async (_nome, cair) => {
  const p = await reabrir();
  cair(banco.conexoes[0]!);
  expect(banco.conexoes[0]!.fechada).toBe(true); // se ficasse aberto, prenderia quem quer apagar
  p.enviar(baixa, nunca);
  await banco.sossegar();
  expect(vivas()).toHaveLength(1);
  expect(banco.conexoes).toHaveLength(2);
  expect(console.error).not.toHaveBeenCalled();
});

test('o banco cai sem avisar: o registro novo e a saída são refeitos depois de abrir', async () => {
  const p = await reabrir();
  banco.conexoes[0]!.fechada = true;
  p.enviar(baixa, nunca);
  await banco.sossegar();
  expect(vivas()).toHaveLength(1);
  banco.dados.set('so-na-copia', { ...baixa, id: 'so-na-copia', uid: 'ana', em: 1 } as never);
  banco.conexoes[1]!.fechada = true;
  p.esquecerPessoa('ana');
  expect(await p.copiaEmDia(1000)).toBe(true);
  expect(banco.dados.get('so-na-copia')).toMatchObject({ apagada: expect.any(Number) }); // com a marca, não só apagado
  expect(vivas()).toEqual([]);
  expect(p.operacoesDaPessoa()).toEqual([]);
});

test('o banco cai toda vez que abre: tenta de novo uma vez por pedido, desiste e diz que não garante', async () => {
  const p = await reabrir();
  banco.falhas.cair = true;
  banco.conexoes[0]!.fechada = true;
  p.apagarDaCopia(['a']);
  expect(await p.copiaEmDia(1000)).toBe(false);
  expect(banco.conexoes.length).toBeLessThan(8);
});

test('registrar e apagar pedem ao navegador para gravar no disco já, sem esperar mais nada', async () => {
  const p = await reabrir();
  banco.transacoes.length = 0;
  p.enviar(baixa, nunca);
  p.apagarDaCopia(['a']);
  expect(banco.transacoes).toEqual([1, 2].map(() => ({ opcoes: { durability: 'strict' }, commit: true })));
});

test('o registro é pedido nos dois lugares antes de o Firestore receber a gravação', async () => {
  const p = await reabrir();
  banco.transacoes.length = 0;
  const visto = vi.fn();
  p.enviar(baixa, () => { visto(chaves().length, banco.transacoes.length); return nunca(); });
  expect(visto).toHaveBeenCalledWith(1, 1);
});

// ---------- Sair ----------

test('a saída terminada na abertura apaga também o que só estava no IndexedDB, e só o desta pessoa', async () => {
  const p = await reabrir();
  p.enviar(baixa, nunca);
  falso.auth.currentUser = { uid: 'bia' };
  p.enviar({ ...baixa, descricao: 'da Bia' }, nunca);
  await banco.sossegar();
  localStorage.clear();
  const soltar = banco.travar();
  const nova = await abrirAba();
  nova.esquecerPessoa('ana'); // antes de o banco responder
  // Ana entra de novo e grava: este é novo, e fica.
  falso.auth.currentUser = { uid: 'ana' };
  nova.enviar({ ...baixa, descricao: 'nova da Ana' }, nunca);
  soltar();
  await banco.sossegar();
  expect(vivas().map((l) => (l as { descricao?: string }).descricao).sort()).toEqual(['da Bia', 'nova da Ana']);
  expect(nova.operacoesDaPessoa()).toMatchObject([{ descricao: 'nova da Ana' }]);
  expect(chaves()).toHaveLength(2);
});

test('com o disco travado, quem sai espera só o prazo', async () => {
  const p = await reabrir();
  banco.travar();
  p.enviar(baixa, nunca);
  p.esquecerPessoa('ana');
  expect(p.contarPendentes()).toBe(0);
  expect(await p.copiaEmDia(30)).toBe(false);
});

// ---------- Versão antiga do app ----------

test('o que já estava só no localStorage continua valendo e ganha a cópia', async () => {
  deAntes('a');
  deAntes('b', { recusada: true });
  const p = await reabrir();
  expect([p.contarPendentes(), p.haRecusas()]).toEqual([1, true]);
  await banco.sossegar();
  localStorage.clear();
  const depois = await reabrir();
  expect([depois.contarPendentes(), depois.haRecusas()]).toEqual([1, true]);
});

test('uma aba antiga apaga só do localStorage: esta, aberta, apaga a cópia', async () => {
  deAntes('a', { recusada: true });
  const p = await reabrir();
  await banco.sossegar();
  abaAntigaApaga('a');
  await banco.sossegar();
  expect(p.haRecusas()).toBe(false);
  expect(vivas()).toEqual([]);
});

test('uma aba antiga apaga o que esta ainda está enviando: a cópia fica, para a recusa não se perder', async () => {
  const p = await reabrir();
  p.enviar(baixa, nunca);
  abaAntigaApaga(p.operacoesDaPessoa()[0]!.id);
  await banco.sossegar();
  expect(vivas()).toHaveLength(1);
});

test.each([
  ['enquanto esta ainda abre o banco', async () => {
    const soltar = banco.travar();
    const p = await abrirAba();
    return { p, seguir: soltar };
  }],
  ['e o banco cai no mesmo instante', async () => {
    const p = await reabrir();
    banco.conexoes.at(-1)!.fechada = true;
    return { p, seguir: () => {} };
  }],
])('uma aba antiga dispensa a recusa %s: ela não volta', async (_nome, preparar) => {
  // Direto no disco: outra aba nova aberta neste teste também ouviria o aviso e apagaria a cópia.
  deAntes('a', { recusada: true });
  banco.dados.set('a', JSON.parse(localStorage.getItem(`${PREFIXO}a`)!) as never);
  const { p, seguir } = await preparar();
  abaAntigaApaga('a');
  seguir();
  await p.copiaPronta();
  await banco.sossegar();
  expect(p.haRecusas()).toBe(false);
  expect(chaves()).toEqual([]);
  expect(vivas()).toEqual([]);
});

test('outra aba apaga um pendente e a dona recebe a recusa depois: a recusa aparece aqui', async () => {
  // Código só deste teste: as abas dos testes anteriores continuam ouvindo, e já esqueceram o 'a'.
  deAntes('com-dona');
  const p = await reabrir();
  abaAntigaApaga('com-dona');
  deAntes('com-dona', { recusada: true });
  avisoDeOutraAba(`${PREFIXO}com-dona`, localStorage.getItem(`${PREFIXO}com-dona`));
  await banco.sossegar();
  expect(p.haRecusas()).toBe(true);
});

// ---------- Sem IndexedDB ----------

test.each(['abrir', 'gravar'] as const)('IndexedDB com erro ao %s: funciona só com o localStorage', async (falha) => {
  banco.falhas[falha] = true;
  const p = await reabrir();
  p.enviar(baixa, nunca);
  expect(p.contarPendentes()).toBe(1);
  await banco.sossegar();
  const depois = await reabrir();
  expect(depois.contarPendentes()).toBe(1);
  expect(await depois.conferirAntigas()).toHaveLength(1);
  depois.dispensarRecusas(depois.operacoesDaPessoa());
  await banco.sossegar();
  expect((await reabrir()).operacoesDaPessoa()).toEqual([]);
});

test('localStorage cheio: o que está no IndexedDB conta, é conferido e some quando dispensado', async () => {
  (await reabrir()).enviar(baixa, nunca);
  await banco.sossegar();
  localStorage.clear();
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('cheio', 'QuotaExceededError'); });
  const p = await reabrir();
  expect(p.contarPendentes()).toBe(1);
  expect(await p.conferirAntigas()).toHaveLength(1);
  p.dispensarRecusas(p.operacoesDaPessoa());
  await banco.sossegar();
  expect((await reabrir()).operacoesDaPessoa()).toEqual([]);
});

test('conferir espera a cópia: a gravação mais nova, que só está nela, explica a anterior', async () => {
  const nome = (nome: string) => ({ caminho: 'listas/l1', descricao: nome, esperado: { nome } });
  const p = await reabrir();
  p.enviar(nome('A'), nunca);
  const antes = guardado();
  p.enviar(nome('B'), nunca);
  await banco.sossegar();
  voltar(antes);
  falso.lerDoServidor.mockResolvedValue({ exists: () => true, get: () => 'B' });
  const soltar = banco.travar();
  const depois = await abrirAba();
  const resultado = depois.conferirAntigas();
  await new Promise((r) => setTimeout(r, 20));
  expect(falso.lerDoServidor).not.toHaveBeenCalled();
  soltar();
  expect(await resultado).toEqual([]);
  expect(depois.contarPendentes()).toBe(0);
});

test('sem navigator.locks e com a cópia lenta: a pendência é conferida assim que a cópia chega', async () => {
  banco.dados.set('a', { ...baixa, id: 'a', uid: 'ana', em: 1 } as never);
  const soltar = banco.travar();
  const p = await abrirAba();
  vi.useFakeTimers();
  const parar = p.vigiarAntigas();
  await vi.advanceTimersByTimeAsync(6000);
  expect(p.contarPendentes()).toBe(0);
  vi.useRealTimers();
  soltar();
  await vi.waitFor(() => expect(p.haRecusas()).toBe(true));
  parar();
});
