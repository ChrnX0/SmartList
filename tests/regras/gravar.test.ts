// As funções que o app usa para gravar, no emulador e com as regras de verdade.
import {
  collection, disableNetwork, doc, enableNetwork, getDoc, getDocFromServer, getDocs, onSnapshot, query, updateDoc, where,
  waitForPendingWrites, WriteBatch, writeBatch, type Firestore,
} from 'firebase/firestore';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { baixarTudo, criarItem, darBaixa, desfazerBaixa, editarItem, excluirItem, ler, levarItem, recuperarItem, restaurar, somarPedido, trazerItem, type Ref } from '../../src/dados/itens';
import { aoRecusar, conferirAntigas, contarPendentes, enviar, esquecerPessoa, type Operacao } from '../../src/dados/pendentes';
import { MAXIMO_MILESIMOS as TETO } from '../../src/dominio/quantidade';
import type { Historico, Item } from '../../src/dominio/tipos';
import { baixar, como, montarEmpresa, semRegras } from './apoio';

// No lugar da conexão do app, a de quem o teste escolher. As regras são as mesmas para todos.
const falso = vi.hoisted(() => ({ db: null as unknown, auth: { currentUser: null as { uid: string } | null } }));
vi.mock('../../src/dados/firebase', () => ({ get db() { return falso.db; }, auth: falso.auth }));

function entrar(uid: string): Firestore {
  const banco = como(uid);
  falso.db = banco;
  falso.auth.currentUser = { uid };
  return banco;
}

let ref: Ref;
let l: string; // caminho da lista l1
let recusas: Operacao[];
let parar: () => void;
let banco: Firestore;

beforeEach(async () => {
  const e = await montarEmpresa();
  ref = { empresaId: e.split('/')[1]!, listaId: 'l1', titulo: (i) => String(i.valores.produto) };
  l = `${e}/listas/l1`;
  banco = entrar('ana');
  recusas = [];
  parar = aoRecusar((ops) => recusas.push(...ops));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  parar();
  for (const uid of ['ana', 'bia']) esquecerPessoa(uid); // recusa não vista ficaria para o teste seguinte
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** O item como está no servidor, visto pela organizadora. */
const noServidor = async (id = 'i1') => ler<Item>(await getDocFromServer(doc(como('olga'), `${l}/itens/${id}`)));
/** O item como a pessoa o vê na tela, com o que ainda não foi enviado. */
const naTela = async (id = 'i1') => ler<Item>(await getDoc(doc(banco, `${l}/itens/${id}`)));
const historicoDe = async (id = 'i1') =>
  (await getDocs(query(collection(como('olga'), `${l}/historico`), where('itemId', '==', id)))).docs.map((d) => ler<Historico>(d));
const ultimoRegistro = async (id = 'i1') => {
  const { ultimo } = await noServidor(id);
  return (await historicoDe(id)).find((h) => h.id === ultimo.id)!;
};
const tudoEnviado = () => vi.waitFor(() => expect(contarPendentes()).toBe(0), 5000);
/** Espera o servidor responder e confere que ele aceitou. */
async function aceito() {
  await tudoEnviado();
  expect(recusas).toEqual([]);
}

describe('cada função é aceita pelas regras', () => {
  test('criarItem', async () => {
    const id = criarItem(ref, { valores: { produto: 'Uva' }, pedida: 2500, unidade: 'caixa A', dataPedido: '2026-12-20' });
    await aceito();
    expect(await noServidor(id)).toMatchObject({
      id, valores: { produto: 'Uva' }, pedida: 2500, baixada: 0, unidade: 'caixa A', dataPedido: '2026-12-20', criadoPor: 'ana', ultimo: { tipo: 'criacao', uid: 'ana' },
    });
    expect(await ultimoRegistro(id)).toMatchObject({ tipo: 'criacao', quantidade: 0, silencioso: false, mudancas: null });
  });

  test('criarItem sem data usa a de hoje no relógio do aparelho', async () => {
    vi.useFakeTimers({ now: new Date(2027, 0, 5, 23, 30), toFake: ['Date'] }); // tarde da noite: em UTC pode já ser outro dia
    let ids: string[];
    try {
      const dados = { valores: { produto: 'Uva' }, pedida: 1000, unidade: '' };
      ids = [criarItem(ref, dados), criarItem(ref, { ...dados, dataPedido: '' })];
    } finally {
      vi.useRealTimers();
    }
    await aceito();
    for (const id of ids) expect((await noServidor(id)).dataPedido).toBe('2027-01-05');
  });

  test('darBaixa e baixarTudo, que grava o restante', async () => {
    darBaixa(ref, await naTela(), 2000);
    await aceito();
    expect(await noServidor()).toMatchObject({ baixada: 2000, ultimo: { tipo: 'baixa', uid: 'ana' } });
    baixarTudo(ref, await naTela());
    await aceito();
    expect((await noServidor()).baixada).toBe(6000);
    expect((await ultimoRegistro()).quantidade).toBe(4000);

    baixarTudo(ref, await naTela()); // já concluído: não há o que baixar
    expect(contarPendentes()).toBe(0);
    expect(await historicoDe()).toHaveLength(3);
  });

  test('desfazerBaixa', async () => {
    darBaixa(ref, await naTela(), 2000);
    await aceito();
    const baixa = await ultimoRegistro();
    desfazerBaixa(ref, await naTela(), baixa);
    await aceito();
    expect((await noServidor()).baixada).toBe(0);
    expect(await ultimoRegistro()).toMatchObject({ id: `estorno_${baixa.id}`, tipo: 'estorno', alvo: baixa.id, quantidade: -2000 });
  });

  test('darBaixa e baixarTudo devolvem a baixa, e com ela dá para desfazer na hora', async () => {
    const parte = darBaixa(ref, await naTela(), 2000);
    expect(parte).toEqual({ id: (await naTela()).ultimo.id, quantidade: 2000 });
    const resto = baixarTudo(ref, await naTela());
    expect(resto).toEqual({ id: (await naTela()).ultimo.id, quantidade: 4000 });
    expect(baixarTudo(ref, await naTela())).toBeNull();
    somarPedido(ref, await naTela(), 3000);
    // Só a baixa volta: o pedido novo fica.
    desfazerBaixa(ref, await naTela(), resto!);
    await aceito();
    expect(await noServidor()).toMatchObject({ pedida: 9000, baixada: 2000 });
  });

  test('restaurar zera o baixado; sem nada baixado, não grava', async () => {
    restaurar(ref, await naTela());
    expect(contarPendentes()).toBe(0);
    darBaixa(ref, await naTela(), 7000);
    await aceito();
    restaurar(ref, await naTela());
    await aceito();
    const depois = await noServidor();
    expect(depois.baixada).toBe(0);
    expect(depois.restauradoEm).not.toBeNull();
    expect((await ultimoRegistro()).quantidade).toBe(-7000);
  });

  test('editarItem guarda de/para só do que mudou e não toca nos outros campos', async () => {
    const antes = await naTela();
    // Enquanto isso, outra pessoa preenche outro campo: a edição da Ana não pode apagá-lo.
    await semRegras((b) => updateDoc(doc(b, `${l}/itens/i1`), { 'valores.cliente': 'Loja A' }));
    editarItem(ref, antes, { valores: { produto: 'Uva' }, pedida: 6000, unidade: 'kg' });
    await aceito();
    expect(await noServidor()).toMatchObject({ valores: { produto: 'Uva', cliente: 'Loja A' }, pedida: 6000, unidade: 'kg' });
    expect(await ultimoRegistro()).toMatchObject({
      tipo: 'edicao', quantidade: 0, mudancas: { produto: { de: 'Morango', para: 'Uva' }, unidade: { de: 'unidade', para: 'kg' } },
    });
    expect(Object.keys((await ultimoRegistro()).mudancas!)).toHaveLength(2);
  });

  test('editarItem que não muda nada não grava', async () => {
    editarItem(ref, await naTela(), { valores: { produto: 'Morango', cliente: null }, pedida: 6000 });
    editarItem(ref, await naTela(), {});
    expect(contarPendentes()).toBe(0);
    expect(await historicoDe()).toHaveLength(1);
  });

  test('somarPedido', async () => {
    somarPedido(ref, await naTela(), -1000);
    await aceito();
    expect((await noServidor()).pedida).toBe(5000);
    expect(await ultimoRegistro()).toMatchObject({ tipo: 'edicao', mudancas: { pedida: { de: 6000, para: 5000 } } });
    somarPedido(ref, await naTela(), 0);
    expect(contarPendentes()).toBe(0);
  });

  test('excluirItem e recuperarItem', async () => {
    excluirItem(ref, await naTela());
    await aceito();
    expect((await noServidor()).excluidoEm).not.toBeNull();
    recuperarItem(ref, await naTela());
    await aceito();
    expect((await noServidor()).excluidoEm).toBeNull();
    expect((await historicoDe()).map((h) => h.tipo).sort()).toEqual(['criacao', 'exclusao', 'recuperacao']);
  });
});

test('levar para outra lista cria lá, com o que já saiu, e exclui aqui; trazer desfaz os dois', async () => {
  entrar('olga');
  const outra: Ref = { ...ref, listaId: 'l2' };
  const la = async (id: string) => ler<Item>(await getDocFromServer(doc(como('olga'), `${l.replace('/l1', '/l2')}/itens/${id}`)));
  const antes = await noServidor();
  const novo = levarItem(ref, outra, antes, { valores: { produto: 'Morango' }, pedida: 6000, unidade: 'unidade' }, 2000);
  await aceito();
  expect((await noServidor()).excluidoEm).not.toBeNull();
  expect(await la(novo)).toMatchObject({ pedida: 6000, baixada: 2000, excluidoEm: null, dataPedido: antes.dataPedido });
  trazerItem(ref, outra, antes, novo);
  await aceito();
  expect((await noServidor()).excluidoEm).toBeNull();
  expect((await la(novo)).excluidoEm).not.toBeNull();
});

test('levar para lista em que a pessoa não edita não muda nenhuma das duas', async () => {
  levarItem(ref, { ...ref, listaId: 'l2' }, await noServidor(), { valores: { produto: 'Morango' }, pedida: 1000, unidade: '' }, 0);
  await tudoEnviado();
  expect(recusas).toHaveLength(1);
  expect((await noServidor()).excluidoEm).toBeNull();
});

test('quantidade impossível lança erro e não grava nada', async () => {
  const i = await naTela();
  for (const q of [0, -1000, 1.5, NaN, Infinity, TETO + 1]) {
    expect(() => darBaixa(ref, i, q)).toThrow(RangeError);
    expect(() => editarItem(ref, i, { pedida: q })).toThrow(RangeError);
    expect(() => criarItem(ref, { valores: {}, pedida: q, unidade: '' })).toThrow(RangeError);
  }
  for (const d of [-6000, 0.5, NaN, TETO]) expect(() => somarPedido(ref, i, d)).toThrow(RangeError);
  expect(contarPendentes()).toBe(0);
  expect(await historicoDe()).toHaveLength(1);
});

test('o texto do aviso diz o que foi feito e em qual item', async () => {
  await naTela();
  await disableNetwork(banco);
  const i = await naTela();
  const textos: string[] = [];
  const fim = vi.spyOn(WriteBatch.prototype, 'commit').mockRejectedValue({ code: 'permission-denied' });
  const baixa = { id: 'h9', tipo: 'baixa', itemId: 'i1', quantidade: 2000 } as Historico;
  criarItem(ref, { valores: { produto: 'Uva' }, pedida: 1000, unidade: '' });
  darBaixa(ref, i, 2500);
  desfazerBaixa(ref, i, baixa);
  restaurar(ref, { ...i, baixada: 1000 });
  editarItem(ref, i, { unidade: 'kg' });
  somarPedido(ref, i, 1000);
  somarPedido(ref, i, -2000);
  excluirItem(ref, i);
  recuperarItem(ref, i);
  darBaixa({ empresaId: ref.empresaId, listaId: 'l1' }, i, 1000);
  await vi.waitFor(() => expect(recusas).toHaveLength(10), 5000);
  fim.mockRestore();
  textos.push(...recusas.sort((a, b) => a.em - b.em).map((o) => o.descricao));
  expect(textos).toEqual([
    'Inclusão de Uva', 'Baixa de 2,5 em Morango', 'Desfazer a baixa de 2 em Morango', 'Restauração de Morango', 'Edição de Morango',
    'Mais 1 no pedido de Morango', 'Menos 2 no pedido de Morango', 'Exclusão de Morango', 'Recuperação de Morango', 'Baixa de 1 em um item',
  ]);
  await enableNetwork(banco);
});

describe('sem internet', () => {
  test('dois "+1" somam 2, e o que falta enviar aparece como tal', async () => {
    const antes = await naTela();
    await disableNetwork(banco);
    // Dois toques com a mesma tela: o segundo ainda não viu o primeiro.
    somarPedido(ref, antes, 1000);
    somarPedido(ref, antes, 1000);
    expect(contarPendentes()).toBe(2);
    expect((await naTela()).pedida).toBe(8000);
    expect((await getDoc(doc(banco, `${l}/itens/i1`))).metadata.hasPendingWrites).toBe(true);
    await enableNetwork(banco);
    await aceito();
    expect((await noServidor()).pedida).toBe(8000);
  });

  test('criar, baixar, desfazer e restaurar em seguida chegam todos; data pendente não parece ausente', async () => {
    await disableNetwork(banco);
    const id = criarItem(ref, { valores: { produto: 'Uva' }, pedida: 3000, unidade: '' });
    expect((await naTela(id)).criadoEm).not.toBeNull();
    darBaixa(ref, await naTela(id), 1000);
    const { ultimo } = await naTela(id);
    desfazerBaixa(ref, await naTela(id), ler<Historico>(await getDoc(doc(banco, `${l}/historico/${ultimo.id}`))));
    baixarTudo(ref, await naTela(id));
    restaurar(ref, await naTela(id));
    expect(await naTela(id)).toMatchObject({ baixada: 0 });
    expect((await naTela(id)).restauradoEm).not.toBeNull();
    expect(contarPendentes()).toBe(5);
    await enableNetwork(banco);
    await aceito();
    expect(await noServidor(id)).toMatchObject({ baixada: 0, ultimo: { tipo: 'restauracao' } });
    expect(await historicoDe(id)).toHaveLength(5);
  });

  test('outra pessoa deu baixa no meio tempo: a restauração é recusada com aviso, e a baixa dela fica', async () => {
    darBaixa(ref, await naTela(), 2000);
    await aceito();
    const visto = await naTela();
    await disableNetwork(banco);
    restaurar(ref, visto);
    await baixar(como('bia'), l, 'bia', 1000);
    await enableNetwork(banco);
    await vi.waitFor(() => expect(recusas).toHaveLength(1), 5000);
    expect(recusas[0]!.descricao).toBe('Restauração de Morango');
    expect((await noServidor()).baixada).toBe(3000);
  });

  test('permissão retirada durante o offline: baixa recusada, número volta e a pessoa é avisada', async () => {
    banco = entrar('bia');
    // Como na tela: uma escuta aberta acompanha o item.
    let visto = -1;
    const fechar = onSnapshot(doc(banco, `${l}/itens/i1`), (d) => { visto = d.get('baixada'); }, () => {});
    await vi.waitFor(() => expect(visto).toBe(0));
    await disableNetwork(banco);
    darBaixa(ref, await naTela(), 2000);
    await vi.waitFor(() => expect(visto).toBe(2000));
    await semRegras((b) => updateDoc(doc(b, l), { 'papeis.bia': 'leitor' }));
    await enableNetwork(banco);
    await vi.waitFor(() => expect(recusas).toHaveLength(1), 5000);
    expect(recusas[0]!.descricao).toBe('Baixa de 2 em Morango');
    await vi.waitFor(() => expect(visto).toBe(0));
    expect((await noServidor()).baixada).toBe(0);
    expect(contarPendentes()).toBe(0);
    fechar();
  });

  test('acesso todo retirado durante o offline: nem dá para conferir, e a pessoa é avisada', async () => {
    banco = entrar('bia');
    const visto = await naTela();
    await disableNetwork(banco);
    darBaixa(ref, visto, 2000);
    await semRegras((b) => updateDoc(doc(b, l), { papeis: {}, papeisEspaco: {}, leitores: [] }));
    await enableNetwork(banco);
    await vi.waitFor(() => expect(recusas).toHaveLength(1), 5000);
    expect((await noServidor()).baixada).toBe(0);
  });
});

test('resposta perdida: a mesma baixa enviada duas vezes conta uma vez, sem aviso', async () => {
  const visto = await naTela();
  // Envia de verdade, joga a resposta fora e envia outra vez as mesmas gravações, como o Firestore faz ao reconectar.
  const original = WriteBatch.prototype.commit;
  const respostas: string[] = [];
  vi.spyOn(WriteBatch.prototype, 'commit').mockImplementationOnce(async function (this: WriteBatch) {
    const copia = writeBatch(banco);
    Object.assign(copia, { _mutations: [...(this as unknown as { _mutations: unknown[] })._mutations] });
    await original.call(this);
    respostas.push('aceita');
    return original.call(copia).catch((erro) => { respostas.push('recusada'); throw erro; });
  });
  darBaixa(ref, visto, 2000);
  await aceito();
  expect(respostas).toEqual(['aceita', 'recusada']);
  expect((await noServidor()).baixada).toBe(2000);
  expect(await historicoDe()).toHaveLength(2);
});

test('app fechado antes da resposta: ao abrir, avisa só do que o servidor não tem', async () => {
  // Um localStorage simples, já que o Node não tem um.
  vi.stubGlobal('localStorage', Object.create({
    getItem(c: string) { return (this as Record<string, string>)[c] ?? null; },
    setItem(c: string, v: string) { (this as Record<string, string>)[c] = v; },
    removeItem(c: string) { delete (this as Record<string, string>)[c]; },
  }));
  const deAntes = (id: string, op: object) =>
    localStorage.setItem(`smartlist:pendente:${id}`, JSON.stringify({ id, uid: 'ana', em: 1, descricao: id, ...op }));
  await baixar(banco, l, 'ana', 1000, 'chegou');
  deAntes('baixa que chegou', { caminho: `${l}/historico/chegou`, historicoNovo: true });
  deAntes('baixa recusada', { caminho: `${l}/historico/nao-chegou`, historicoNovo: true });
  deAntes('nome aceito', { caminho: l, esperado: { nome: 'Pedido' } });
  deAntes('nome recusado', { caminho: l, esperado: { nome: 'Outro' } });
  const ops = await conferirAntigas();
  expect(ops.map((o) => [o.id, o.incerta])).toEqual([['baixa recusada', false], ['nome recusado', true]]);
});

test('renomear lista sem permissão avisa, mesmo com a lista existindo', async () => {
  enviar({ caminho: l, descricao: 'Nome da lista: Outro', esperado: { nome: 'Outro' } }, () => updateDoc(doc(banco, l), { nome: 'Outro' }));
  await vi.waitFor(() => expect(recusas).toHaveLength(1), 5000);
  await waitForPendingWrites(banco);
  expect((await getDocFromServer(doc(como('olga'), l))).get('nome')).toBe('Pedido');
});
