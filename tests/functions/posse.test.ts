// De quem a referência depende. Carla criou o pedido e o campo que puxa de Produtos; Otto organiza e só mexe no campo.
// Quando Otto perde Produtos, a referência passa a valer pela Carla, se ela lê Produtos agora. Ana só lê o pedido.
import { describe, expect, test, vi } from 'vitest';
import { aplicarConvite, conferirAssinadasPor, limparMembro, recalcularEspaco, recalcularLista, somarConvite } from '../../servidor/src/acessos';
import { refazerTudo } from '../../servidor/src/refazer';
import { campoRef, comFalha, comPausa, convite, daRotina, direto as db, gravadoEm, lista, membro, novaEmpresa, type Empresa } from './apoio';

const CAMPO = campoRef('produtos');
const RENOMEADO = campoRef('produtos', 'produto', { nome: 'Sabor' });
const APAGADO = { id: 'produto', nome: 'Sabor', tipo: 'referencia', removido: true };
const daCarla = (mais = {}) => lista({ espacoId: 's9', papeis: { carla: 'editor', ana: 'leitor' }, criadoPor: 'carla', estruturaPor: 'carla', campos: [CAMPO], ...mais });
const refazer = async (e: Empresa, ...listas: string[]) => { for (const l of listas) await recalcularLista(db, e.id, l); };

async function empresa(papeis: Record<string, string> = { carla: 'leitor' }): Promise<Empresa> {
  const e = await novaEmpresa(db);
  await e.gravar('membros/carla', membro('carla'));
  await e.gravar('membros/otto', membro('otto', { organizador: true }));
  await e.gravar('listas/produtos', lista({ papeis }));
  await e.gravar('listas/pedido', daCarla());
  await refazer(e, 'produtos');
  return e;
}
const leem = async (e: Empresa, l = 'produtos') => (await e.ler(`listas/${l}`)).leitoresRef;
const guardado = (e: Empresa, l = 'pedido') => e.ler(`listas/${l}/servidor/referencias`);
/** Otto muda o nome do campo, como o app grava. O servidor ainda não olhou. */
const ottoMexe = (e: Empresa, campos: unknown[] = [RENOMEADO], l = 'pedido') => e.mudar(`listas/${l}`, { campos, estruturaPor: 'otto' });
/** Muda o banco e faz o que o gatilho do cadastro faria. */
async function organizar(e: Empresa, uid: string, organizador: boolean) {
  await e.mudar(`membros/${uid}`, { organizador });
  await conferirAssinadasPor(db, e.id, uid);
}
async function papeisDeProdutos(e: Empresa, papeis: Record<string, string>) {
  await e.mudar('listas/produtos', { papeis });
  await refazer(e, 'produtos');
}
const sair = async (e: Empresa, uid: string) => { await db.doc(`${e.caminho}/membros/${uid}`).delete(); await limparMembro(db, e.id, uid); };
const DOCS = ['listas/pedido', 'listas/produtos', 'listas/pedido/servidor/referencias', 'listas/produtos/servidor/leitoresRef'];
const horas = (e: Empresa) => Promise.all(DOCS.map((c) => gravadoEm(db, `${e.caminho}/${c}`)));
/** Rodar de novo, em qualquer ordem, não grava nada. */
async function parado(e: Empresa) {
  const antes = await horas(e);
  await refazer(e, 'pedido', 'produtos', 'pedido');
  for (const uid of ['carla', 'otto']) await conferirAssinadasPor(db, e.id, uid);
  expect(await horas(e)).toEqual(antes);
}

// Cada teste refaz muitas contas: em máquina ocupada, os 5 s de costume não bastam.
vi.setConfig({ testTimeout: 60_000 });

describe('quem assinou perdeu a origem', () => {
  for (const caso of ['rebaixado', 'saiu']) for (const antesOlhou of [true, false]) {
    test(`Otto ${caso} antes de o servidor olhar; a criação ${antesOlhou ? 'já tinha sido' : 'nem foi'} conferida: vale pela Carla`, async () => {
      const e = await empresa();
      if (antesOlhou) await refazer(e, 'pedido');
      await ottoMexe(e);
      if (caso === 'saiu') await db.doc(`${e.caminho}/membros/otto`).delete();
      else await e.mudar('membros/otto', { organizador: false });
      await refazer(e, 'pedido');
      expect(await e.ler('listas/pedido')).toMatchObject({ campos: [RENOMEADO], referencias: ['produtos'] });
      expect(await leem(e)).toEqual(['ana', 'carla']);
      await parado(e);
      // O aviso da criação chega por último, e repetido.
      for (let i = 0; i < 2; i++) await recalcularLista(db, e.id, 'pedido', daCarla());
      expect(await leem(e)).toEqual(['ana', 'carla']);
      // E agora depende da Carla: ela perde, para; ela recupera, volta.
      await papeisDeProdutos(e, {});
      expect(await leem(e)).toEqual([]);
      expect(await e.ler('listas/pedido')).toMatchObject({ campos: [RENOMEADO], referencias: [] });
      await parado(e);
      await papeisDeProdutos(e, { carla: 'leitor' });
      expect(await leem(e)).toEqual(['ana', 'carla']);
    });
  }

  test('Otto lia Produtos por papel e o perde: vale pela Carla; sem os dois para; com qualquer um volta', async () => {
    const e = await empresa({ carla: 'leitor', otto: 'leitor' });
    await refazer(e, 'pedido');
    await ottoMexe(e);
    await e.mudar('membros/otto', { organizador: false });
    await refazer(e, 'pedido');
    for (const [papeis, vale] of [[{ carla: 'leitor' }, true], [{}, false], [{ otto: 'leitor' }, true], [{}, false], [{ carla: 'baixa' }, true]] as const) {
      await papeisDeProdutos(e, papeis);
      expect(await leem(e), JSON.stringify(papeis)).toEqual(vale ? ['ana', 'carla'] : []);
      expect((await e.ler('listas/pedido')).campos).toEqual([RENOMEADO]);
      await parado(e);
    }
    // Organizar também conta, para os dois.
    await papeisDeProdutos(e, {});
    for (const uid of ['otto', 'carla']) {
      await organizar(e, uid, true);
      expect(await leem(e)).toEqual(['ana', 'carla']);
      await organizar(e, uid, false);
      expect(await leem(e)).toEqual([]);
    }
  });

  test('a leitura da Carla pelo espaço de Produtos vale igual', async () => {
    const e = await empresa({});
    await e.mudar('espacos/s1', { papeis: { carla: 'leitor' } });
    await recalcularEspaco(db, e.id, 's1');
    await ottoMexe(e);
    await e.mudar('membros/otto', { organizador: false });
    await refazer(e, 'pedido');
    expect(await leem(e)).toEqual(['ana', 'carla']);
    await e.mudar('espacos/s1', { papeis: {} });
    await recalcularEspaco(db, e.id, 's1');
    expect(await leem(e)).toEqual([]);
  });

  test('a conta guarda as duas pessoas: quem lê em `assinantes`, quem não lê em `suspensos`', async () => {
    const e = await empresa();
    await ottoMexe(e);
    await e.mudar('membros/otto', { organizador: false });
    await refazer(e, 'pedido');
    const conta = () => e.ler('listas/produtos/servidor/leitoresRef');
    expect(await conta()).toEqual({ contagem: { ana: 1, carla: 1 }, assinantes: { pedido: ['carla'] }, suspensos: { pedido: ['otto'] } });
    expect((await guardado(e)).assinadoPor).toEqual([`${e.id}/carla`, `${e.id}/otto`]);
    await papeisDeProdutos(e, { otto: 'leitor' });
    expect(await conta()).toEqual({ contagem: { ana: 1, carla: 1 }, assinantes: { pedido: ['otto'] }, suspensos: { pedido: ['carla'] } });
    await e.mudar('listas/pedido', { campos: [], estruturaPor: 'olga' });
    await refazer(e, 'pedido');
    expect(await conta()).toEqual({ contagem: {}, assinantes: {}, suspensos: {} });
    expect((await guardado(e)).assinadoPor).toEqual([]);
  });

  test('a Carla sai da empresa: para, e o campo fica; ela volta com o convite: vale', async () => {
    const e = await empresa();
    await ottoMexe(e);
    await e.mudar('membros/otto', { organizador: false });
    await refazer(e, 'pedido');
    await sair(e, 'carla');
    expect(await leem(e)).toEqual([]);
    expect((await e.ler('listas/pedido')).campos).toEqual([RENOMEADO]);
    await parado(e);
    await e.gravar('membros/carla', membro('carla'));
    await e.gravar('convites/carla@teste.com', convite('carla', { papeisLista: { produtos: 'leitor' } }));
    await aplicarConvite(db, e.id, 'carla', 'carla@teste.com');
    expect(await leem(e)).toEqual(['ana']);
  });

  for (const falha of [false, true]) {
    test(`a Carla, já sem papel no pedido, sai da empresa: para${falha ? ', mesmo se outra lista falhar no caminho' : ''}`, async () => {
      const e = await empresa();
      await ottoMexe(e);
      await e.mudar('membros/otto', { organizador: false });
      await e.mudar('listas/pedido', { papeis: { ana: 'leitor' } });
      await refazer(e, 'pedido');
      expect(await leem(e)).toEqual(['ana']);
      await db.doc(`${e.caminho}/membros/carla`).delete();
      const saida = limparMembro(falha ? comFalha(db, 1) : db, e.id, 'carla');
      if (falha) await expect(saida).rejects.toThrow('falha de propósito');
      else await saida;
      expect(await leem(e)).toEqual([]);
    });
  }

  test('Otto, com um convite a caminho, mexe no campo: o que valia pela Carla não fica esperando por ele', async () => {
    const e = await empresa();
    await refazer(e, 'pedido');
    await ottoMexe(e);
    await e.mudar('membros/otto', { organizador: false });
    await e.gravar('convites/otto@teste.com', convite('otto', { papeisLista: { produtos: 'leitor' } }));
    await refazer(e, 'pedido');
    expect(await leem(e)).toEqual(['ana', 'carla']);
    await papeisDeProdutos(e, {});
    expect(await leem(e)).toEqual([]);
    await somarConvite(db, e.id, 'otto@teste.com');
    expect(await leem(e)).toEqual(['ana', 'carla']);
  });
});

describe('ninguém ganha leitura que não teria', () => {
  /** Otto mexe, perde o cargo e só então o servidor olha. */
  async function ottoCaiu(e: Empresa, campos?: unknown[]) {
    await ottoMexe(e, campos);
    await e.mudar('membros/otto', { organizador: false });
    await refazer(e, 'pedido');
  }

  test('a Carla nunca leu a origem: o campo é apagado, e ela passar a ler depois não o revive', async () => {
    const e = await empresa({});
    await ottoCaiu(e);
    expect((await e.ler('listas/pedido')).campos).toEqual([APAGADO]);
    await papeisDeProdutos(e, { carla: 'leitor', otto: 'leitor' });
    await refazer(e, 'pedido');
    expect(await leem(e)).toEqual([]);
    expect(await guardado(e)).toMatchObject({ bloqueados: ['produto'], aprovadas: [] });
  });

  test('leitura que vem de outra referência não conta', async () => {
    const e = await empresa({});
    await e.gravar('listas/outra', lista({ papeis: { carla: 'leitor' }, campos: [CAMPO] })); // da Olga
    await refazer(e, 'outra');
    expect(await leem(e)).toEqual(['carla']);
    await ottoCaiu(e);
    expect(await leem(e)).toEqual(['carla']);
    expect(await e.ler('listas/pedido')).toMatchObject({ campos: [APAGADO], referencias: [] });
  });

  test('a Carla já não está na empresa, mas o papel dela sobrou em Produtos: não conta', async () => {
    const e = await empresa();
    await refazer(e, 'pedido');
    await db.doc(`${e.caminho}/membros/carla`).delete();
    await ottoCaiu(e);
    expect(await leem(e)).toEqual([]);
  });

  test('Otto trocou a origem do campo: para uma que a Carla não lê, é apagado; para uma que ela lê, vale por ela', async () => {
    for (const papeis of [{}, { carla: 'leitor' }]) {
      const e = await empresa();
      await refazer(e, 'pedido');
      await e.gravar('listas/secreta', lista({ papeis }));
      await ottoCaiu(e, [campoRef('secreta', 'produto', { nome: 'Sabor' })]);
      expect(await leem(e)).toEqual([]);
      const vale = 'carla' in papeis;
      expect(await leem(e, 'secreta')).toEqual(vale ? ['ana', 'carla'] : []);
      expect((await e.ler('listas/pedido')).campos[0].removido).toBe(vale ? undefined : true);
    }
  });

  test('campo removido de propósito continua removido, e quem só o recupera não muda de quem ele depende', async () => {
    const e = await empresa();
    await refazer(e, 'pedido');
    await ottoCaiu(e, [{ ...RENOMEADO, removido: true }]);
    expect(await leem(e)).toEqual([]);
    expect((await guardado(e)).assinadoPor).toEqual([]);
    await papeisDeProdutos(e, {});
    await papeisDeProdutos(e, { carla: 'leitor' });
    expect(await leem(e)).toEqual([]);
    await e.mudar('listas/pedido', { campos: [RENOMEADO], estruturaPor: 'olga' });
    await refazer(e, 'pedido');
    expect(await leem(e)).toEqual(['ana', 'carla']);
    await papeisDeProdutos(e, {});
    expect(await leem(e)).toEqual([]);
  });

  test('a criação chega antes ou depois da edição do Otto, que lê por papel: vale enquanto um dos dois lê', async () => {
    const criacao = daCarla();
    const editada = { ...criacao, campos: [RENOMEADO], estruturaPor: 'otto' };
    for (const ordem of [[criacao, editada], [editada, criacao]]) {
      const e = await empresa({ carla: 'leitor', otto: 'leitor' });
      await ottoMexe(e);
      await e.mudar('membros/otto', { organizador: false });
      for (const versao of ordem) await recalcularLista(db, e.id, 'pedido', versao);
      await papeisDeProdutos(e, { otto: 'leitor' });
      expect(await leem(e)).toEqual(['ana', 'carla']);
      await papeisDeProdutos(e, { carla: 'leitor' });
      expect(await leem(e)).toEqual(['ana', 'carla']);
      await papeisDeProdutos(e, {});
      expect(await leem(e)).toEqual([]);
    }
  });

  test('assinatura emprestada: Carla aponta para o que não lê, Otto edita e cai; nada vale, em qualquer ordem', async () => {
    const criacao = daCarla();
    const editada = { ...criacao, campos: [RENOMEADO], estruturaPor: 'otto' };
    for (const ottoLe of [true, false]) for (const ordem of [[criacao, editada], [editada, criacao], [editada, criacao, editada, criacao]]) {
      const e = await empresa(ottoLe ? { otto: 'leitor' } : {});
      await ottoMexe(e);
      await e.mudar('membros/otto', { organizador: false });
      for (const versao of ordem) await recalcularLista(db, e.id, 'pedido', versao);
      expect(await leem(e)).toEqual([]);
      expect(await e.ler('listas/pedido')).toMatchObject({ campos: [APAGADO], referencias: [] });
      await papeisDeProdutos(e, { carla: 'leitor', otto: 'leitor' });
      expect(await leem(e)).toEqual([]);
    }
  });

  test('Carla espera um convite para Produtos, e Otto mexe e cai: o convite decide, tenha o servidor visto a criação ou não', async () => {
    for (const antesOlhou of [true, false]) {
      const e = await empresa({});
      await e.gravar('convites/carla@teste.com', convite('carla', { papeisLista: { produtos: 'leitor' } }));
      if (antesOlhou) await refazer(e, 'pedido');
      await ottoCaiu(e);
      expect(await leem(e)).toEqual([]);
      await aplicarConvite(db, e.id, 'carla', 'carla@teste.com');
      expect(await leem(e), `${antesOlhou}`).toEqual(['ana']); // o convite recomeça do zero os papéis da Carla, e ela sai do pedido
    }
  });

  test('referência da Carla que espera o convite dela: a edição de quem lê por papel não a aprova', async () => {
    const e = await empresa({ otto: 'leitor' });
    await e.gravar('convites/carla@teste.com', convite('carla', { papeisLista: { pedido: 'editor' } }));
    await refazer(e, 'pedido');
    await ottoCaiu(e);
    expect(await leem(e)).toEqual([]);
    await aplicarConvite(db, e.id, 'carla', 'carla@teste.com');
    expect(await leem(e)).toEqual([]);
    expect((await e.ler('listas/pedido')).campos).toEqual([APAGADO]);
  });
});

describe('lista duplicada', () => {
  /** O pedido depende do Otto, que caiu, e vale pela Carla. */
  async function valePelaCarla() {
    const e = await empresa();
    await refazer(e, 'pedido');
    await ottoMexe(e);
    await e.mudar('membros/otto', { organizador: false });
    await refazer(e, 'pedido');
    return e;
  }
  const copia = (uid: string, mais = {}) => lista({
    espacoId: 's9', papeis: { [uid]: 'editor' }, criadoPor: uid, estruturaPor: uid, campos: [RENOMEADO], duplicadaDe: 'pedido', ...mais,
  });

  test('cópia da organizadora depende das mesmas pessoas que a original, e não dela', async () => {
    const e = await valePelaCarla();
    await e.gravar('listas/copia', copia('olga', { papeis: { bia: 'leitor' } }));
    await refazer(e, 'copia');
    expect((await e.ler('listas/copia')).leitores).toEqual(['ana', 'bia', 'carla']);
    expect(await leem(e)).toEqual(['ana', 'bia', 'carla']);
    await papeisDeProdutos(e, {});
    expect(await leem(e)).toEqual([]);
    await refazer(e, 'copia');
    expect(await leem(e)).toEqual([]);
    await papeisDeProdutos(e, { carla: 'leitor' });
    expect(await leem(e)).toEqual(['ana', 'bia', 'carla']);
  });

  test('a cópia foi feita antes, e a original mudou de dono depois: a cópia acompanha', async () => {
    const e = await empresa();
    await refazer(e, 'pedido');
    await e.gravar('listas/copia', copia('olga', { papeis: { bia: 'leitor' }, campos: [CAMPO] }));
    await refazer(e, 'copia');
    await ottoMexe(e);
    await e.mudar('membros/otto', { organizador: false });
    await refazer(e, 'pedido');
    await papeisDeProdutos(e, { otto: 'leitor' });
    expect((await e.ler('listas/copia')).referencias).toEqual(['produtos']);
    await papeisDeProdutos(e, {});
    expect((await e.ler('listas/copia')).referencias).toEqual([]);
  });

  test('quem mexe na cópia da organizadora e cai não muda de quem ela depende', async () => {
    const e = await empresa();
    await refazer(e, 'pedido');
    await e.gravar('listas/copia', copia('olga', { papeis: { bia: 'leitor' } }));
    await refazer(e, 'copia');
    await ottoMexe(e, [CAMPO], 'copia');
    await e.mudar('membros/otto', { organizador: false });
    await refazer(e, 'copia');
    const antes = await gravadoEm(db, `${e.caminho}/listas/copia/servidor/referencias`);
    await refazer(e, 'copia');
    expect(await gravadoEm(db, `${e.caminho}/listas/copia/servidor/referencias`)).toEqual(antes);
    expect(await guardado(e, 'copia')).toMatchObject({ aprovadas: [{ por: 'carla', criador: 'carla' }] });
    await papeisDeProdutos(e, {});
    expect(await leem(e)).toEqual([]);
  });

  test('cópia feita por quem não lê a origem não vale pela Carla, mesmo que a organizadora mexa nela', async () => {
    // `duplicadaDe` vem do aparelho: valer pela Carla daria Produtos a qualquer um que soubesse o endereço do pedido dela.
    for (const uid of ['otto', 'caio']) for (const primeiro of ['olga', 'otto', uid]) {
      const e = await valePelaCarla();
      const criacao = copia(uid);
      await e.gravar('listas/copia', { ...criacao, estruturaPor: primeiro });
      await refazer(e, 'copia');
      if (primeiro !== 'olga') expect(await leem(e), `${uid} ${primeiro}`).toEqual(['ana', 'carla']);
      await recalcularLista(db, e.id, 'copia', criacao);
      await e.mudar('listas/copia', { estruturaPor: 'olga' });
      await refazer(e, 'copia', 'pedido', 'copia');
      expect((await e.ler('listas/copia')).referencias, uid).toEqual([]);
      expect(await leem(e), uid).toEqual(['ana', 'carla']);
    }
  });

  test('a Carla sem papel em Produtos copia o próprio pedido: não vale pelo Otto, que lê', async () => {
    const e = await empresa({ otto: 'leitor' });
    await e.mudar('listas/produtos', { papeis: { otto: 'leitor', carla: 'leitor' } });
    await refazer(e, 'pedido');
    await ottoMexe(e);
    await e.mudar('membros/otto', { organizador: false });
    await refazer(e, 'pedido');
    await papeisDeProdutos(e, { otto: 'leitor' });
    await e.mudar('listas/pedido', { papeis: { ana: 'leitor' } }); // ela já não tem nem o pedido
    await e.gravar('listas/copia', copia('carla'));
    await refazer(e, 'pedido', 'copia');
    expect(await leem(e)).toEqual(['ana']);
  });

  test('cópia da Carla, que lê a origem: é dela, e mexer nela não a liga ao dono da original', async () => {
    const e = await valePelaCarla();
    await e.gravar('listas/bia1', lista({ espacoId: 's9', papeis: { bia: 'editor' }, criadoPor: 'bia', estruturaPor: 'bia', campos: [CAMPO] }));
    await e.mudar('listas/produtos', { papeis: { carla: 'leitor', bia: 'leitor' } });
    await refazer(e, 'bia1');
    await e.gravar('listas/copia', copia('carla', { duplicadaDe: 'bia1' }));
    await refazer(e, 'copia');
    await ottoMexe(e, [CAMPO], 'copia');
    await refazer(e, 'copia');
    await refazer(e, 'copia');
    await papeisDeProdutos(e, { bia: 'leitor' });
    expect(await leem(e)).toEqual(['bia']);
  });
});

describe('ao mesmo tempo, repetido e fora de ordem', () => {
  test('a Carla perde Produtos bem no meio da conta que passaria a posse a ela', async () => {
    const e = await empresa();
    await refazer(e, 'pedido');
    await ottoMexe(e);
    await e.mudar('membros/otto', { organizador: false });
    const { pausado, leu, soltar } = comPausa(db);
    const velho = recalcularLista(pausado, e.id, 'pedido');
    await leu; // já viu que a Carla lê, e ainda não gravou
    const novo = papeisDeProdutos(e, {});
    await new Promise((r) => setTimeout(r, 300));
    soltar();
    await Promise.all([velho, novo]);
    expect(await leem(e)).toEqual([]);
    expect(await e.ler('listas/pedido')).toMatchObject({ campos: [RENOMEADO], referencias: [] });
  }, 60_000);

  test('os dois perdem juntos: em qualquer ordem de aviso fica igual', async () => {
    const avisos = {
      pedido: (e: Empresa) => refazer(e, 'pedido'), produtos: (e: Empresa) => refazer(e, 'produtos'),
      otto: (e: Empresa) => conferirAssinadasPor(db, e.id, 'otto'), criacao: (e: Empresa) => recalcularLista(db, e.id, 'pedido', daCarla()),
    };
    const nomes = Object.keys(avisos) as (keyof typeof avisos)[];
    const ordens = nomes.flatMap((a) => nomes.filter((b) => b !== a).map((b) => [a, b, ...nomes.filter((x) => x !== a && x !== b), a]));
    for (const ordem of ordens) {
      const e = await empresa();
      await refazer(e, 'pedido');
      await ottoMexe(e);
      await e.mudar('membros/otto', { organizador: false });
      await e.mudar('listas/produtos', { papeis: {} });
      for (const nome of ordem) await avisos[nome](e);
      expect(await leem(e), ordem.join()).toEqual([]);
      expect(await e.ler('listas/pedido'), ordem.join()).toMatchObject({ campos: [RENOMEADO], referencias: [] });
      expect((await guardado(e)).aprovadas, ordem.join()).toMatchObject([{ por: 'otto', criador: 'carla', estado: 'suspensa' }]);
      await parado(e);
    }
  }, 60_000);

  test('uma falha no meio, e repetir termina', async () => {
    const e = await empresa();
    await ottoMexe(e);
    await e.mudar('membros/otto', { organizador: false });
    await refazer(e, 'pedido');
    await e.mudar('listas/produtos', { papeis: {} });
    await expect(recalcularLista(comFalha(db, 2), e.id, 'produtos')).rejects.toThrow();
    await refazer(e, 'produtos');
    expect(await leem(e)).toEqual([]);
  });

  test('registro de antes desta regra, sem o criador: é completado, e a cópia acompanha', async () => {
    const e = await empresa({ carla: 'leitor', otto: 'leitor' });
    const velha = { campo: 'produto', lista: 'produtos', por: 'otto', organizador: false, assinaram: ['otto', 'carla'], estado: 'vale' };
    await ottoMexe(e);
    await e.mudar('membros/otto', { organizador: false });
    await refazer(e, 'pedido');
    await e.mudar('listas/pedido/servidor/referencias', { aprovadas: [velha] });
    await refazer(e, 'pedido');
    expect((await guardado(e)).aprovadas).toEqual([{ ...velha, criador: 'carla' }]);
    await parado(e);
  });
});

test('a rotina da madrugada, sem nenhum aviso, chega ao mesmo lugar, e a segunda vez não grava', async () => {
  const e = await novaEmpresa(daRotina);
  await daRotina.doc(e.caminho).set({ nome: 'Sorvetes Teste' });
  await e.gravar('membros/carla', membro('carla'));
  await e.gravar('membros/otto', membro('otto'));
  await e.gravar('listas/produtos', lista({ papeis: { carla: 'leitor' } }));
  await e.gravar('listas/pedido', daCarla({ estruturaPor: 'otto' }));
  const rodar = () => refazerTudo(daRotina, new Date());
  const tempos = () => Promise.all(DOCS.map((c) => gravadoEm(daRotina, `${e.caminho}/${c}`)));
  for (const [papeis, leitoresRef] of [[{ carla: 'leitor' }, ['ana', 'carla']], [{}, []], [{ otto: 'baixa' }, ['ana', 'carla']]] as const) {
    await e.mudar('listas/produtos', { papeis });
    await rodar();
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual(leitoresRef);
    const antes = await tempos();
    await rodar();
    expect(await tempos()).toEqual(antes);
  }
});

// ---------- Sorteio ----------

/** Sorteio que se repete: a mesma semente dá a mesma história. */
function sorteador(semente: number) {
  let s = semente;
  return (n: number) => { s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0; return ((s ^ (s >>> 13)) >>> 0) % n; };
}

/**
 * A regra em poucas linhas, sem olhar o código do servidor. O campo tem um dono: a Carla, que o fez, ou o Otto, se a primeira
 * vez que o servidor viu a assinatura dele foi já sem organizar. Vale se o dono ou a Carla lê a origem por papel ou por
 * organizar. O que Otto apontou enquanto o servidor o viu organizando vale sempre. Dono que saiu da empresa enquanto lia
 * não derruba o que valia.
 */
class Regra {
  papel: Record<string, Set<string>> = { produtos: new Set(['carla']), secreta: new Set() };
  organiza = new Set(['otto']);
  dentro = new Set(['carla', 'otto']);
  origem = 'produtos';
  /** Por origem, o dono da ligação do campo com ela. */
  dono = new Map<string, 'carla' | 'otto' | 'sempre'>();
  saiuLendo = new Set<string>();
  /** Saiu com o campo removido ou apontando para outra lista: o servidor não acompanhava, e vale o que ele viu por último. */
  incerto = new Set<string>();
  /** Origens em que o servidor já viu a assinatura do Otto. */
  visto = new Set<string>();
  morto = false;
  removido = false;
  pendente = true;
  assinou: 'carla' | 'otto' = 'carla';
  le(uid: string, origem: string) { return this.dentro.has(uid) && (this.organiza.has(uid) || this.papel[origem]!.has(uid)); }
  /** O servidor olhou o pedido. */
  olhar() {
    if (this.pendente && !this.morto) {
      const dono = this.dono.get(this.origem);
      const organizando = this.organiza.has('otto');
      if (!dono) {
        if (this.assinou === 'otto' && organizando) this.dono.set(this.origem, 'sempre');
        else if (this.le(this.assinou, this.origem) || this.le('carla', this.origem)) this.dono.set(this.origem, this.assinou);
        else this.morto = true;
      } else if (dono === 'carla' && this.assinou === 'otto' && !organizando && !this.visto.has(this.origem)) this.dono.set(this.origem, 'otto');
    }
    if (this.pendente && this.assinou === 'otto') this.visto.add(this.origem);
    this.pendente = false;
  }
  vale(origem: string) {
    if (this.morto || this.removido || this.origem !== origem) return false;
    const dono = this.dono.get(origem);
    return dono === 'sempre' || (!!dono && (this.le(dono, origem) || this.le('carla', origem) || this.saiuLendo.has(`${dono} ${origem}`)));
  }
}

/** Para uma rodada maior: SORTEIO=400. */
const HISTORIAS = Number(process.env.SORTEIO) || 50;
test(`${HISTORIAS} histórias sorteadas: a leitura é a da regra simples, a cada passo, e no fim nada mais é gravado`, async () => {
  const vistos = { vale: 0, naoVale: 0, morto: 0, pelaCarla: 0, incerto: 0 };
  for (let semente = 1; semente <= HISTORIAS; semente++) {
    const sorte = sorteador(semente * 7919);
    const r = new Regra();
    const e = await empresa();
    await e.gravar('listas/secreta', lista({ espacoId: 's9' }));
    await refazer(e, 'secreta');
    const passos: string[] = [];
    const versoes: ReturnType<typeof daCarla>[] = [daCarla()];
    let n = 0;
    for (let passo = 0; passo < 10; passo++) {
      // Uma ou mais mudanças antes de o servidor olhar; depois, os avisos de todas, embaralhados e alguns repetidos.
      const avisos = new Set<string>();
      // Só pela sorte, o caso desta regra quase não aparece: metade das histórias passa por ele. Otto mexe e é rebaixado.
      const roteiro = semente % 2 && passo === 1 ? ['mexe', 'organiza'] : [];
      for (let i = 0; i < roteiro.length || i <= sorte(3); i++) {
        const uid = roteiro[i] ? 'otto' : sorte(2) ? 'carla' : 'otto';
        const origem = sorte(4) ? 'produtos' : 'secreta';
        const acao = roteiro[i] ?? ['papel', 'papel', 'organiza', 'sai', 'mexe', 'mexe', 'troca', 'remove'][sorte(8)]!;
        if (acao === 'papel' && r.dentro.has(uid)) {
          const p = r.papel[origem]!;
          if (!p.delete(uid)) p.add(uid);
          await e.mudar(`listas/${origem}`, { papeis: Object.fromEntries([...p].map((u) => [u, 'leitor'])) });
          avisos.add(origem);
        } else if (acao === 'organiza' && uid === 'otto' && r.dentro.has(uid)) {
          if (!r.organiza.delete(uid)) r.organiza.add(uid);
          await e.mudar(`membros/${uid}`, { organizador: r.organiza.has(uid) });
          avisos.add(uid);
        } else if (acao === 'sai' && avisos.size === 0) {
          // Sozinha no passo: sair logo depois de perder o papel já dependia, antes, de o servidor ter olhado no meio.
          if (r.dentro.has(uid)) {
            for (const o of ['produtos', 'secreta']) {
              if (r.removido || r.origem !== o) r.incerto.add(`${uid} ${o}`);
              else if (r.le(uid, o)) r.saiuLendo.add(`${uid} ${o}`);
            }
            r.dentro.delete(uid); r.organiza.delete(uid);
            for (const p of Object.values(r.papel)) p.delete(uid);
            await sair(e, uid);
          } else {
            for (const o of ['produtos', 'secreta']) { r.saiuLendo.delete(`${uid} ${o}`); r.incerto.delete(`${uid} ${o}`); }
            r.dentro.add(uid);
            await e.gravar(`membros/${uid}`, membro(uid));
            avisos.add(uid);
          }
          passos.push(`${acao} ${uid}`);
          break;
        } else if (['mexe', 'troca', 'remove'].includes(acao) && r.organiza.has('otto') && !r.pendente) {
          if (acao === 'troca') r.origem = r.origem === 'produtos' ? 'secreta' : 'produtos';
          if (acao === 'remove') r.removido = !r.removido;
          r.assinou = 'otto'; r.pendente = true;
          const campos = [campoRef(r.origem, 'produto', { nome: `n${n++}`, ...(r.removido && { removido: true }) })];
          await ottoMexe(e, campos);
          versoes.push(daCarla({ campos, estruturaPor: 'otto' }));
          avisos.add('pedido');
        } else continue;
        passos.push(`${acao} ${uid} ${origem}`);
      }
      if (passo === 0) avisos.add('pedido');
      const fila = [...avisos, ...[...avisos].filter(() => sorte(3) === 0)].sort(() => sorte(3) - 1);
      // Se algo derruba o Otto, a assinatura pendente é conferida já sem ele, qualquer que seja o primeiro aviso.
      r.olhar();
      for (const a of fila) {
        if (a === 'pedido') await recalcularLista(db, e.id, 'pedido', versoes.at(-1));
        else if (['carla', 'otto'].includes(a)) await conferirAssinadasPor(db, e.id, a);
        else await refazer(e, a);
      }
      passos.push('|');
      if (r.incerto.has(`${r.dono.get(r.origem)} ${r.origem}`) && !r.removido) { vistos.incerto++; break; } // a regra não decide
      for (const o of ['produtos', 'secreta']) {
        const pedido = (await e.ler('listas/pedido')).leitores;
        expect(await leem(e, o), `semente ${semente}, ${o}: ${passos.join(' ')}`).toEqual(r.vale(o) ? pedido : []);
        const dono = r.dono.get(o);
        if (r.vale(o)) { vistos.vale++; if (dono === 'otto' && !r.le('otto', o)) vistos.pelaCarla++; } else vistos.naoVale++;
      }
      if (r.morto) { vistos.morto++; break; }
    }
    // Com o campo removido, ninguém depende dele, e a situação guardada só é acertada na próxima conta.
    if (r.removido) await refazer(e, 'pedido');
    await parado(e);
  }
  process.stdout.write(`Sorteio: ${JSON.stringify(vistos)}\n`);
  // O sorteio passou por todos os casos, e quase nenhuma história parou sem resposta.
  for (const n of [vistos.vale, vistos.naoVale, vistos.morto, vistos.pelaCarla]) expect(n).toBeGreaterThan(HISTORIAS / 10);
  expect(vistos.incerto).toBeLessThan(HISTORIAS / 5);
}, 3_600_000);
