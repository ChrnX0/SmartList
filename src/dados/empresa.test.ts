// @vitest-environment jsdom
// As escutas com um Firestore de mentira: aqui importa quando o app repete e o que ele conclui de cada falha.
// O caminho com o banco de verdade está em tests/e2e/empresa.spec.ts.
import type { User } from 'firebase/auth';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

type Escuta = { alvo: string; dados: (s: unknown) => void; falhou: (e: unknown) => void };
const falso = vi.hoisted(() => ({ escutas: [] as unknown[], ler: vi.fn<(caminho: string) => Promise<unknown>>(), contar: vi.fn<() => Promise<unknown>>() }));
const escutas = falso.escutas as Escuta[];

vi.mock('./firebase', () => ({ db: {}, auth: { currentUser: null }, app: { options: { projectId: 'p' } }, enderecoFirestore: 'http://banco' }));
vi.mock('firebase/firestore', async (original) => ({
  ...(await original<typeof import('firebase/firestore')>()),
  collection: (_: unknown, caminho: string) => caminho,
  collectionGroup: (_: unknown, nome: string) => `grupo:${nome}`,
  doc: (_: unknown, caminho: string) => caminho,
  query: (alvo: string) => alvo,
  where: () => null,
  getDocFromServer: falso.ler,
  getCountFromServer: falso.contar,
  onSnapshot: (alvo: string, _: unknown, dados: Escuta['dados'], falhou: Escuta['falhou']) => {
    const parar = () => { if (falso.escutas.includes(escuta)) falso.escutas.splice(falso.escutas.indexOf(escuta), 1); };
    const escuta = { alvo, dados, falhou: (e: unknown) => { parar(); falhou(e); } }; // recusada, a escuta acaba, como na de verdade
    falso.escutas.push(escuta);
    return parar;
  },
}));
const { abrirEmpresa, useEmpresa, useSituacao, vigiarEmpresa } = await import('./empresa');
const { renderHook, act } = await import('@testing-library/react');

const cadastro = { id: 'ana', ref: { parent: { parent: { id: 'e1' } } }, exists: () => true, data: () => ({ uid: 'ana', nome: 'Ana', email: 'ana@teste.com', organizador: false }) };
const lista = (docs: unknown[]) => ({ docs, size: docs.length, empty: docs.length === 0, metadata: { fromCache: false }, docChanges: () => docs });
const escuta = (alvo: string) => escutas.findLast((x) => x.alvo === alvo);
const recusa = Object.assign(new Error('recusado'), { code: 'permission-denied' });

let parar: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  falso.ler.mockReset();
  falso.contar.mockReset().mockResolvedValue({ data: () => ({ count: 0 }) });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  localStorage.clear();
  parar = vigiarEmpresa({ uid: 'ana', email: 'ana@teste.com' } as User);
});
afterEach(() => { parar(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

test('cada nova tentativa espera mais, até 5 minutos, e um sucesso volta ao começo', () => {
  const segundos = () => {
    escuta('grupo:membros')!.falhou(recusa);
    let quantos = 0;
    while (!escuta('grupo:membros')) { vi.advanceTimersByTime(1000); quantos++; }
    return quantos;
  };
  expect([1, 2, 3, 4, 5, 6, 7].map(segundos)).toEqual([10, 20, 40, 80, 160, 300, 300]);
  escuta('grupo:membros')!.dados(lista([]));
  expect(segundos()).toBe(10);
});

test('recusa na empresa só tira a pessoa se o servidor confirmar; falta de internet não tira ninguém', async () => {
  const { result } = renderHook(() => ({ ...useSituacao(), minha: useEmpresa() }));
  const recusar = () => act(async () => { escuta('empresas/e1/membros')!.falhou(recusa); await vi.advanceTimersByTimeAsync(0); });
  await act(async () => {
    escuta('grupo:convites')!.dados(lista([]));
    escuta('grupo:membros')!.dados(lista([cadastro]));
    escuta('empresas/e1')!.dados({ id: 'e1', exists: () => true, data: () => ({ nome: 'Sorvetes Teste' }), metadata: { fromCache: false } });
    escuta('empresas/e1/membros')!.dados(lista([cadastro]));
  });
  expect(result.current.minha?.empresa.nome).toBe('Sorvetes Teste');

  falso.ler.mockRejectedValue(Object.assign(new Error('sem internet'), { code: 'unavailable' }));
  await recusar();
  expect(falso.ler).toHaveBeenCalledWith('empresas/e1/membros/ana');
  expect(result.current.minha?.empresa.nome).toBe('Sorvetes Teste');

  falso.ler.mockRejectedValue(recusa);
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); }); // religa
  await recusar();
  expect(result.current).toMatchObject({ estado: 'sem-empresa', minha: null, empresas: [] });

  // A escuta muda continua contando a empresa: não vale, até o servidor confirmar o cadastro.
  await act(async () => escuta('grupo:membros')!.dados(lista([cadastro])));
  expect(result.current.estado).toBe('sem-empresa');
  falso.ler.mockResolvedValue(cadastro);
  await act(async () => { await vi.advanceTimersByTimeAsync(5 * 60_000); });
  expect(result.current.empresas).toHaveLength(1);
});

const semInternet = Object.assign(new Error('sem internet'), { code: 'unavailable' });
/** Abre o app sem internet, num aparelho que tinha anotado a saída da empresa e1. */
async function abrirForaDaE1() {
  parar();
  localStorage.setItem('smartlist:fora:ana', '["e1"]');
  falso.ler.mockReset().mockRejectedValue(semInternet);
  await act(async () => { parar = vigiarEmpresa({ uid: 'ana', email: 'ana@teste.com' } as User); });
  const { result } = renderHook(() => useSituacao());
  await act(async () => { escuta('grupo:convites')!.dados(lista([])); });
  return result;
}

test('voltou por outro aparelho: a empresa aparece logo que a internet volta', async () => {
  const result = await abrirForaDaE1();
  expect(result.current.empresas).toEqual([]);
  falso.ler.mockResolvedValue(cadastro);
  await act(async () => { escuta('grupo:membros')!.dados(lista([cadastro])); });
  expect(result.current.empresas).toHaveLength(1);
  expect(localStorage.getItem('smartlist:fora:ana')).toBe('[]');
});

test('pergunta que não chegou ao servidor é repetida, mesmo com a cópia do aparelho vazia', async () => {
  const result = await abrirForaDaE1();
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); }); // segunda pergunta, ainda sem internet
  falso.ler.mockResolvedValue(cadastro);
  await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
  expect(result.current.empresas).toHaveLength(1);
});

/** Aberto com internet; a escuta, que ficou muda, ainda conta a empresa de que a pessoa saiu. */
async function abrirComEscutaMuda() {
  parar();
  localStorage.setItem('smartlist:fora:ana', '["e1"]');
  falso.ler.mockRejectedValue(recusa);
  await act(async () => { parar = vigiarEmpresa({ uid: 'ana', email: null } as User); }); // sem e-mail não há convites a conferir
  const { result } = renderHook(() => useSituacao());
  await act(async () => { escuta('grupo:membros')!.dados(lista([cadastro])); });
  expect(result.current.estado).toBe('sem-empresa');
  return result;
}

test('enquanto a escuta contar uma empresa de que a pessoa saiu, pergunta de novo sozinho', async () => {
  const result = await abrirComEscutaMuda();
  falso.ler.mockResolvedValue(cadastro);
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
  expect(result.current.empresas).toHaveLength(1);
});

test('com o app escondido não pergunta nada; ao voltar, pergunta logo', async () => {
  await abrirComEscutaMuda();
  const visivel = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  falso.ler.mockClear();
  await act(async () => { await vi.advanceTimersByTimeAsync(30 * 60_000); });
  expect(falso.ler).not.toHaveBeenCalled();
  visivel.mockReturnValue('visible');
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); await vi.advanceTimersByTimeAsync(0); });
  expect(falso.ler).toHaveBeenCalledTimes(1);
});

test('ao sair, nada fica marcado para depois', async () => {
  await abrirComEscutaMuda();
  falso.ler.mockClear();
  parar();
  expect(vi.getTimerCount()).toBe(0);
});

test('a resposta de uma conta que chega depois da troca não entra na conta seguinte', async () => {
  const result = await abrirForaDaE1();
  let responder!: (c: unknown) => void;
  falso.ler.mockReturnValue(new Promise((sim) => { responder = sim; }));
  await act(async () => { escuta('grupo:membros')!.dados(lista([cadastro])); });
  parar();
  await act(async () => { parar = vigiarEmpresa({ uid: 'caio', email: 'caio@teste.com' } as User); });
  await act(async () => { escuta('grupo:convites')!.dados(lista([])); escuta('grupo:membros')!.dados(lista([])); });
  await act(async () => responder(cadastro));
  expect(result.current).toMatchObject({ estado: 'sem-empresa', empresas: [] });
});

test('a escuta nunca responde: o app conta no servidor, e só acredita se o total bater com o que leu', async () => {
  vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockImplementation(async () => Response.json([{}])));
  parar();
  falso.contar.mockResolvedValue({ data: () => ({ count: 1 }) });
  await act(async () => { parar = vigiarEmpresa({ uid: 'ana', email: 'ana@teste.com', getIdToken: async () => 'token' } as unknown as User); });
  const { result } = renderHook(() => useSituacao());
  const daCopia = { ...lista([]), metadata: { fromCache: true } };
  await act(async () => { escuta('grupo:convites')!.dados(daCopia); escuta('grupo:membros')!.dados(daCopia); });
  await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
  expect(falso.contar).toHaveBeenCalledTimes(1);
  expect(result.current.estado).toBe('procurando');
  falso.contar.mockResolvedValue({ data: () => ({ count: 0 }) });
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
  expect(result.current.estado).toBe('sem-empresa');
});

test('ao voltar para o app, convite escondido que foi refeito igual aparece, mesmo com a escuta muda', async () => {
  parar();
  localStorage.setItem('smartlist:escondidos:ana', '{"e1":"2026-12-22T10:00:00.1Z","e2":"2026-12-22T10:00:00.2Z"}');
  const criados = (e1: string) => ['e1', 'e2'].map((e) => ({ document: { name: `projects/p/databases/(default)/documents/empresas/${e}/convites/ana@teste.com`, createTime: e === 'e1' ? e1 : '2026-12-22T10:00:00.2Z' } }));
  const buscar = vi.fn<typeof fetch>().mockImplementation(async () => Response.json(criados('2026-12-22T10:00:00.1Z')));
  vi.stubGlobal('fetch', buscar);
  await act(async () => { parar = vigiarEmpresa({ uid: 'ana', email: 'ana@teste.com', getIdToken: async () => 'token' } as unknown as User); });
  const { result } = renderHook(() => useSituacao());
  const convite = (e: string) => ({ id: 'ana@teste.com', ref: { parent: { parent: { id: e } } }, data: () => ({ email: 'ana@teste.com' }) });
  await act(async () => {
    escuta('grupo:membros')!.dados(lista([]));
    escuta('grupo:convites')!.dados(lista([convite('e1'), convite('e2')]));
  });
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  expect(buscar).toHaveBeenCalled();
  expect(result.current).toMatchObject({ convites: [], escondidos: 2 });

  buscar.mockImplementation(async () => Response.json(criados('2026-12-22T11:00:00Z')));
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); await vi.advanceTimersByTimeAsync(0); });
  expect(result.current.convites).toMatchObject([{ empresaId: 'e1' }]);
  expect(result.current.escondidos).toBe(1);
  expect(localStorage.getItem('smartlist:escondidos:ana')).toBe('{"e2":"2026-12-22T10:00:00.2Z"}');
});

test('uma falha não adia a nova pergunta que outra já marcou', () => {
  escuta('grupo:membros')!.falhou(recusa);
  vi.advanceTimersByTime(5000);
  escuta('grupo:convites')!.falhou(recusa);
  vi.advanceTimersByTime(5000);
  expect(escuta('grupo:membros')).toBeDefined();
});

// ---------- Quando a escuta fica muda ----------

const doBanco = (id: string) => ({ ...cadastro, ref: { parent: { parent: { id } } } });
const convite = (id: string) => ({ ...doBanco(id), id: 'ana@teste.com', data: () => ({ email: 'ana@teste.com' }) });
const daCopia = (docs: unknown[]) => ({ ...lista(docs), metadata: { fromCache: true }, docChanges: () => docs.map((doc) => ({ doc })) });
const total = (count: number) => ({ data: () => ({ count }) });
const criados = (...ids: string[]) => Response.json(ids.length === 0 ? [{}]
  : ids.map((e) => ({ document: { name: `projects/p/databases/(default)/documents/empresas/${e}/convites/ana@teste.com`, createTime: '2026-12-22T10:00:00Z' } })));

/** Abre de novo, com a busca de convites respondendo o que estiver em `buscar`. */
async function abrirComBusca(buscar = vi.fn<typeof fetch>().mockImplementation(async () => criados())) {
  vi.stubGlobal('fetch', buscar);
  parar();
  await act(async () => { parar = vigiarEmpresa({ uid: 'ana', email: 'ana@teste.com', getIdToken: async () => 'token' } as unknown as User); });
  return { buscar, result: renderHook(() => useSituacao()).result };
}
const passar = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const voltarAoApp = () => act(async () => { document.dispatchEvent(new Event('visibilitychange')); await vi.advanceTimersByTimeAsync(0); });

test('contagem que nunca responde não trava a busca: desiste em 10 segundos, confere os convites e conta de novo', async () => {
  falso.contar.mockReturnValueOnce(new Promise(() => {}));
  const { buscar, result } = await abrirComBusca();
  await act(async () => { escuta('grupo:convites')!.dados(daCopia([])); escuta('grupo:membros')!.dados(daCopia([])); });
  await passar(3000);
  expect(result.current.estado).toBe('procurando');
  await passar(10_000);
  expect(buscar).toHaveBeenCalledTimes(1);
  await passar(10_000);
  expect(falso.contar).toHaveBeenCalledTimes(2);
  expect(result.current.estado).toBe('sem-empresa');
});

test('sair e entrar de novo com a contagem pendurada: a nova entrada também conta', async () => {
  falso.contar.mockReturnValueOnce(new Promise(() => {}));
  await abrirComBusca();
  await passar(3000);
  const { result } = await abrirComBusca();
  await act(async () => { escuta('grupo:convites')!.dados(daCopia([])); escuta('grupo:membros')!.dados(daCopia([])); });
  await passar(30_000);
  expect(result.current.estado).toBe('sem-empresa');
});

for (const aba of ['nesta aba', 'em outra aba'] as const) {
  test(`total igual por coincidência: ao descobrir ${aba} que saiu, conta de novo em vez de dizer que não há empresa`, async () => {
    falso.contar.mockResolvedValue(total(1)); // no servidor, a pessoa está só na e2, que a escuta não contou
    falso.ler.mockRejectedValue(recusa);
    const { result } = await abrirComBusca();
    await act(async () => { escuta('grupo:convites')!.dados(daCopia([])); escuta('grupo:membros')!.dados(daCopia([doBanco('e1')])); });
    await passar(3000);
    expect(falso.contar).toHaveBeenCalledTimes(1);
    await act(async () => {
      if (aba === 'nesta aba') return escuta('empresas/e1/membros')!.falhou(recusa);
      localStorage.setItem('smartlist:fora:ana', '["e1"]');
      window.dispatchEvent(new StorageEvent('storage', { key: 'smartlist:fora:ana' }));
    });
    expect(result.current.estado).toBe('procurando');
    expect(falso.contar).toHaveBeenCalledTimes(2);
    falso.contar.mockResolvedValue(total(0));
    await passar(10_000);
    expect(result.current.estado).toBe('sem-empresa');
  });
}

test('quando foi a escuta que confirmou, sair da empresa não volta a "procurando" nem conta', async () => {
  falso.contar.mockResolvedValue(total(1));
  falso.ler.mockRejectedValue(recusa);
  const { result } = await abrirComBusca();
  await act(async () => { escuta('grupo:convites')!.dados(daCopia([])); escuta('grupo:membros')!.dados(daCopia([doBanco('e1')])); });
  await passar(3000); // a contagem chegou primeiro, e a escuta confirmou depois
  await act(async () => { escuta('grupo:convites')!.dados(lista([])); escuta('grupo:membros')!.dados(lista([doBanco('e1')])); });
  falso.contar.mockClear();
  await act(async () => { escuta('empresas/e1/membros')!.falhou(recusa); });
  expect(result.current.estado).toBe('sem-empresa');
  expect(falso.contar).not.toHaveBeenCalled();
});

const novidades = {
  'apagado e refeito': () => { escuta('grupo:convites')!.dados(lista([])); escuta('grupo:convites')!.dados(lista([convite('e1')])); },
  'confirmado pelo servidor, sem mudança': () => escuta('grupo:convites')!.dados({ ...lista([convite('e1')]), docChanges: () => [] }),
  'refeito, contado pela outra aba': () => escuta('grupo:convites')!.dados(daCopia([convite('e1')])),
};
for (const [nome, chegar] of Object.entries(novidades)) {
  test(`convite ${nome} durante a pergunta continua na tela: a resposta velha é descartada, e pergunta de novo`, async () => {
    const { buscar, result } = await abrirComBusca();
    await act(async () => { escuta('grupo:membros')!.dados(lista([])); escuta('grupo:convites')!.dados(lista([convite('e1')])); });
    let responder!: (r: Response) => void;
    buscar.mockReturnValueOnce(new Promise((sim) => { responder = sim; })).mockImplementation(async () => criados('e1'));
    await voltarAoApp();
    await act(async () => chegar());
    await act(async () => responder(criados()));
    expect(result.current.convites).toMatchObject([{ empresaId: 'e1' }]);
    expect(buscar).toHaveBeenCalledTimes(2);
  });
}

describe('convite que o servidor ainda está usando', () => {
  const pessoa = (uid: string, organizador = false, email = `${uid}@teste.com`) => ({ id: uid, exists: () => true, data: () => ({ uid, nome: uid, email, organizador }) });
  const convite = (uid: string, organizador = false, papeisLista = {}) => ({ id: `${uid}@teste.com`, data: () => ({ email: `${uid}@teste.com`, organizador, papeisLista, papeisEspaco: {}, criadoPor: 'ana' }) });
  const daCopia = (docs: unknown[]) => ({ ...lista(docs), metadata: { fromCache: true } });
  const cadastroEm = (e: string) => ({ ...cadastro, ref: { parent: { parent: { id: e } } }, data: () => ({ ...cadastro.data(), organizador: true }) });
  const chegam = (alvo: string, dados: unknown) => act(() => escuta(alvo)!.dados(dados));
  const passar = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
  function abrir(...empresas: string[]) {
    const { result } = renderHook(() => useSituacao());
    chegam('grupo:membros', lista(empresas.map(cadastroEm)));
    for (const e of empresas) chegam(`empresas/${e}`, { exists: () => true, id: e, data: () => ({ nome: 'Sorvetes' }), metadata: { fromCache: false } });
    return () => [Object.fromEntries(result.current.entrando), result.current.faltamConvites];
  }

  test('a tela sabe quem é, e deixa de saber quando o convite some', () => {
    const agora = abrir('e1');
    // Sem internet, vale o que o aparelho tem: ninguém fica preso à espera do servidor.
    chegam('empresas/e1/membros', daCopia([pessoa('ana', true), pessoa('bia')]));
    chegam('empresas/e1/convites', daCopia([convite('bia')]));
    expect(agora()).toEqual([{ bia: 'esperando' }, null]);
    // O servidor já disse quem está, e ainda não disse quem foi convidado.
    chegam('empresas/e1/membros', lista([pessoa('ana', true), pessoa('bia', false, 'Bia@Teste.com'), pessoa('caio')]));
    expect(agora()).toEqual([{ bia: 'esperando' }, 'esperando']);
    // Convite de organizador para quem já está: é outro caminho, que pode demorar.
    chegam('empresas/e1/convites', lista([convite('bia'), convite('caio', true), convite('nina')]));
    expect(agora()).toEqual([{ bia: 'esperando' }, null]);
    chegam('empresas/e1/convites', lista([convite('caio', true)]));
    expect(agora()).toEqual([{}, null]);
  });

  test('o convite que nunca some só segura por 1 minuto; um convite novo conta de novo', () => {
    const agora = abrir('e1');
    chegam('empresas/e1/membros', lista([pessoa('ana', true), pessoa('bia')]));
    chegam('empresas/e1/convites', lista([convite('bia')]));
    passar(30_000);
    chegam('empresas/e1/convites', lista([convite('bia'), convite('nina')])); // outra novidade não recomeça a conta
    passar(29_999);
    expect(agora()).toEqual([{ bia: 'esperando' }, null]);
    passar(1);
    expect(agora()).toEqual([{ bia: 'demorou' }, null]);
    chegam('empresas/e1/convites', lista([convite('bia', false, { l1: 'leitor' })])); // trocado de uma vez, sem sumir antes
    expect(agora()).toEqual([{ bia: 'esperando' }, null]);
    passar(60_000);
    chegam('empresas/e1/convites', lista([]));
    chegam('empresas/e1/convites', lista([convite('bia')]));
    expect(agora()).toEqual([{ bia: 'esperando' }, null]);
  });

  test('o servidor não diz quem foi convidado: libera depois de 1 minuto', () => {
    const agora = abrir('e1');
    chegam('empresas/e1/membros', lista([pessoa('ana', true), pessoa('bia')]));
    passar(59_999);
    expect(agora()).toEqual([{}, 'esperando']);
    passar(1);
    expect(agora()).toEqual([{}, 'demorou']);
    chegam('empresas/e1/convites', lista([]));
    expect(agora()).toEqual([{}, null]);
  });

  test('o relógio para quando o convite some, e quando a empresa ou a conta muda', () => {
    const agora = abrir('e1', 'e2');
    const relogios = vi.getTimerCount();
    const comecar = () => {
      chegam('empresas/e1/membros', lista([pessoa('ana', true), pessoa('bia')]));
      chegam('empresas/e1/convites', lista([convite('bia')]));
      expect(vi.getTimerCount()).toBe(relogios + 1);
    };
    comecar();
    chegam('empresas/e1/convites', lista([]));
    expect(vi.getTimerCount()).toBe(relogios);
    comecar();
    act(() => abrirEmpresa('e2'));
    expect(vi.getTimerCount()).toBe(relogios);
    expect(agora()).toEqual([{}, null]);
    passar(60_000);
    act(() => abrirEmpresa('e1'));
    expect(agora()).toEqual([{ bia: 'esperando' }, null]);
    act(() => parar());
    expect(vi.getTimerCount()).toBe(0);
  });
});
