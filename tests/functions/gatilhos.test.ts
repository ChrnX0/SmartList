// Os gatilhos de verdade, no emulador: o teste só grava e espera, sem chamar função nenhuma.
// Ele conta toda chamada do emulador. Por isso app-e-servidor.test.ts, que também dispara gatilhos, roda antes e sozinho
// ("test:functions", no package.json): ao mesmo tempo, as chamadas dele entrariam nesta conta.
import { afterAll, beforeAll, expect, test } from 'vitest';
import { Timestamp } from '../../servidor/src/banco';
import { campoRef, comGatilhos as db, convite, item, lista, membro, novaEmpresa, type Empresa } from './apoio';

// O emulador conta tudo o que faz num canal próprio; daí sai quantas vezes cada função foi chamada.
let canal: WebSocket;
const chamadas: string[] = [];
let ultimaChamada = 0;
const registros: string[] = [];

beforeAll(async () => {
  const resposta = await fetch(`http://${process.env.FIREBASE_EMULATOR_HUB}/emulators`);
  const { logging } = await resposta.json() as { logging: { host: string; port: number } };
  canal = new WebSocket(`ws://${logging.host}:${logging.port}`);
  canal.onmessage = (m) => {
    const texto = String(m.data);
    registros.push(texto);
    const nome = /Beginning execution of \\"(?:[a-z0-9-]+-)?(ao\w+)\\"/.exec(texto)?.[1];
    if (nome) { chamadas.push(nome); ultimaChamada = Date.now(); }
  };
  await new Promise((r) => { canal.onopen = r; });
  await acordar();
}, 90_000);
afterAll(() => canal.close());

/**
 * Chama cada função uma vez antes dos testes. A primeira chamada pode demorar mais que os 4 segundos de `sossego`,
 * e a contagem começaria antes de os gatilhos da preparação chegarem.
 */
async function acordar(): Promise<void> {
  const e = await novaEmpresa(db);
  await e.gravar('listas/l1', lista());
  await e.gravar('listas/l1/itens/i1', item());
  await e.gravar('convites/ze@teste.com', convite('ze'));
  await e.gravar('listas/l1/historico/h1', { tipo: 'edicao' });
  const todas = ['aoCriarHistorico', 'aoMudarAcessoMembro', 'aoMudarAcessoEspaco', 'aoMudarAcessoLista', 'aoMudarItem', 'aoMudarConvite'];
  const inicio = Date.now();
  while (!todas.every((nome) => chamadas.includes(nome))) {
    if (Date.now() - inicio > 60_000) throw new Error('Nem todas as funções foram chamadas');
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** Espera os gatilhos pararem: 4 segundos sem nenhuma chamada nova. Se girassem sem fim, isto estouraria o tempo. */
async function sossego(limite = 60_000): Promise<void> {
  const inicio = Date.now();
  ultimaChamada = inicio;
  while (Date.now() - ultimaChamada < 4_000) {
    if (Date.now() - inicio > limite) throw new Error('As funções não param de ser chamadas');
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** Roda a ação e devolve quantas chamadas de cada função ela causou, até tudo sossegar. */
async function contar(acao: () => Promise<unknown>): Promise<Record<string, number>> {
  await sossego();
  const inicio = chamadas.length;
  await acao();
  await sossego();
  const conta: Record<string, number> = {};
  for (const nome of chamadas.slice(inicio)) conta[nome] = (conta[nome] ?? 0) + 1;
  return conta;
}

const baixar = (e: Empresa, i: string, baixada: number) =>
  e.mudar(`listas/l1/itens/${i}`, { baixada, ultimo: { id: `h${baixada}`, tipo: 'baixa', uid: 'ana', em: Timestamp.now() } });

test('baixa parcial chama uma vez; a que conclui, duas no item e uma na lista; e param', async () => {
  const e = await novaEmpresa(db);
  await e.gravar('listas/l1', lista());
  await e.gravar('listas/l1/itens/i1', item());
  expect(await contar(() => baixar(e, 'i1', 1000))).toEqual({ aoMudarItem: 1 });
  expect(await contar(() => baixar(e, 'i1', 6000))).toEqual({ aoMudarItem: 2, aoMudarAcessoLista: 1 });
  expect((await e.ler('listas/l1/itens/i1')).concluidoEm).toBeInstanceOf(Timestamp);
  expect((await e.ler('listas/l1')).concluidaEm).toBeInstanceOf(Timestamp);
}, 120_000);

test('liberar e retirar o espaço chega às listas e ao destino da referência, sem girar', async () => {
  const e = await novaEmpresa(db);
  await e.gravar('listas/produtos', lista({ espacoId: 's2' }));
  for (const l of ['l1', 'l2', 'l3']) await e.gravar(`listas/${l}`, lista({ campos: [campoRef('produtos')] }));
  // Espaço uma vez, cada lista uma vez pela gravação do servidor, e Produtos uma vez.
  const uma = { aoMudarAcessoEspaco: 1, aoMudarAcessoLista: 4 };
  expect(await contar(() => e.mudar('espacos/s1', { papeis: { bia: 'baixa' } }))).toEqual(uma);
  expect(await e.ler('listas/l2')).toMatchObject({ papeisEspaco: { bia: 'baixa' }, leitores: ['bia'] });
  expect((await e.ler('listas/produtos')).leitoresRef).toEqual(['bia']);
  expect(await contar(() => e.mudar('espacos/s1', { papeis: {} }))).toEqual(uma);
  expect((await e.ler('listas/l2')).leitores).toEqual([]);
  expect((await e.ler('listas/produtos')).leitoresRef).toEqual([]);
  // Renomear não refaz nada.
  expect(await contar(() => e.mudar('espacos/s1', { nome: 'Outro' }))).toEqual({ aoMudarAcessoEspaco: 1 });
}, 180_000);

test('referência proibida é apagada pelo gatilho, e a edição da organizadora não a revive', async () => {
  const e = await novaEmpresa(db);
  await e.gravar('listas/secreta', lista());
  const doCaio = lista({ papeis: { caio: 'editor' }, leitores: ['caio'], criadoPor: 'caio', estruturaPor: 'caio', campos: [campoRef('secreta')] });
  // As duas gravações seguidas: a dela pode chegar antes de o servidor olhar a dele.
  await contar(async () => { await e.gravar('listas/c1', doCaio); await e.mudar('listas/c1', { estruturaPor: 'olga', nome: 'Outro' }); });
  expect((await e.ler('listas/c1')).campos[0]).toEqual({ id: 'produto', nome: 'Produto', tipo: 'referencia', removido: true });
  expect((await e.ler('listas/secreta')).leitoresRef).toEqual([]);
}, 120_000);

test('entrar pelo convite e sair da empresa; nenhum registro traz nome ou e-mail', async () => {
  const e = await novaEmpresa(db);
  await e.gravar('listas/l1', lista());
  await contar(async () => {
    await e.gravar('convites/nina@teste.com', convite('nina', { papeisEspaco: { s1: 'editor' }, papeisLista: { l1: 'leitor' } }));
    await e.gravar('membros/nina', membro('nina', { nome: 'Nina Particular' }));
  });
  expect(await e.ler('listas/l1')).toMatchObject({ papeis: { nina: 'leitor' }, papeisEspaco: { nina: 'editor' }, leitores: ['nina'] });
  expect(await e.existe('convites/nina@teste.com')).toBe(false);
  await contar(() => db.doc(`${e.caminho}/membros/nina`).delete());
  expect(await e.ler('listas/l1')).toMatchObject({ papeis: {}, papeisEspaco: {}, leitores: [] });
  expect((await e.ler('espacos/s1')).papeis).toEqual({});
  expect(registros.length).toBeGreaterThan(0);
  expect(registros.filter((r) => /@teste\.com|Particular|Falhou/.test(r))).toEqual([]);
}, 180_000);

test('convite para quem já entrou soma os papéis e para; o de organizador fica, vazio', async () => {
  const e = await novaEmpresa(db);
  await e.gravar('listas/l1', lista({ papeis: { bia: 'leitor' }, leitores: ['bia'] }));
  await e.gravar('listas/l2', lista({ espacoId: 's2', papeis: { bia: 'editor' }, leitores: ['bia'] }));
  // Convite: criado e apagado. As listas: uma pela soma, outra pelo recálculo, se houver.
  const conta = await contar(() => e.gravar('convites/bia@teste.com', convite('bia', { papeisLista: { l1: 'baixa', l2: 'leitor' } })));
  expect(conta.aoMudarConvite).toBe(2);
  expect((await e.ler('listas/l1')).papeis).toEqual({ bia: 'baixa' });
  expect((await e.ler('listas/l2')).papeis).toEqual({ bia: 'editor' });
  expect(await e.existe('convites/bia@teste.com')).toBe(false);

  const outra = await contar(() => e.gravar('convites/bia@teste.com', convite('bia', { organizador: true, papeisEspaco: { s1: 'editor' } })));
  expect(outra.aoMudarConvite).toBe(2);
  expect(await e.ler('convites/bia@teste.com')).toEqual(convite('bia', { organizador: true }));
  expect(await e.ler('listas/l1')).toMatchObject({ papeis: { bia: 'baixa' }, papeisEspaco: { bia: 'editor' } });
  expect(registros.filter((r) => /@teste\.com|Falhou/.test(r))).toEqual([]);
}, 180_000);

test('tirar e devolver o papel no destino, ou virar organizador: a referência para e volta sozinha', async () => {
  const e = await novaEmpresa(db);
  await e.gravar('listas/produtos', lista({ papeis: { caio: 'leitor' }, leitores: ['caio'] }));
  await e.gravar('listas/c1', lista({ papeis: { caio: 'editor' }, leitores: ['caio'], criadoPor: 'caio', estruturaPor: 'caio', campos: [campoRef('produtos')] }));
  await sossego();
  const conferir = async (acao: () => Promise<unknown>, leitoresRef: string[]) => {
    await contar(acao);
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual(leitoresRef);
    expect((await e.ler('listas/c1')).campos).toEqual([campoRef('produtos')]);
  };
  await conferir(() => e.mudar('listas/produtos', { papeis: {}, leitores: [] }), []);
  await conferir(() => e.mudar('espacos/s1', { papeis: { caio: 'leitor' } }), ['caio']);
  await conferir(() => e.mudar('espacos/s1', { papeis: {} }), []);
  await conferir(() => e.mudar('membros/caio', { organizador: true }), ['caio']);
  await conferir(() => e.mudar('membros/caio', { organizador: false }), []);
}, 240_000);

test('Otto mexe no campo da Carla e é rebaixado; o papel dela em Produtos passa a decidir, sem girar', async () => {
  const e = await novaEmpresa(db);
  await e.gravar('membros/otto', membro('otto', { organizador: true }));
  await e.gravar('listas/produtos', lista({ papeis: { caio: 'leitor' }, leitores: ['caio'] }));
  await e.gravar('listas/c1', lista({ papeis: { caio: 'editor' }, leitores: ['caio'], criadoPor: 'caio', estruturaPor: 'caio', campos: [campoRef('produtos')] }));
  const RENOMEADO = campoRef('produtos', 'produto', { nome: 'Sabor' });
  const conferir = async (acao: () => Promise<unknown>, leitoresRef: string[]) => {
    await contar(acao);
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual(leitoresRef);
    expect((await e.ler('listas/c1')).campos).toEqual([RENOMEADO]);
  };
  // No mesmo lote: quando o servidor olha, ele já não organiza.
  await conferir(() => {
    const lote = db.batch();
    lote.update(db.doc(`${e.caminho}/listas/c1`), { campos: [RENOMEADO], estruturaPor: 'otto' });
    lote.update(db.doc(`${e.caminho}/membros/otto`), { organizador: false });
    return lote.commit();
  }, ['caio']);
  await conferir(() => e.mudar('listas/produtos', { papeis: {}, leitores: [] }), []);
  await conferir(() => e.mudar('espacos/s1', { papeis: { caio: 'leitor' } }), ['caio']);
  await conferir(() => e.mudar('espacos/s1', { papeis: {} }), []);
  await conferir(() => e.mudar('membros/caio', { organizador: true }), ['caio']);
  await conferir(() => e.mudar('membros/caio', { organizador: false }), []);
}, 240_000);

// No emulador, o servidor só anota o que mandaria ao Google: ver servidor/src/index.ts.
test('baixa nova avisa uma vez quem tem acesso; mexer no registro depois não avisa; nada pessoal vai para o registro de erros', async () => {
  const e = await novaEmpresa(db);
  await e.gravar('listas/l1', lista({ papeis: { ana: 'editor', bia: 'editor' }, leitores: ['ana', 'bia'], campos: [{ id: 'p', nome: 'Produto', tipo: 'texto' }] }));
  await e.gravar('listas/l1/itens/i1', item({ valores: { p: 'Morango Particular' } }));
  for (const uid of ['ana', 'bia']) await e.gravar(`membros/${uid}/aparelhos/${e.id}-${uid}`, { atualizadoEm: Timestamp.now() });
  const inicio = registros.length;
  const historico = { itemId: 'i1', tipo: 'baixa', quantidade: 2000, alvo: null, mudancas: null, uid: 'ana', em: Timestamp.now(), registradoEm: Timestamp.now(), silencioso: false };
  expect(await contar(() => e.gravar('listas/l1/historico/h1', historico))).toEqual({ aoCriarHistorico: 1 });
  const anotados = () => registros.slice(inicio).filter((r) => r.includes('Aviso imitado') && r.includes(e.id));
  expect(anotados().join()).toContain(`${e.id}-bia`);
  expect(anotados().join()).not.toContain(`${e.id}-ana`);
  expect(await contar(() => e.mudar('listas/l1/historico/h1', { quantidade: 1 }))).toEqual({});
  expect(registros.slice(inicio).filter((r) => /@teste\.com|Particular|Falhou/.test(r))).toEqual([]);
}, 120_000);
