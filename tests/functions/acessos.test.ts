import { describe, expect, test, vi } from 'vitest';
import { aplicarConvite, avisoDeLista, conferirAssinadasPor, conferirAssinantes, limparMembro, recalcularEspaco, recalcularLista, somarConvite } from '../../servidor/src/acessos';
import { FieldValue } from '../../servidor/src/banco';
import { versoesQueValem as noServidor } from '../../servidor/src/conferir';
import { versoesQueValem as noApp } from '../../src/dominio/estrutura';
import type { Campo } from '../../src/dominio/tipos';
import { campoRef, comFalha, comPausa, convite, direto as db, espaco, gravadoEm, lista, membro, novaEmpresa, type Empresa } from './apoio';

const recalcular = (e: Empresa, ...listas: string[]) => listas.reduce((antes, l) => antes.then(() => recalcularLista(db, e.id, l)), Promise.resolve());

// Alguns testes refazem muitas contas: em máquina ocupada, os 5 s de costume não bastam.
vi.setConfig({ testTimeout: 60_000 });

describe('acesso pelo espaço', () => {
  test('espaço liberado para Bia: todas as listas dele, e só as dele', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/l1', lista({ papeis: { ana: 'editor' }, leitores: ['ana'] }));
    await e.gravar('listas/l2', lista());
    await e.gravar('listas/outra', lista({ espacoId: 's2' }));
    await e.mudar('espacos/s1', { papeis: { bia: 'baixa' } });
    await recalcularEspaco(db, e.id, 's1');
    expect(await e.ler('listas/l1')).toMatchObject({ papeisEspaco: { bia: 'baixa' }, leitores: ['ana', 'bia'], papeis: { ana: 'editor' } });
    expect(await e.ler('listas/l2')).toMatchObject({ papeisEspaco: { bia: 'baixa' }, leitores: ['bia'] });
    expect(await e.ler('listas/outra')).toMatchObject({ papeisEspaco: {}, leitores: [] });
  });

  test('lista nova no espaço, ou que mudou para ele, também', async () => {
    const e = await novaEmpresa(db);
    await e.mudar('espacos/s1', { papeis: { bia: 'leitor' } });
    await e.gravar('listas/nova', lista());
    await recalcular(e, 'nova');
    expect(await e.ler('listas/nova')).toMatchObject({ papeisEspaco: { bia: 'leitor' }, leitores: ['bia'] });
    await e.gravar('espacos/s2', espaco());
    await e.mudar('listas/nova', { espacoId: 's2' });
    await recalcular(e, 'nova');
    expect(await e.ler('listas/nova')).toMatchObject({ papeisEspaco: {}, leitores: [] });
  });

  test('retirar do espaço desfaz, mas preserva o acesso direto', async () => {
    const e = await novaEmpresa(db);
    await e.mudar('espacos/s1', { papeis: { bia: 'editor', ana: 'editor' } });
    await e.gravar('listas/l1', lista({ papeis: { bia: 'leitor' }, leitores: ['bia'] }));
    await recalcular(e, 'l1');
    await e.mudar('espacos/s1', { papeis: {} });
    await recalcularEspaco(db, e.id, 's1');
    expect(await e.ler('listas/l1')).toMatchObject({ papeis: { bia: 'leitor' }, papeisEspaco: {}, leitores: ['bia'] });
  });

  test('organizador não entra em leitores só por ser organizador', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/l1', lista({ papeis: { ana: 'editor' } }));
    await recalcular(e, 'l1');
    expect((await e.ler('listas/l1')).leitores).toEqual(['ana']);
  });

  test('nome em leitores sem papel nenhum não vale', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/l1', lista({ papeis: { ana: 'editor' }, leitores: ['ana', 'bia'] }));
    await recalcular(e, 'l1');
    expect((await e.ler('listas/l1')).leitores).toEqual(['ana']);
  });

  test('repetir não grava de novo', async () => {
    const e = await novaEmpresa(db);
    await e.mudar('espacos/s1', { papeis: { bia: 'editor' } });
    await e.gravar('listas/produtos', lista());
    await e.gravar('listas/l1', lista({ campos: [campoRef('produtos')], referencias: ['produtos'] }));
    await recalcular(e, 'l1', 'produtos');
    const docs = ['listas/l1', 'listas/produtos', 'listas/l1/servidor/referencias', 'listas/produtos/servidor/leitoresRef', 'espacos/s1'];
    const horas = () => Promise.all(docs.map((c) => gravadoEm(db, `${e.caminho}/${c}`)));
    const antes = await horas();
    await recalcular(e, 'l1', 'produtos');
    await recalcularEspaco(db, e.id, 's1');
    expect(await horas()).toEqual(antes);
  });

  test('uma lista com falha não impede as outras, e repetir termina o serviço', async () => {
    const e = await novaEmpresa(db);
    for (const l of ['l1', 'l2', 'l3']) await e.gravar(`listas/${l}`, lista());
    await e.mudar('espacos/s1', { papeis: { bia: 'editor' } });
    const prontas = async () => (await Promise.all(['l1', 'l2', 'l3'].map(async (l) => (await e.ler(`listas/${l}`)).leitores.length))).reduce((a, b) => a + b);
    // A primeira transação confere o espaço; a terceira é a segunda lista.
    await expect(recalcularEspaco(comFalha(db, 3), e.id, 's1')).rejects.toThrow();
    expect(await prontas()).toBe(2);
    await recalcularEspaco(db, e.id, 's1');
    expect(await prontas()).toBe(3);
  });
});

describe('referências', () => {
  const secreta = () => lista({ nome: 'Secreta' });
  /** Caio cria uma lista só dele, como as regras deixam, com os campos que quiser. */
  const doCaio = (campos: unknown[], mais = {}) => lista({ papeis: { caio: 'editor' }, leitores: ['caio'], criadoPor: 'caio', estruturaPor: 'caio', campos, ...mais });
  const apagada = { id: 'produto', nome: 'Produto', tipo: 'referencia', removido: true };

  test('leitores do Pedido entram em leitoresRef de Produtos e saem com a referência', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/produtos', lista({ papeis: { bia: 'leitor' } }));
    await e.gravar('listas/pedido', lista({ papeis: { ana: 'editor' }, campos: [campoRef('produtos')] }));
    await e.gravar('listas/pedido2', lista({ papeis: { ana: 'leitor', caio: 'leitor' }, campos: [campoRef('produtos')] }));
    await recalcular(e, 'produtos', 'pedido', 'pedido2');
    expect(await e.ler('listas/produtos')).toMatchObject({ leitores: ['bia'], leitoresRef: ['ana', 'caio'] });
    expect((await e.ler('listas/pedido')).referencias).toEqual(['produtos']);

    await e.mudar('listas/pedido2', { campos: [] });
    await recalcular(e, 'pedido2');
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual(['ana']);
    await e.mudar('listas/pedido', { campos: [campoRef('produtos', 'produto', { removido: true })] });
    await recalcular(e, 'pedido');
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual([]);
    expect(await e.ler('listas/pedido')).toMatchObject({ referencias: [], campos: [{ listaRef: 'produtos', removido: true }] });
  });

  test('quem perde o Pedido perde Produtos junto', async () => {
    const e = await novaEmpresa(db);
    await e.mudar('espacos/s1', { papeis: { ana: 'editor' } });
    await e.gravar('listas/produtos', lista({ espacoId: 's2' }));
    await e.gravar('listas/pedido', lista({ campos: [campoRef('produtos')] }));
    await recalcular(e, 'pedido');
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual(['ana']);
    await e.mudar('espacos/s1', { papeis: {} });
    await recalcularEspaco(db, e.id, 's1');
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual([]);
  });

  test('lista que muda de espaço: quem só entrava pelo antigo perde, também a origem puxada; quem está no novo ganha; papel direto fica', async () => {
    const e = await novaEmpresa(db);
    await e.mudar('espacos/s1', { papeis: { bia: 'editor' } });
    await e.gravar('espacos/s2', espaco({ papeis: { caio: 'leitor' } }));
    await e.gravar('listas/produtos', lista({ espacoId: 's3' }));
    await e.gravar('listas/pedido', lista({ papeis: { ana: 'editor' }, campos: [campoRef('produtos')] }));
    await recalcular(e, 'pedido');
    expect(await e.ler('listas/pedido')).toMatchObject({ papeisEspaco: { bia: 'editor' }, leitores: ['ana', 'bia'] });
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual(['ana', 'bia']);

    const antes = await e.ler('listas/pedido');
    await e.mudar('listas/pedido', { espacoId: 's2' });
    expect(avisoDeLista(antes, await e.ler('listas/pedido'))).toBe('recalcular');
    await recalcular(e, 'pedido');
    expect(await e.ler('listas/pedido')).toMatchObject({ papeis: { ana: 'editor' }, papeisEspaco: { caio: 'leitor' }, leitores: ['ana', 'caio'], referencias: ['produtos'] });
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual(['ana', 'caio']);
  });

  test('assinatura emprestada: a referência proibida é apagada e a edição da organizadora não a revive', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/secreta', secreta());
    await e.gravar('listas/c1', doCaio([campoRef('secreta')], { referencias: ['secreta'] }));
    await recalcular(e, 'c1');
    expect(await e.ler('listas/c1')).toMatchObject({ referencias: [], leitores: ['caio'] });
    expect((await e.ler('listas/c1')).campos).toEqual([apagada]);
    expect(await e.ler('listas/c1/servidor/referencias')).toMatchObject({ bloqueados: ['produto'] });

    const { campos } = await e.ler('listas/c1');
    await e.mudar('listas/c1', { campos: [...campos, { id: 'cor', nome: 'Cor', tipo: 'texto' }], estruturaPor: 'olga' });
    await recalcular(e, 'c1');
    expect((await e.ler('listas/secreta')).leitoresRef).toEqual([]);
    // Cópia antiga, de um aparelho da organizadora que estava sem internet.
    await e.mudar('listas/c1', { campos: [campoRef('secreta')], referencias: ['secreta'], estruturaPor: 'olga' });
    await recalcular(e, 'c1');
    expect((await e.ler('listas/c1')).campos).toEqual([apagada]);
    expect((await e.ler('listas/secreta')).leitoresRef).toEqual([]);
    // Campo novo, feito por ela, vale.
    await e.mudar('listas/c1', { campos: [apagada, campoRef('secreta', 'outro')], estruturaPor: 'olga' });
    await recalcular(e, 'c1');
    expect((await e.ler('listas/secreta')).leitoresRef).toEqual(['caio']);
  });

  test('o servidor mudou a versão que o aparelho conhecia: a do aparelho vale, sem reviver a ligação, e a ordem fica', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/secreta', secreta());
    await e.gravar('listas/c1', doCaio([campoRef('secreta', 'produto', { ordem: 2.5 })]));
    await recalcular(e, 'c1');
    const [limpo] = (await e.ler('listas/c1')).campos;
    expect(limpo).toEqual({ ...apagada, ordem: 2.5 });
    // O aparelho tira a versão que conhecia, que não está mais lá, e põe a dele.
    await e.mudar('listas/c1', { campos: [limpo, campoRef('secreta', 'produto', { nome: 'Sabor', ordem: 7 })], estruturaPor: 'olga' });
    await recalcular(e, 'c1');
    expect(await e.ler('listas/c1')).toMatchObject({ referencias: [], campos: [{ ...apagada, nome: 'Sabor', ordem: 7 }] });
    expect((await e.ler('listas/secreta')).leitoresRef).toEqual([]);
  });

  test('a organizadora assinou antes de o servidor ver a versão do Caio: o aviso da versão dele ainda apaga', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/secreta', secreta());
    const versaoDoCaio = doCaio([campoRef('secreta')]);
    await e.gravar('listas/c1', { ...versaoDoCaio, estruturaPor: 'olga' });
    // Os avisos chegam fora de ordem: primeiro o da edição dela, depois o da criação.
    await recalcular(e, 'c1');
    await recalcularLista(db, e.id, 'c1', versaoDoCaio);
    expect((await e.ler('listas/secreta')).leitoresRef).toEqual([]);
    expect((await e.ler('listas/c1')).campos).toEqual([apagada]);
  });

  test('referência proibida só no campo, com referencias vazio, também é apagada', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/secreta', secreta());
    await e.gravar('listas/c1', doCaio([campoRef('secreta')]));
    await recalcular(e, 'c1');
    expect((await e.ler('listas/c1')).campos).toEqual([apagada]);
  });

  test('referencias sem campo correspondente não vale e é refeita', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/secreta', secreta());
    await e.gravar('listas/c1', doCaio([], { referencias: ['secreta'] }));
    await recalcular(e, 'c1', 'secreta');
    expect((await e.ler('listas/c1')).referencias).toEqual([]);
    expect((await e.ler('listas/secreta')).leitoresRef).toEqual([]);
  });

  test('quem só está em leitoresRef não justifica a própria referência', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/secreta', lista({ leitoresRef: ['caio'] }));
    await e.gravar('listas/c1', doCaio([campoRef('secreta')]));
    await recalcular(e, 'c1', 'secreta');
    expect((await e.ler('listas/c1')).campos).toEqual([apagada]);
    expect((await e.ler('listas/secreta')).leitoresRef).toEqual([]);
  });

  test('quem lê o destino pode referenciar; tirar o papel suspende na hora e devolver restaura o campo', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/produtos', lista({ papeis: { caio: 'leitor' } }));
    await e.gravar('listas/c1', doCaio([campoRef('produtos')]));
    await recalcular(e, 'c1');
    expect(await e.ler('listas/produtos')).toMatchObject({ leitoresRef: ['caio'] });
    await e.mudar('listas/produtos', { papeis: {}, leitores: [] });
    await recalcular(e, 'produtos');
    // Suspensa: ninguém lê por ela, mas o campo continua lá.
    expect(await e.ler('listas/produtos')).toMatchObject({ leitores: [], leitoresRef: [] });
    expect(await e.ler('listas/c1')).toMatchObject({ referencias: [], campos: [campoRef('produtos')] });
    expect(await e.ler('listas/c1/servidor/referencias')).toMatchObject({ bloqueados: [], alvos: [], aprovadas: [{ por: 'caio', estado: 'suspensa' }] });
    // Devolver pelo espaço vale igual.
    await e.mudar('espacos/s1', { papeis: { caio: 'leitor' } });
    await recalcularEspaco(db, e.id, 's1');
    expect(await e.ler('listas/c1')).toMatchObject({ referencias: ['produtos'], campos: [campoRef('produtos')] });
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual(['caio']);
  });

  test('referência suspensa não volta com a assinatura da organizadora; um campo novo dela vale', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/produtos', lista({ papeis: { caio: 'leitor' } }));
    await e.gravar('listas/c1', doCaio([campoRef('produtos')]));
    await recalcular(e, 'c1');
    // Ela assinar enquanto valia também não troca de quem a referência depende.
    await e.mudar('listas/c1', { estruturaPor: 'olga' });
    await recalcular(e, 'c1');
    await e.mudar('listas/produtos', { papeis: {}, leitores: [] });
    await recalcular(e, 'produtos', 'c1');
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual([]);
    await e.mudar('listas/c1', { campos: [campoRef('produtos'), { id: 'cor', nome: 'Cor', tipo: 'texto' }], referencias: ['produtos'], estruturaPor: 'olga' });
    await recalcular(e, 'c1', 'produtos');
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual([]);
    expect(await e.ler('listas/c1')).toMatchObject({ referencias: [], campos: [campoRef('produtos'), { id: 'cor' }] });
    await e.mudar('listas/c1', { campos: [campoRef('produtos', 'novo')], estruturaPor: 'olga' });
    await recalcular(e, 'c1');
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual(['caio']);
  });

  test('virar organizador devolve a leitura, e deixar de ser tira de novo', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/produtos', lista({ papeis: { caio: 'leitor' } }));
    await e.gravar('listas/c1', doCaio([campoRef('produtos')]));
    await recalcular(e, 'c1');
    await e.mudar('listas/produtos', { papeis: {}, leitores: [] });
    await recalcular(e, 'produtos');
    for (const [organizador, leitoresRef] of [[true, ['caio']], [false, []]] as const) {
      await e.mudar('membros/caio', { organizador });
      await conferirAssinadasPor(db, e.id, 'caio');
      expect((await e.ler('listas/produtos')).leitoresRef).toEqual(leitoresRef);
    }
  });

  test('dar leitor a mais uma pessoa não recalcula os pedidos; só mexe nos de quem perdeu', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/produtos', lista({ papeis: { caio: 'leitor', bia: 'leitor' } }));
    for (const [l, uid] of [['c1', 'caio'], ['c2', 'caio'], ['b1', 'bia']] as const) {
      await e.gravar(`listas/${l}`, lista({ papeis: { [uid]: 'editor' }, criadoPor: uid, estruturaPor: uid, campos: [campoRef('produtos')] }));
    }
    await recalcular(e, 'c1', 'c2', 'b1');
    const contas = () => { let n = 0; return { banco: new Proxy(db, { get(alvo, nome) {
      if (nome === 'runTransaction') n++;
      const v = Reflect.get(alvo, nome, alvo) as unknown;
      return typeof v === 'function' ? v.bind(alvo) : v;
    } }), total: () => n }; };
    await e.mudar('listas/produtos', { papeis: { caio: 'leitor', bia: 'leitor', ana: 'leitor' } });
    const ganho = contas();
    await recalcularLista(ganho.banco, e.id, 'produtos');
    expect(ganho.total()).toBe(1); // só a própria lista Produtos
    await e.mudar('listas/produtos', { papeis: { caio: 'leitor', ana: 'leitor' } });
    const perda = contas();
    await recalcularLista(perda.banco, e.id, 'produtos');
    expect(perda.total()).toBe(2); // Produtos e o pedido da Bia
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual(['caio']);
  });

  test('um pedido com falha não segura os outros, e repetir faz só o que faltou', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/produtos', lista({ papeis: { caio: 'leitor' } }));
    const nomes = ['c1', 'c2', 'c3'];
    for (const l of nomes) await e.gravar(`listas/${l}`, doCaio([campoRef('produtos')]));
    await recalcular(e, ...nomes);
    await e.mudar('listas/produtos', { papeis: {}, leitores: [] });
    // A primeira transação é a de Produtos; a terceira, o segundo pedido.
    await expect(recalcularLista(comFalha(db, 3), e.id, 'produtos')).rejects.toThrow();
    const ligados = async () => (await Promise.all(nomes.map((l) => e.ler(`listas/${l}`)))).filter((l) => l.referencias.length > 0).length;
    expect(await ligados()).toBe(1);
    await expect(conferirAssinantes(comFalha(db, 2), e.id, 'produtos')).resolves.toBeUndefined(); // sobrou um só
    expect(await ligados()).toBe(0);
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual([]);
  });

  test('a organizadora sair da empresa não apaga as referências que ela fez', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/produtos', lista());
    await e.gravar('listas/pedido', lista({ papeis: { ana: 'editor', olga: 'editor' }, campos: [campoRef('produtos')] }));
    await recalcular(e, 'pedido');
    await db.doc(`${e.caminho}/membros/olga`).delete();
    await limparMembro(db, e.id, 'olga');
    expect(await e.ler('listas/pedido')).toMatchObject({ leitores: ['ana'], papeis: { ana: 'editor' }, campos: [{ listaRef: 'produtos' }] });
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual(['ana']);
  });

  test('lista que referencia a si mesma ou outra que não existe não quebra nem dá acesso', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/l1', lista({ papeis: { ana: 'editor' }, campos: [campoRef('l1', 'eu'), campoRef('sumida', 'nada')] }));
    await recalcular(e, 'l1');
    expect(await e.ler('listas/l1')).toMatchObject({ leitores: ['ana'], leitoresRef: [], referencias: ['l1'] });
    expect((await e.ler('listas/l1')).campos[1]).toEqual({ id: 'nada', nome: 'Produto', tipo: 'referencia', removido: true });
  });
});

/** Duas gravações feitas sem uma saber da outra deixam o mesmo campo em duas versões: vale a última. */
describe('duas versões do mesmo campo', () => {
  const velha = campoRef('produtos', 'r', { nome: 'Item', ordem: 0 });
  const removida = campoRef('produtos', 'r', { ordem: 0, removido: true });
  const outro = { id: 'x', nome: 'Loja', tipo: 'texto', ordem: 1 };
  async function pedido(campos: unknown[], referencias: string[] = []) {
    const e = await novaEmpresa(db);
    await e.gravar('listas/produtos', lista({ nome: 'Produtos' }));
    await e.gravar('listas/pedido', lista({ papeis: { bia: 'leitor' }, campos: [velha], referencias: ['produtos'] }));
    await recalcular(e, 'pedido');
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual(['bia']);
    await e.mudar('listas/pedido', { campos, referencias });
    return e;
  }
  const leitoresRef = async (e: Empresa) => (await e.ler('listas/produtos')).leitoresRef;

  test('renomeado por Otto e removido por Olga: ninguém mais lê Produtos, nem quem entrar depois', async () => {
    const e = await pedido([velha, outro, removida]);
    await recalcular(e, 'pedido');
    expect(await e.ler('listas/pedido')).toMatchObject({ referencias: [], campos: [removida, outro] });
    expect(await leitoresRef(e)).toEqual([]);
    expect(await e.ler('listas/produtos/servidor/leitoresRef')).toMatchObject({ contagem: {} });
    await e.mudar('listas/pedido', { papeis: { bia: 'leitor', caio: 'leitor' } });
    await recalcular(e, 'pedido');
    expect((await e.ler('listas/pedido')).leitores).toEqual(['bia', 'caio']);
    expect(await leitoresRef(e)).toEqual([]);
  });

  test('na ordem inversa vale a versão ativa: a leitura fica, e sobra só ela', async () => {
    const e = await pedido([removida, velha], ['produtos']);
    await recalcular(e, 'pedido');
    expect(await e.ler('listas/pedido')).toMatchObject({ referencias: ['produtos'], campos: [velha] });
    expect(await leitoresRef(e)).toEqual(['bia']);
    const hora = () => gravadoEm(db, `${e.caminho}/listas/pedido`);
    const antes = await hora();
    await recalcular(e, 'pedido');
    expect(await hora()).toEqual(antes);
  });

  test('o campo volta, idêntico ao que era, enquanto o servidor limpa: a volta não se perde', async () => {
    const e = await pedido([velha, removida]);
    const { pausado, leu, soltar } = comPausa(db);
    const limpeza = recalcularLista(pausado, e.id, 'pedido');
    await leu; // vai gravar só a removida
    // Como o app grava: tira as versões que conhece e põe a dele no fim, no mesmo lote.
    const alvo = db.doc(`${e.caminho}/listas/pedido`);
    const lote = db.batch();
    lote.update(alvo, { campos: FieldValue.arrayRemove(velha, removida), estruturaPor: 'olga' });
    lote.update(alvo, { campos: FieldValue.arrayUnion(velha), estruturaPor: 'olga' });
    const volta = lote.commit().then(() => recalcularLista(db, e.id, 'pedido'));
    await new Promise((r) => setTimeout(r, 300));
    soltar();
    await Promise.all([limpeza, volta]);
    expect(await e.ler('listas/pedido')).toMatchObject({ referencias: ['produtos'], campos: [velha] });
    expect(await leitoresRef(e)).toEqual(['bia']);
  }, 60_000);

  test('gravação da fila de um aparelho que só conhecia a versão apagada: vale a dele, e sobra uma só', async () => {
    const e = await pedido([velha, removida]);
    await recalcular(e, 'pedido');
    const daFila = { ...velha, nome: 'Sabor' };
    const alvo = db.doc(`${e.caminho}/listas/pedido`);
    await alvo.update({ campos: FieldValue.arrayRemove(velha), estruturaPor: 'olga' }); // não está mais lá
    await alvo.update({ campos: FieldValue.arrayUnion({ ...daFila, removido: true }), estruturaPor: 'olga' });
    await recalcular(e, 'pedido');
    expect((await e.ler('listas/pedido')).campos).toEqual([{ ...daFila, removido: true }]);
    expect(await leitoresRef(e)).toEqual([]);
    await alvo.update({ campos: FieldValue.arrayUnion(daFila), estruturaPor: 'olga' });
    await recalcular(e, 'pedido');
    expect((await e.ler('listas/pedido')).campos).toEqual([daFila]);
    expect(await leitoresRef(e)).toEqual(['bia']);
  });

  test('o bloqueio olha também a versão que perdeu, e continua depois que ela some', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/secreta', lista());
    const inocente = { id: 'produto', nome: 'Produto', tipo: 'texto', ordem: 0 };
    await e.gravar('listas/c1', lista({ papeis: { caio: 'editor' }, criadoPor: 'caio', estruturaPor: 'caio', campos: [campoRef('secreta'), inocente] }));
    await recalcular(e, 'c1');
    expect((await e.ler('listas/c1')).campos).toEqual([inocente]);
    expect(await e.ler('listas/c1/servidor/referencias')).toMatchObject({ bloqueados: ['produto'] });
    await e.mudar('listas/c1', { campos: [inocente, campoRef('secreta')], estruturaPor: 'olga' });
    await recalcular(e, 'c1');
    expect(await e.ler('listas/c1')).toMatchObject({ referencias: [], campos: [{ id: 'produto', nome: 'Produto', tipo: 'referencia', removido: true }] });
    expect((await e.ler('listas/secreta')).leitoresRef).toEqual([]);
  });

  test('o que não é mapa ou não tem id de texto fica como está, mesmo repetido', async () => {
    const estranhos = [null, 7, 7, 'x', {}, {}, { id: 7, nome: 'a' }, { id: 7, nome: 'b' }, { id: '', nome: 'a' }, { id: '', nome: 'b' }];
    const e = await pedido([velha, ...estranhos, removida]);
    await recalcular(e, 'pedido');
    expect((await e.ler('listas/pedido')).campos).toEqual([removida, ...estranhos]);
  });

  test('o app e o servidor escolhem a mesma versão', () => {
    const [a, b, c] = ['a', 'b', 'c'].map((id) => (nome: string, mais: Partial<Campo> = {}): Campo => ({ id, nome, tipo: 'texto', ...mais }));
    const exemplos: Campo[][] = [
      [], [a!('1')], [a!('1'), a!('2')], [a!('1'), b!('1'), a!('2')], [b!('1'), a!('1', { removido: true }), a!('2'), b!('2', { removido: true })],
      [a!('1', { ordem: 9 }), a!('2')], [a!('1'), b!('1'), c!('1'), b!('2'), a!('2'), b!('3')], [velha as Campo, removida as Campo], [removida as Campo, velha as Campo],
    ];
    for (const campos of exemplos) expect(noServidor(campos), JSON.stringify(campos)).toEqual(noApp(campos));
    expect(noServidor(exemplos[6]!)).toEqual([a!('2'), b!('3'), c!('1')]);
  });
});

describe('dados estranhos', () => {
  test('nunca dão acesso nem derrubam a função', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/secreta', lista());
    const estranhos = [null, 7, 'x', [], {}, { id: 7, listaRef: 'secreta', tipo: 'referencia' }, campoRef(7, 'a'), campoRef({ x: 1 }, 'b'),
      campoRef('../l1', 'c'), campoRef('secreta/itens/i1', 'd'), campoRef('.', 'f'), campoRef('__x__', 'g'), campoRef('', 'h'), campoRef(null, 'i')];
    await e.gravar('listas/c1', lista({
      criadoPor: 'caio', estruturaPor: 'caio', campos: estranhos.filter((c) => !Array.isArray(c)), referencias: [1, null, 'secreta'],
      papeis: { caio: 'editor', ana: 'dono', bia: 7, 'a/b': 'editor' }, leitores: [1, { x: 1 }, 'ana'], duplicadaDe: 'a/b',
    }));
    await recalcular(e, 'c1');
    const l = await e.ler('listas/c1');
    expect(l.leitores).toEqual(['caio']);
    expect(l.referencias).toEqual([]);
    expect(l.campos.filter((c: { listaRef?: unknown } | null) => c?.listaRef)).toEqual([]);
    expect((await e.ler('listas/secreta')).leitoresRef).toEqual([]);

    for (const papeis of [null, 7, 'bia', ['bia']]) {
      await e.gravar('listas/c2', lista({ papeis, campos: 'x', referencias: null, estruturaPor: 7, espacoId: 'a/b', criadoPor: null, duplicadaDe: 7 }));
      await recalcular(e, 'c2');
      expect((await e.ler('listas/c2')).leitores).toEqual([]);
      await e.gravar('espacos/s3', espaco({ papeis, criadores: papeis }));
      await recalcularEspaco(db, e.id, 's3');
    }
    await recalcular(e, 'nao-existe');
  });

  test('quem não é membro não ganha acesso, mesmo com papel gravado', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('espacos/s1', espaco({ papeis: { estranho: 'editor', bia: 'editor' }, criadores: ['estranho', 'caio'] }));
    await e.gravar('listas/l1', lista({ papeis: { fantasma: 'editor', ana: 'editor' }, leitores: ['fantasma', 'ana'] }));
    await recalcularEspaco(db, e.id, 's1');
    expect(await e.ler('listas/l1')).toMatchObject({ leitores: ['ana', 'bia'], papeis: { ana: 'editor' }, papeisEspaco: { bia: 'editor' } });
    expect((await e.ler('listas/l1')).papeis).toEqual({ ana: 'editor' });
    expect(await e.ler('espacos/s1')).toMatchObject({ papeis: { bia: 'editor' }, criadores: ['caio'] });
  });

  test('lista com referências demais: as que passam do limite são apagadas', async () => {
    const e = await novaEmpresa(db);
    const campos = Array.from({ length: 60 }, (_, i) => campoRef(`p${i}`, `c${i}`));
    for (let i = 0; i < 60; i++) await e.gravar(`listas/p${i}`, lista());
    await e.gravar('listas/l1', lista({ papeis: { ana: 'editor' }, campos }));
    await recalcular(e, 'l1');
    expect((await e.ler('listas/l1')).referencias).toHaveLength(20);
    expect((await e.ler('listas/p59')).leitoresRef).toEqual([]);
  });
});

describe('lista duplicada', () => {
  test('copia o acesso da origem uma vez só, sem trocar o que já foi escolhido', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/origem', lista({ papeis: { caio: 'leitor', ana: 'baixa' } }));
    await e.gravar('listas/copia', lista({ duplicadaDe: 'origem', criadoPor: 'caio', estruturaPor: 'caio', papeis: { caio: 'editor' } }));
    await recalcular(e, 'copia');
    expect(await e.ler('listas/copia')).toMatchObject({ papeis: { caio: 'editor', ana: 'baixa' }, leitores: ['ana', 'caio'] });
    // Ana é retirada da cópia depois: não pode voltar.
    await e.mudar('listas/copia', { papeis: { caio: 'editor' }, leitores: ['caio'] });
    await recalcular(e, 'copia');
    expect(await e.ler('listas/copia')).toMatchObject({ papeis: { caio: 'editor' }, leitores: ['caio'] });
  });

  test('sem acesso à origem não copia, nem depois', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/origem', lista({ papeis: { ana: 'editor' }, leitoresRef: ['caio'] }));
    await e.gravar('listas/copia', lista({ duplicadaDe: 'origem', criadoPor: 'caio', papeis: { caio: 'editor' } }));
    await recalcular(e, 'copia');
    await e.mudar('listas/origem', { papeis: { ana: 'editor', caio: 'leitor' } });
    await recalcular(e, 'copia');
    expect((await e.ler('listas/copia')).papeis).toEqual({ caio: 'editor' });
  });
});

describe('cópia de lista com referência que não vale', () => {
  const doCaio = (campos: unknown[], mais = {}) => lista({ papeis: { caio: 'editor' }, leitores: ['caio'], criadoPor: 'caio', estruturaPor: 'caio', campos, ...mais });
  const copiaDe = (duplicadaDe: string, mais = {}) => lista({ duplicadaDe, campos: [campoRef('secreta')], referencias: ['secreta'], ...mais });
  const semAcesso = async (e: Empresa, ...copias: string[]) => {
    expect((await e.ler('listas/secreta')).leitoresRef).toEqual([]);
    for (const c of copias) {
      const l = await e.ler(`listas/${c}`);
      expect(l.campos[0]).toEqual({ id: 'produto', nome: 'Produto', tipo: 'referencia', removido: true });
      expect((await e.ler(`listas/${c}/servidor/referencias`)).bloqueados).toEqual(['produto']);
    }
  };

  test('a organizadora copia uma lista com referência bloqueada: o bloqueio vai junto, e pela corrente de cópias', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/secreta', lista());
    await e.gravar('listas/x', doCaio([campoRef('secreta')]));
    await recalcular(e, 'x');
    await e.gravar('listas/copia', copiaDe('x'));
    await e.gravar('listas/neta', copiaDe('copia'));
    await recalcular(e, 'neta');
    await recalcular(e, 'copia');
    await semAcesso(e, 'copia', 'neta');
    expect((await e.ler('listas/copia')).papeis).toEqual({ caio: 'editor' });
  });

  test('a cópia chega antes de o servidor olhar a original: a original é conferida primeiro', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/secreta', lista());
    await e.gravar('listas/x', doCaio([campoRef('secreta')]));
    await e.gravar('listas/copia', copiaDe('x'));
    await e.gravar('listas/neta', copiaDe('copia'));
    await recalcular(e, 'neta');
    await semAcesso(e, 'x', 'neta');
  });

  // A segunda transação é a da cópia; a terceira, a da cópia da cópia.
  for (const n of [2, 3]) test(`bloqueio descoberto depois chega às cópias, mesmo com falha na transação ${n}`, async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/secreta', lista());
    const versao = doCaio([campoRef('secreta')]);
    await e.gravar('listas/x', { ...versao, estruturaPor: 'olga' });
    await e.gravar('listas/copia', copiaDe('x'));
    await e.gravar('listas/neta', copiaDe('copia'));
    await recalcular(e, 'x', 'copia', 'neta');
    await expect(recalcularLista(comFalha(db, n), e.id, 'x', versao)).rejects.toThrow();
    await recalcularLista(db, e.id, 'x', versao);
    await semAcesso(e, 'x', 'copia', 'neta');
    for (const l of ['x', 'copia']) expect((await e.ler(`listas/${l}/servidor/referencias`)).repassar).toBeNull();
  });

  test('referência suspensa na original nasce suspensa na cópia, e depende da mesma pessoa', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/secreta', lista({ papeis: { caio: 'leitor' } }));
    await e.gravar('listas/x', doCaio([campoRef('secreta')]));
    await recalcular(e, 'x');
    await e.mudar('listas/secreta', { papeis: {}, leitores: [] });
    await recalcular(e, 'secreta');
    await e.gravar('listas/copia', copiaDe('x'));
    await recalcular(e, 'copia');
    expect((await e.ler('listas/secreta')).leitoresRef).toEqual([]);
    expect(await e.ler('listas/copia')).toMatchObject({ referencias: [], leitores: ['caio'], campos: [campoRef('secreta')] });
    await e.mudar('listas/secreta', { papeis: { caio: 'leitor' } });
    await recalcular(e, 'secreta');
    expect((await e.ler('listas/copia')).referencias).toEqual(['secreta']);
    // Copiada enquanto valia: perder o papel suspende as duas, e não só a original.
    await e.mudar('listas/secreta', { papeis: {}, leitores: [] });
    await recalcular(e, 'secreta');
    expect((await e.ler('listas/secreta')).leitoresRef).toEqual([]);
  });

  test('origem falsa, que não existe ou em círculo não dá acesso nem gira sem fim', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/secreta', lista({ papeis: { ana: 'leitor' } }));
    await e.gravar('listas/boa', lista({ papeis: { ana: 'editor' }, campos: [campoRef('secreta')] }));
    await recalcular(e, 'boa');
    for (const [l, origem] of [['f1', 'boa'], ['f2', 'nao-existe'], ['f3', 'f3'], ['f4', 'f5'], ['f5', 'f4']] as const) {
      await e.gravar(`listas/${l}`, doCaio([campoRef('secreta')], { duplicadaDe: origem }));
    }
    await recalcular(e, 'f1', 'f2', 'f3', 'f4', 'f5');
    expect((await e.ler('listas/secreta')).leitoresRef).toEqual(['ana']);
    for (const l of ['f1', 'f2', 'f3', 'f4', 'f5']) expect(await e.ler(`listas/${l}`)).toMatchObject({ papeis: { caio: 'editor' }, leitores: ['caio'], referencias: [], campos: [{ removido: true }] });
  }, 30_000);
});

describe('cópias: teto, corrente e dono da referência', () => {
  const de = (uid: string, mais = {}) => lista({ papeis: { [uid]: 'editor' }, leitores: [uid], criadoPor: uid, estruturaPor: uid, campos: [campoRef('produtos')], ...mais });

  test('cópia com referências demais não apaga a conta de quem lê o destino', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/produtos', lista({ papeis: { caio: 'leitor' } }));
    await e.gravar('listas/pedido', lista({ papeis: { ana: 'editor', bia: 'editor' }, campos: [campoRef('produtos')] }));
    await e.gravar('listas/x', de('caio'));
    await recalcular(e, 'produtos', 'pedido', 'x');
    const conta = await e.ler('listas/produtos/servidor/leitoresRef');
    expect(conta.contagem).toEqual({ ana: 1, bia: 1, caio: 1 });
    const lixo = Array.from({ length: 20 }, (_, i) => campoRef(`nada${i}`, `lixo${i}`));
    await e.gravar('listas/c', de('caio', { duplicadaDe: 'x', campos: [...lixo, campoRef('produtos')] }));
    await recalcular(e, 'c');
    expect(await e.ler('listas/produtos/servidor/leitoresRef')).toEqual(conta);
    await e.mudar('listas/pedido', { papeis: { ana: 'editor' } });
    await recalcular(e, 'pedido');
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual(['ana', 'caio']);
  });

  test('mudar o espaço de uma corrente de cópias custa em proporção ao tamanho dela', async () => {
    const custo = async (tamanho: number) => {
      const e = await novaEmpresa(db);
      await e.gravar('listas/produtos', lista({ espacoId: 's2', papeis: { caio: 'leitor' } }));
      for (let i = 0; i < tamanho; i++) {
        await e.gravar(`listas/p${i}`, de('caio', { duplicadaDe: i > 0 ? `p${i - 1}` : null }));
        await recalcular(e, `p${i}`);
      }
      await e.mudar('espacos/s1', { papeis: { bia: 'leitor' } });
      let idas = 0;
      const contado = new Proxy(db, { get(alvo, nome) {
        if (['runTransaction', 'getAll', 'collection', 'doc'].includes(String(nome))) idas++;
        const v = Reflect.get(alvo, nome, alvo) as unknown;
        return typeof v === 'function' ? v.bind(alvo) : v;
      } });
      await recalcularEspaco(contado, e.id, 's1');
      expect((await e.ler('listas/produtos')).leitoresRef).toEqual(['bia', 'caio']);
      return idas;
    };
    const [c5, c10, c20] = [await custo(5), await custo(10), await custo(20)];
    expect(c20 - c10).toBeLessThanOrEqual((c10 - c5) * 2);
  }, 60_000);

  // Bia assinou em X; Caio, que também lê Produtos, duplicou; Olga editou a cópia antes de o servidor olhar.
  for (const ordem of ['a edição da Olga primeiro', 'a criação do Caio primeiro']) {
    test(`a referência da cópia é de quem criou a cópia: ${ordem}`, async () => {
      const e = await novaEmpresa(db);
      await e.gravar('listas/produtos', lista({ papeis: { bia: 'leitor', caio: 'leitor' } }));
      await e.gravar('listas/x', de('bia'));
      await recalcular(e, 'x');
      const criacao = de('caio', { duplicadaDe: 'x' });
      const editada = { ...criacao, estruturaPor: 'olga' };
      await e.gravar('listas/c', editada);
      // Cópia da cópia, feita pela Olga: depende da mesma pessoa que a cópia.
      await e.gravar('listas/neta', lista({ papeis: { ana: 'leitor' }, duplicadaDe: 'c', campos: [campoRef('produtos')] }));
      await recalcularLista(db, e.id, 'neta');
      for (const versao of ordem.startsWith('a edição') ? [editada, criacao] : [criacao, editada]) await recalcularLista(db, e.id, 'c', versao);
      expect((await e.ler('listas/produtos')).leitoresRef).toEqual(['ana', 'bia', 'caio']);
      await e.mudar('listas/produtos', { papeis: { bia: 'leitor' } });
      await recalcular(e, 'produtos');
      expect((await e.ler('listas/produtos')).leitoresRef).toEqual(['bia']);
      expect(await e.ler('listas/c')).toMatchObject({ referencias: [], campos: [campoRef('produtos')] });
    });
  }

  test('organizadora que deixa de ser organizadora não passa a ser dona do que só editou', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/produtos', lista({ papeis: { bia: 'leitor' } }));
    await e.gravar('listas/x', { ...de('bia'), estruturaPor: 'olga' });
    await recalcularLista(db, e.id, 'x', de('bia'));
    await e.mudar('membros/olga', { organizador: false });
    await recalcular(e, 'x');
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual(['bia']);
  });
});

describe('sair, voltar e convite pendente', () => {
  const daBia = (mais = {}) => lista({ papeis: { bia: 'editor', ana: 'editor' }, criadoPor: 'bia', estruturaPor: 'bia', campos: [campoRef('produtos')], ...mais });
  async function biaSaiu(pedido: string) {
    const e = await novaEmpresa(db);
    await e.gravar('listas/produtos', lista({ papeis: { bia: 'leitor' } }));
    await e.gravar(`listas/${pedido}`, daBia());
    await recalcular(e, 'produtos', pedido);
    await db.doc(`${e.caminho}/membros/bia`).delete();
    await limparMembro(db, e.id, 'bia');
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual(['ana']);
    return e;
  }

  // O nome do pedido vem antes ou depois de "produtos": a ordem não pode importar.
  for (const pedido of ['a-pedido', 'z-pedido']) {
    test(`voltar com os mesmos acessos mantém o campo Produto (${pedido})`, async () => {
      const e = await biaSaiu(pedido);
      await e.gravar('membros/bia', membro('bia'));
      await e.gravar('convites/bia@teste.com', convite('bia', { papeisLista: { [pedido]: 'editor', produtos: 'leitor' } }));
      await recalcular(e, pedido); // um aviso qualquer da lista chega antes do convite
      expect(await e.ler(`listas/${pedido}`)).toMatchObject({ campos: [campoRef('produtos')] });
      expect((await e.ler('listas/produtos')).leitoresRef).toEqual([]);
      await aplicarConvite(db, e.id, 'bia', 'bia@teste.com');
      expect(await e.ler(`listas/${pedido}`)).toMatchObject({ referencias: ['produtos'], campos: [campoRef('produtos')], leitores: ['ana', 'bia'] });
      expect(await e.ler('listas/produtos')).toMatchObject({ leitores: ['bia'], leitoresRef: ['ana', 'bia'] });
    });
  }

  test('voltar com o pedido mas sem Produtos suspende, e dar Produtos depois restaura', async () => {
    const e = await biaSaiu('pedido');
    await e.gravar('membros/bia', membro('bia'));
    await e.gravar('convites/bia@teste.com', convite('bia', { papeisLista: { pedido: 'editor' } }));
    await aplicarConvite(db, e.id, 'bia', 'bia@teste.com');
    expect(await e.ler('listas/pedido')).toMatchObject({ referencias: [], campos: [campoRef('produtos')] });
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual([]);
    await e.mudar('listas/produtos', { papeis: { bia: 'leitor' } });
    await recalcular(e, 'produtos');
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual(['ana', 'bia']);
  });

  test('referência nova com convite pendente espera; a organizadora assinar não a aprova; o convite decide', async () => {
    for (const [papeisLista, vale] of [[{ secreta: 'leitor' }, true], [{}, false]] as const) {
      const e = await novaEmpresa(db);
      await e.gravar('listas/secreta', lista());
      await e.gravar('convites/caio@teste.com', convite('caio', { papeisLista: { c1: 'editor', ...papeisLista } }));
      const c1 = lista({ papeis: { caio: 'editor' }, criadoPor: 'caio', estruturaPor: 'caio', campos: [campoRef('secreta')] });
      await e.gravar('listas/c1', c1);
      await recalcular(e, 'c1');
      await e.mudar('listas/c1', { estruturaPor: 'olga' });
      await recalcular(e, 'c1');
      expect(await e.ler('listas/c1')).toMatchObject({ referencias: [], campos: [campoRef('secreta')] });
      expect((await e.ler('listas/secreta')).leitoresRef).toEqual([]);
      await aplicarConvite(db, e.id, 'caio', 'caio@teste.com');
      expect((await e.ler('listas/secreta')).leitoresRef).toEqual(vale ? ['caio'] : []);
      expect((await e.ler('listas/c1')).campos[0].removido).toBe(vale ? undefined : true);
    }
  });
});

describe('entrar e sair da empresa', () => {
  test('convite aceito aplica os papéis e é apagado', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/l1', lista());
    await e.gravar('listas/l2', lista({ espacoId: 's2' }));
    await e.gravar('membros/nina', membro('nina', { email: 'Nina@Teste.com' }));
    await e.gravar('convites/nina@teste.com', convite('nina', { papeisEspaco: { s1: 'baixa', sumido: 'editor' }, papeisLista: { l2: 'leitor', sumida: 'editor' } }));
    await aplicarConvite(db, e.id, 'nina', 'Nina@Teste.com');
    expect((await e.ler('espacos/s1')).papeis).toEqual({ nina: 'baixa' });
    expect((await e.ler('listas/l1')).leitores).toEqual(['nina']);
    expect(await e.ler('listas/l2')).toMatchObject({ papeis: { nina: 'leitor' }, leitores: ['nina'] });
    expect(await e.existe('convites/nina@teste.com')).toBe(false);
    expect(await e.existe('listas/sumida')).toBe(false);
    expect(await e.existe('espacos/sumido')).toBe(false);
  });

  test('sem membro, ou com e-mail de outra pessoa, ninguém ganha acesso e o convite fica', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/l1', lista());
    await e.gravar('convites/nina@teste.com', convite('nina', { papeisLista: { l1: 'editor' } }));
    await aplicarConvite(db, e.id, 'nina', 'nina@teste.com');
    await aplicarConvite(db, e.id, 'ana', 'nina@teste.com');
    await aplicarConvite(db, e.id, 'ana', 'a/b');
    expect((await e.ler('listas/l1')).leitores).toEqual([]);
    expect(await e.existe('convites/nina@teste.com')).toBe(true);
  });

  test('falha no meio do convite: ele continua lá e repetir completa', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/l1', lista({ espacoId: 's2' }));
    await e.gravar('listas/l2', lista({ espacoId: 's2' }));
    await e.gravar('membros/nina', membro('nina'));
    await e.gravar('convites/nina@teste.com', convite('nina', { papeisLista: { l1: 'editor', l2: 'editor' } }));
    await expect(aplicarConvite(comFalha(db, 2), e.id, 'nina', 'nina@teste.com')).rejects.toThrow();
    expect(await e.existe('convites/nina@teste.com')).toBe(true);
    await aplicarConvite(db, e.id, 'nina', 'nina@teste.com');
    for (const l of ['l1', 'l2']) expect((await e.ler(`listas/${l}`)).papeis).toEqual({ nina: 'editor' });
    expect(await e.existe('convites/nina@teste.com')).toBe(false);
  });

  test('membro removido some de tudo', async () => {
    const e = await novaEmpresa(db);
    await e.mudar('espacos/s1', { papeis: { bia: 'editor', ana: 'leitor' }, criadores: ['bia', 'caio'] });
    await e.gravar('listas/produtos', lista({ espacoId: 's2' }));
    await e.gravar('listas/l1', lista({ campos: [campoRef('produtos')] }));
    await e.gravar('listas/l2', lista({ espacoId: 's2', papeis: { bia: 'baixa', ana: 'editor' } }));
    await e.gravar('membros/bia/aparelhos/f1', { atualizadoEm: 1 });
    await e.gravar('membros/bia/meu/dia', { itens: {} });
    await recalcular(e, 'l1', 'l2');
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual(['ana', 'bia']);
    await db.doc(`${e.caminho}/membros/bia`).delete();
    await limparMembro(db, e.id, 'bia');
    expect(await e.ler('espacos/s1')).toMatchObject({ papeis: { ana: 'leitor' }, criadores: ['caio'] });
    expect(await e.ler('listas/l1')).toMatchObject({ papeisEspaco: { ana: 'leitor' }, leitores: ['ana'] });
    expect((await e.ler('listas/l2')).papeis).toEqual({ ana: 'editor' });
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual(['ana']);
    expect(await e.existe('membros/bia/aparelhos/f1')).toBe(false);
    expect(await e.existe('membros/bia/meu/dia')).toBe(false);
  });

  test('quem saiu e voltou antes da limpeza começa só com o convite novo', async () => {
    const e = await novaEmpresa(db);
    await e.mudar('espacos/s1', { papeis: { bia: 'editor' }, criadores: ['bia'] });
    await e.gravar('listas/l1', lista({ papeis: { bia: 'editor' }, leitores: ['bia'] }));
    await e.gravar('listas/l2', lista({ espacoId: 's2' }));
    await recalcular(e, 'l1');
    // Bia foi removida e aceitou outro convite; os dois avisos chegam depois, nesta ordem.
    await e.gravar('convites/bia@teste.com', convite('bia', { papeisLista: { l2: 'leitor' } }));
    await limparMembro(db, e.id, 'bia');
    await aplicarConvite(db, e.id, 'bia', 'bia@teste.com');
    expect(await e.ler('listas/l1')).toMatchObject({ papeis: {}, papeisEspaco: {}, leitores: [] });
    expect(await e.ler('espacos/s1')).toMatchObject({ papeis: {}, criadores: [] });
    expect((await e.ler('listas/l2')).papeis).toEqual({ bia: 'leitor' });
    // O aviso da saída repetido não tira o que o convite deu.
    await limparMembro(db, e.id, 'bia');
    expect((await e.ler('listas/l2')).leitores).toEqual(['bia']);
  });
});

describe('convite para quem já entrou', () => {
  const BIA = 'convites/bia@teste.com';
  const entrouEm = async (e: Empresa, uid: string) => (await db.doc(`${e.caminho}/membros/${uid}`).get()).createTime;

  test('soma: nunca baixa um papel, nunca tira nada, ignora o que não existe, e apaga o convite', async () => {
    const e = await novaEmpresa(db);
    await e.mudar('espacos/s1', { papeis: { bia: 'baixa', ana: 'leitor' }, criadores: ['bia', 'caio'] });
    await e.gravar('espacos/s2', espaco());
    await e.gravar('listas/forte', lista({ espacoId: 's3', papeis: { bia: 'editor', ana: 'leitor' } }));
    await e.gravar('listas/fraca', lista({ espacoId: 's3', papeis: { bia: 'leitor' } }));
    await e.gravar('listas/nova', lista({ espacoId: 's3' }));
    await e.gravar('listas/fora', lista({ espacoId: 's3', papeis: { bia: 'baixa' } }));
    await e.gravar('listas/doEspaco', lista({ espacoId: 's2' }));
    await recalcular(e, 'forte', 'fraca', 'nova', 'fora', 'doEspaco');
    await e.gravar(BIA, convite('bia', {
      papeisEspaco: { s1: 'leitor', s2: 'baixa', sumido: 'editor' }, papeisLista: { forte: 'leitor', fraca: 'baixa', nova: 'editor', sumida: 'editor' },
    }));
    await somarConvite(db, e.id, 'bia@teste.com');
    expect(await e.ler('espacos/s1')).toMatchObject({ papeis: { bia: 'baixa', ana: 'leitor' }, criadores: ['bia', 'caio'] });
    expect((await e.ler('espacos/s2')).papeis).toEqual({ bia: 'baixa' });
    expect(await e.ler('listas/forte')).toMatchObject({ papeis: { bia: 'editor', ana: 'leitor' }, leitores: ['ana', 'bia'] });
    expect(await e.ler('listas/fraca')).toMatchObject({ papeis: { bia: 'baixa' }, leitores: ['bia'] });
    expect(await e.ler('listas/nova')).toMatchObject({ papeis: { bia: 'editor' }, leitores: ['bia'] });
    expect(await e.ler('listas/fora')).toMatchObject({ papeis: { bia: 'baixa' }, leitores: ['bia'] });
    expect(await e.ler('listas/doEspaco')).toMatchObject({ papeisEspaco: { bia: 'baixa' }, leitores: ['bia'] });
    expect(await e.existe(BIA)).toBe(false);
    for (const c of ['listas/sumida', 'espacos/sumido']) expect(await e.existe(c)).toBe(false);
  });

  test('e-mail do cadastro com maiúsculas também é achado', async () => {
    const e = await novaEmpresa(db);
    await e.mudar('membros/bia', { email: 'Bia@Teste.com' });
    await e.gravar('listas/l1', lista());
    await e.gravar(BIA, convite('bia', { papeisLista: { l1: 'baixa' } }));
    await somarConvite(db, e.id, 'bia@teste.com');
    expect((await e.ler('listas/l1')).papeis).toEqual({ bia: 'baixa' });
  });

  test('ninguém com aquele e-mail: o convite espera a pessoa entrar', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/l1', lista());
    await e.gravar('convites/nina@teste.com', convite('nina', { papeisLista: { l1: 'baixa' } }));
    await somarConvite(db, e.id, 'nina@teste.com');
    expect(await e.existe('convites/nina@teste.com')).toBe(true);
    expect((await e.ler('listas/l1')).papeis).toEqual({});
  });

  test('convite de organizador: comum recebe os papéis e o convite fica vazio; quem já organiza, sai', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/l1', lista());
    await e.gravar(BIA, convite('bia', { organizador: true, papeisLista: { l1: 'baixa' }, papeisEspaco: { s1: 'leitor' } }));
    await somarConvite(db, e.id, 'bia@teste.com');
    expect((await e.ler('listas/l1')).papeis).toEqual({ bia: 'baixa' });
    expect((await e.ler('espacos/s1')).papeis).toEqual({ bia: 'leitor' });
    expect(await e.ler(BIA)).toEqual(convite('bia', { organizador: true }));
    expect((await e.ler('membros/bia')).organizador).toBe(false);
    // O aviso dessa última gravação não grava nada: senão giraria sem fim.
    const antes = await gravadoEm(db, `${e.caminho}/${BIA}`);
    await somarConvite(db, e.id, 'bia@teste.com');
    expect(await gravadoEm(db, `${e.caminho}/${BIA}`)).toBe(antes);

    await e.gravar('convites/olga@teste.com', convite('olga', { organizador: true }));
    await somarConvite(db, e.id, 'olga@teste.com');
    expect(await e.existe('convites/olga@teste.com')).toBe(false);
  });

  test('aviso repetido depois não devolve o papel que alguém tirou', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/l1', lista());
    await e.gravar(BIA, convite('bia', { papeisLista: { l1: 'baixa' } }));
    await somarConvite(db, e.id, 'bia@teste.com');
    await e.mudar('listas/l1', { papeis: {} });
    await somarConvite(db, e.id, 'bia@teste.com');
    expect((await e.ler('listas/l1')).papeis).toEqual({});
  });

  test('falha no meio: o convite continua lá e repetir completa', async () => {
    const e = await novaEmpresa(db);
    for (const l of ['l1', 'l2']) await e.gravar(`listas/${l}`, lista());
    await e.gravar(BIA, convite('bia', { papeisLista: { l1: 'baixa', l2: 'baixa' } }));
    await expect(somarConvite(comFalha(db, 1), e.id, 'bia@teste.com')).rejects.toThrow();
    expect(await e.existe(BIA)).toBe(true);
    await somarConvite(db, e.id, 'bia@teste.com');
    for (const l of ['l1', 'l2']) expect((await e.ler(`listas/${l}`)).papeis).toEqual({ bia: 'baixa' });
    expect(await e.existe(BIA)).toBe(false);
  });

  test('quem acabou de entrar fica com `aplicarConvite`: a soma não mexe', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/l1', lista());
    await e.gravar('convites/nina@teste.com', convite('nina', { papeisLista: { l1: 'baixa' } }));
    await e.gravar('membros/nina', membro('nina'));
    await somarConvite(db, e.id, 'nina@teste.com');
    expect((await e.ler('listas/l1')).papeis).toEqual({});
    expect(await e.existe('convites/nina@teste.com')).toBe(true);
    await aplicarConvite(db, e.id, 'nina', 'nina@teste.com', await entrouEm(e, 'nina'));
    expect((await e.ler('listas/l1')).papeis).toEqual({ nina: 'baixa' });
    expect(await e.existe('convites/nina@teste.com')).toBe(false);
  });

  test('aviso de entrada repetido com um convite novo na mesa: o acesso atual não é zerado', async () => {
    const e = await novaEmpresa(db);
    await e.mudar('espacos/s1', { papeis: { bia: 'editor' }, criadores: ['bia'] });
    await e.gravar('listas/l1', lista({ papeis: { bia: 'editor' } }));
    await e.gravar('listas/l2', lista());
    await recalcular(e, 'l1', 'l2');
    await e.gravar(BIA, convite('bia', { papeisLista: { l2: 'baixa' } }));
    await aplicarConvite(db, e.id, 'bia', 'bia@teste.com', await entrouEm(e, 'bia'));
    expect((await e.ler('listas/l1')).papeis).toEqual({ bia: 'editor' });
    expect(await e.ler('espacos/s1')).toMatchObject({ papeis: { bia: 'editor' }, criadores: ['bia'] });
    expect(await e.existe(BIA)).toBe(true);
    await somarConvite(db, e.id, 'bia@teste.com');
    expect((await e.ler('listas/l2')).papeis).toEqual({ bia: 'baixa' });
  });

  test('o mesmo aviso duas vezes ao mesmo tempo, na soma e na entrada: ninguém perde acesso', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/l1', lista({ espacoId: 's2' }));
    await e.gravar('listas/l2', lista({ papeis: { bia: 'editor' } }));
    await e.gravar(BIA, convite('bia', { papeisLista: { l1: 'baixa' }, papeisEspaco: { s1: 'baixa' } }));
    await Promise.allSettled([1, 2, 3].map(() => somarConvite(db, e.id, 'bia@teste.com')));
    expect((await e.ler('listas/l1')).papeis).toEqual({ bia: 'baixa' });
    expect(await e.ler('listas/l2')).toMatchObject({ papeis: { bia: 'editor' }, papeisEspaco: { bia: 'baixa' } });
    expect(await e.existe(BIA)).toBe(false);

    await e.gravar('convites/nina@teste.com', convite('nina', { papeisLista: { l1: 'baixa' } }));
    await e.gravar('membros/nina', membro('nina'));
    const quando = await entrouEm(e, 'nina');
    const { pausado, leu, soltar } = comPausa(db);
    // O atrasado já leu o convite; o outro termina e o apaga antes de ele gravar.
    const atrasado = aplicarConvite(pausado, e.id, 'nina', 'nina@teste.com', quando).catch(() => {});
    await leu;
    const outro = aplicarConvite(db, e.id, 'nina', 'nina@teste.com', quando).catch(() => {});
    await new Promise((r) => setTimeout(r, 300));
    soltar();
    await Promise.all([atrasado, outro]);
    expect((await e.ler('listas/l1')).papeis).toEqual({ bia: 'baixa', nina: 'baixa' });
  }, 60_000);

  test('entrada atrasada, com o convite já usado pelo outro aviso, não tira o papel', async () => {
    const e = await novaEmpresa(db);
    for (const l of ['l1', 'l2']) await e.gravar(`listas/${l}`, lista({ espacoId: 's2' }));
    await e.gravar('convites/nina@teste.com', convite('nina', { papeisLista: { l1: 'baixa', l2: 'baixa' }, papeisEspaco: { s1: 'leitor' } }));
    await e.gravar('membros/nina', membro('nina'));
    // Para logo antes da primeira transação, já com o convite lido.
    let continuar = () => {};
    const espera = new Promise<void>((r) => { continuar = r; });
    let chegou = () => {};
    const parado = new Promise<void>((r) => { chegou = r; });
    const lento = new Proxy(db, {
      get(alvo, nome) {
        if (nome === 'runTransaction') return async (fn: never) => { chegou(); await espera; return alvo.runTransaction(fn); };
        const valor = Reflect.get(alvo, nome, alvo) as unknown;
        return typeof valor === 'function' ? valor.bind(alvo) : valor;
      },
    });
    const atrasado = aplicarConvite(lento, e.id, 'nina', 'nina@teste.com').catch(() => {});
    await parado;
    await aplicarConvite(db, e.id, 'nina', 'nina@teste.com');
    // Enquanto isso, quem organiza muda o acesso: o atrasado não pode trazer de volta o que estava no convite.
    await db.doc(`empresas/${e.id}/listas/l2`).update({ papeis: { nina: 'editor' } });
    await db.doc(`empresas/${e.id}/espacos/s1`).update({ papeis: { nina: 'editor' }, criadores: ['nina'] });
    continuar();
    await atrasado;
    expect((await e.ler('listas/l1')).papeis).toEqual({ nina: 'baixa' });
    expect((await e.ler('listas/l2')).papeis).toEqual({ nina: 'editor' });
    expect(await e.ler('espacos/s1')).toMatchObject({ papeis: { nina: 'editor' }, criadores: ['nina'] });
  }, 60_000);

  test('convite mudado, ou pessoa removida, no meio da soma: vale o fim', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/l1', lista({ espacoId: 's2' }));
    await e.gravar('listas/l2', lista({ espacoId: 's2' }));
    await e.gravar(BIA, convite('bia', { papeisLista: { l1: 'baixa' } }));
    const { pausado, leu, soltar } = comPausa(db);
    const velha = somarConvite(pausado, e.id, 'bia@teste.com').catch(() => {});
    await leu;
    const mudanca = e.gravar(BIA, convite('bia', { papeisLista: { l2: 'leitor' } }));
    await new Promise((r) => setTimeout(r, 300));
    soltar();
    await Promise.all([velha, mudanca]);
    expect(await e.existe(BIA)).toBe(true); // a versão nova não foi apagada sem ser usada
    await somarConvite(db, e.id, 'bia@teste.com');
    expect((await e.ler('listas/l2')).papeis).toEqual({ bia: 'leitor' });
    expect(await e.existe(BIA)).toBe(false);

    await e.gravar('convites/ana@teste.com', convite('ana', { papeisLista: { l1: 'editor' } }));
    const p = comPausa(db);
    const soma = somarConvite(p.pausado, e.id, 'ana@teste.com').catch(() => {});
    await p.leu;
    const lote = db.batch();
    lote.delete(db.doc(`${e.caminho}/membros/ana`));
    lote.delete(db.doc(`${e.caminho}/convites/ana@teste.com`));
    const saida = lote.commit().then(() => limparMembro(db, e.id, 'ana'));
    await new Promise((r) => setTimeout(r, 300));
    p.soltar();
    await Promise.all([soma, saida]);
    expect((await e.ler('listas/l1')).papeis).not.toHaveProperty('ana');
  }, 60_000);

  test('convite que dá acesso só a outra lista também decide a referência que esperava por ele', async () => {
    const e = await novaEmpresa(db);
    for (const l of ['secreta', 'l1']) await e.gravar(`listas/${l}`, lista());
    await e.gravar('convites/caio@teste.com', convite('caio', { papeisLista: { l1: 'leitor' } }));
    await e.gravar('listas/c1', lista({ papeis: { caio: 'editor' }, criadoPor: 'caio', estruturaPor: 'caio', campos: [campoRef('secreta')] }));
    await recalcular(e, 'c1');
    expect((await e.ler('listas/c1')).campos[0].removido).toBeUndefined();
    await somarConvite(db, e.id, 'caio@teste.com');
    expect((await e.ler('listas/c1')).campos[0].removido).toBe(true);
    expect((await e.ler('listas/secreta')).leitoresRef).toEqual([]);
  });

  test('o recálculo falha depois de o convite sair: o aviso repetido, sem convite, ainda decide a referência que esperava', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/produtos', lista());
    await e.gravar('convites/caio@teste.com', convite('caio', { papeisLista: { produtos: 'leitor' } }));
    await e.gravar('listas/c1', lista({ papeis: { caio: 'editor' }, criadoPor: 'caio', estruturaPor: 'caio', campos: [campoRef('produtos')] }));
    await recalcular(e, 'c1');
    // Dar o papel, apagar o convite, refazer Produtos e, na quarta transação, o pedido que puxa dela.
    await expect(somarConvite(comFalha(db, 4), e.id, 'caio@teste.com')).rejects.toThrow();
    expect(await e.existe('convites/caio@teste.com')).toBe(false);
    expect((await e.ler('listas/c1')).referencias).toEqual([]);
    await somarConvite(db, e.id, 'caio@teste.com');
    expect((await e.ler('listas/c1')).referencias).toEqual(['produtos']);
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual(['caio']);
  });

  test('referência que esperava é decidida pela soma, e convite sem papéis não a deixa esperando', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/produtos', lista());
    await e.gravar('convites/caio@teste.com', convite('caio', { papeisLista: { produtos: 'leitor' } }));
    await e.gravar('listas/c1', lista({ papeis: { caio: 'editor' }, criadoPor: 'caio', estruturaPor: 'caio', campos: [campoRef('produtos')] }));
    await recalcular(e, 'c1');
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual([]);
    await somarConvite(db, e.id, 'caio@teste.com');
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual(['caio']);
    expect((await e.ler('listas/c1')).campos).toEqual([campoRef('produtos')]);

    await e.gravar('listas/secreta', lista());
    await e.gravar('convites/caio@teste.com', convite('caio', { organizador: true }));
    await e.gravar('listas/c2', lista({ papeis: { caio: 'editor' }, criadoPor: 'caio', estruturaPor: 'caio', campos: [campoRef('secreta')] }));
    await recalcular(e, 'c2');
    expect((await e.ler('listas/c2')).campos[0].removido).toBe(true);
  });
});

describe('ao mesmo tempo', () => {
  test('acesso retirado no meio de um recálculo não deixa acesso velho', async () => {
    const e = await novaEmpresa(db);
    await e.mudar('espacos/s1', { papeis: { bia: 'editor' } });
    await e.gravar('listas/l1', lista());
    const { pausado, leu, soltar } = comPausa(db);
    const velho = recalcularLista(pausado, e.id, 'l1');
    await leu; // o recálculo já leu Bia no espaço e ainda não gravou
    const retirada = e.mudar('espacos/s1', { papeis: {} });
    const novo = retirada.then(() => recalcularEspaco(db, e.id, 's1')); // o que o gatilho da retirada faz
    await new Promise((r) => setTimeout(r, 300));
    soltar();
    await Promise.all([velho, novo]);
    expect(await e.ler('listas/l1')).toMatchObject({ papeisEspaco: {}, leitores: [] });
  }, 60_000);

  test('papel retirado de Produtos no meio do recálculo de um pedido: a leitura para', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/produtos', lista({ papeis: { caio: 'leitor' } }));
    await e.gravar('listas/c1', lista({ papeis: { caio: 'editor' }, criadoPor: 'caio', estruturaPor: 'caio', campos: [campoRef('produtos')] }));
    const { pausado, leu, soltar } = comPausa(db);
    const velho = recalcularLista(pausado, e.id, 'c1');
    await leu; // já viu que Caio lê Produtos e ainda não gravou
    const novo = e.mudar('listas/produtos', { papeis: {}, leitores: [] }).then(() => recalcularLista(db, e.id, 'produtos'));
    await new Promise((r) => setTimeout(r, 300));
    soltar();
    await Promise.all([velho, novo]);
    expect(await e.ler('listas/produtos')).toMatchObject({ leitores: [], leitoresRef: [] });
    expect(await e.ler('listas/c1')).toMatchObject({ referencias: [], campos: [campoRef('produtos')] });
  }, 60_000);

  test('membro removido no meio do convite não fica com acesso', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/l1', lista({ espacoId: 's2' }));
    await e.gravar('membros/nina', membro('nina'));
    await e.gravar('convites/nina@teste.com', convite('nina', { papeisLista: { l1: 'editor' } }));
    const { pausado, leu, soltar } = comPausa(db);
    const entrada = aplicarConvite(pausado, e.id, 'nina', 'nina@teste.com').catch(() => {});
    await leu;
    const lote = db.batch();
    lote.delete(db.doc(`${e.caminho}/membros/nina`));
    lote.delete(db.doc(`${e.caminho}/convites/nina@teste.com`));
    const saida = lote.commit().then(() => limparMembro(db, e.id, 'nina'));
    await new Promise((r) => setTimeout(r, 300));
    soltar();
    await Promise.all([entrada, saida]);
    expect(await e.ler('listas/l1')).toMatchObject({ papeis: {}, leitores: [] });
  }, 60_000);

  test('vários pedidos mudando juntos deixam a conta de Produtos certa', async () => {
    const e = await novaEmpresa(db);
    await e.gravar('listas/produtos', lista());
    const nomes = Array.from({ length: 8 }, (_, i) => `p${i}`);
    for (const l of nomes) await e.gravar(`listas/${l}`, lista({ papeis: { ana: 'editor', bia: 'editor' }, campos: [campoRef('produtos')] }));
    await Promise.all(nomes.map((l) => recalcularLista(db, e.id, l)));
    expect(await e.ler('listas/produtos/servidor/leitoresRef')).toMatchObject({ contagem: { ana: 8, bia: 8 } });
    await Promise.all(nomes.map(async (l) => { await e.mudar(`listas/${l}`, { papeis: { ana: 'editor' } }); await recalcularLista(db, e.id, l); }));
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual(['ana']);
  }, 60_000);
});
