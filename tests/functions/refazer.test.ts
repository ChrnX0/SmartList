// A rotina da madrugada. Aqui nenhum gatilho roda: é como se todos os avisos tivessem se perdido.
import { beforeEach, describe, expect, test } from 'vitest';
import { recalcularLista } from '../../servidor/src/acessos';
import { FieldValue, type Firestore } from '../../servidor/src/banco';
import { refazerTudo } from '../../servidor/src/refazer';
import { campoRef, comPausa, convite, daRotina as db, espaco, item, lista, membro, novaEmpresa, type Empresa } from './apoio';

/** Os convites e cadastros dos testes são de agora: para o aviso já estar perdido, a rotina roda "depois de amanhã". */
const depois = () => new Date(Date.now() + 48 * 3_600_000);
const rodar = (banco: Firestore = db, quando = depois()) => refazerTudo(banco, quando);

// A rotina passa por todas as empresas: cada teste começa sem nenhuma.
beforeEach(async () => { await db.recursiveDelete(db.collection('empresas')); }, 60_000);

/** A hora da última gravação de cada documento da empresa: igual antes e depois, nada foi gravado. */
async function gravacoes(e: Empresa): Promise<Record<string, unknown>> {
  const horas: Record<string, unknown> = {};
  const descer = async (doc: FirebaseFirestore.DocumentReference) => {
    horas[doc.path] = (await doc.get()).updateTime?.valueOf();
    for (const c of await doc.listCollections()) for (const d of await c.listDocuments()) await descer(d);
  };
  await descer(db.doc(e.caminho));
  return horas;
}

/** Só aparece na busca de empresas quem tem o documento da empresa. */
async function empresa(): Promise<Empresa> {
  const e = await novaEmpresa(db);
  await db.doc(e.caminho).set({ nome: 'Sorvetes Teste' });
  return e;
}

/** O mesmo banco, com defeito em tudo que passa por `trecho`. O erro traz um e-mail, como o do banco de verdade. */
const comDefeito = (trecho: string) => new Proxy(db, {
  get(alvo, nome) {
    if (nome === 'doc') {
      return (c: string) => {
        if (c.includes(trecho)) throw Object.assign(new Error(`caminho ${c} de nina@teste.com`), { code: 7 });
        return alvo.doc(c);
      };
    }
    const valor = Reflect.get(alvo, nome, alvo) as unknown;
    return typeof valor === 'function' ? valor.bind(alvo) : valor;
  },
});

describe('conserta o que os avisos perdidos deixaram errado', () => {
  test('acesso pelo espaço, papel direto e referência', async () => {
    const e = await empresa();
    await e.mudar('espacos/s1', { papeis: { bia: 'baixa' } });
    await e.gravar('listas/produtos', lista({ espacoId: 's2' }));
    await e.gravar('listas/l1', lista({ papeis: { ana: 'editor' }, campos: [campoRef('produtos')] }));
    // Caio já não tem papel nenhum, mas continua lendo.
    await e.gravar('listas/l2', lista({ espacoId: 's2', leitores: ['caio'], papeisEspaco: { caio: 'editor' } }));
    expect(await rodar()).toEqual({ empresas: 1, espacos: 1, listas: 3, convites: 0, sairam: 0, falhas: {} });
    expect(await e.ler('listas/l1')).toMatchObject({ papeisEspaco: { bia: 'baixa' }, leitores: ['ana', 'bia'], referencias: ['produtos'] });
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual(['ana', 'bia']);
    expect(await e.ler('listas/l2')).toMatchObject({ papeisEspaco: {}, leitores: [] });
  });

  test('quem perdeu a leitura do destino, e quem deixou de organizar: a referência espera', async () => {
    const e = await empresa();
    await e.gravar('listas/produtos', lista({ papeis: { caio: 'leitor' } }));
    await e.gravar('listas/c1', lista({ papeis: { caio: 'editor' }, criadoPor: 'caio', estruturaPor: 'caio', campos: [campoRef('produtos')] }));
    await rodar();
    expect((await e.ler('listas/produtos')).leitoresRef).toEqual(['caio']);
    await e.mudar('listas/produtos', { papeis: {} });
    await rodar();
    expect(await e.ler('listas/produtos')).toMatchObject({ leitores: [], leitoresRef: [] });
    expect((await e.ler('listas/c1')).campos).toEqual([campoRef('produtos')]);
  });

  test('quem saiu perde papéis e aparelhos, mesmo que só os aparelhos tenham sobrado', async () => {
    const e = await empresa();
    await e.mudar('espacos/s1', { papeis: { bia: 'editor', ana: 'leitor' }, criadores: ['bia'] });
    await e.gravar('listas/l1', lista({ papeis: { bia: 'editor' }, leitores: ['bia'] }));
    for (const uid of ['bia', 'caio']) {
      await e.gravar(`membros/${uid}/aparelhos/f1`, { atualizadoEm: 1 });
      await db.doc(`${e.caminho}/membros/${uid}`).delete();
    }
    await e.gravar('membros/ana/aparelhos/f1', { atualizadoEm: 1 });
    expect((await rodar()).sairam).toBe(2);
    expect(await e.ler('espacos/s1')).toMatchObject({ papeis: { ana: 'leitor' }, criadores: [] });
    expect(await e.ler('listas/l1')).toMatchObject({ papeis: {}, papeisEspaco: { ana: 'leitor' }, leitores: ['ana'] });
    for (const uid of ['bia', 'caio']) expect(await e.existe(`membros/${uid}/aparelhos/f1`)).toBe(false);
    expect(await e.existe('membros/ana/aparelhos/f1')).toBe(true);
    expect((await rodar()).sairam).toBe(0);
  });

  test('quem saiu e só aparece como criador de um espaço também é achado', async () => {
    const e = await empresa();
    await e.mudar('espacos/s1', { criadores: ['bia', 'caio'] });
    await db.doc(`${e.caminho}/membros/bia`).delete();
    expect((await rodar()).sairam).toBe(1);
    expect((await e.ler('espacos/s1')).criadores).toEqual(['caio']);
  });
});

describe('convites', () => {
  const NINA = 'convites/nina@teste.com';
  /** Nina aceitou o convite e o aviso da entrada se perdeu: ela está na empresa sem acesso, e o convite ficou. */
  async function ninaEntrou(papeis = {}): Promise<Empresa> {
    const e = await empresa();
    for (const l of ['l1', 'l2', 'l3']) await e.gravar(`listas/${l}`, lista({ espacoId: 's2' }));
    await e.gravar(NINA, convite('nina', { papeisEspaco: { s1: 'baixa' }, papeisLista: { l1: 'baixa', l2: 'baixa' }, ...papeis }));
    await e.gravar('membros/nina', membro('nina', { email: 'Nina@Teste.com' }));
    return e;
  }

  test('aceito e não aplicado: dá os papéis e apaga o convite', async () => {
    const e = await ninaEntrou();
    expect((await rodar()).convites).toBe(1);
    expect((await e.ler('espacos/s1')).papeis).toEqual({ nina: 'baixa' });
    expect(await e.ler('listas/l1')).toMatchObject({ papeis: { nina: 'baixa' }, leitores: ['nina'] });
    expect(await e.existe(NINA)).toBe(false);
  });

  test('acesso dado à mão depois da entrada não é tirado nem rebaixado', async () => {
    const e = await ninaEntrou();
    // Cansada de esperar, a organizadora acertou tudo na tela de compartilhar.
    await e.mudar('espacos/s1', { papeis: { nina: 'editor' }, criadores: ['nina'] });
    await e.mudar('listas/l1', { papeis: { nina: 'editor' } }); // mais que o convite
    await e.mudar('listas/l3', { papeis: { nina: 'leitor' } }); // fora do convite
    await rodar();
    expect(await e.ler('espacos/s1')).toMatchObject({ papeis: { nina: 'editor' }, criadores: ['nina'] });
    expect((await e.ler('listas/l1')).papeis).toEqual({ nina: 'editor' });
    expect((await e.ler('listas/l2')).papeis).toEqual({ nina: 'baixa' });
    expect((await e.ler('listas/l3')).papeis).toEqual({ nina: 'leitor' });
    expect(await e.existe(NINA)).toBe(false);
  });

  test('o aviso da entrada chega em até 24 horas: antes de 25 a rotina espera, depois ela aplica', async () => {
    const e = await ninaEntrou();
    const entrou = (await db.doc(`${e.caminho}/membros/nina`).get()).createTime!.toMillis();
    const horasDepois = (h: number) => new Date(entrou + h * 3_600_000);
    for (const h of [0, 24.9]) {
      await rodar(db, horasDepois(h));
      expect((await e.ler('listas/l1')).papeis).toEqual({});
      expect(await e.existe(NINA)).toBe(true);
    }
    await rodar(db, horasDepois(25.1));
    expect((await e.ler('listas/l1')).papeis).toEqual({ nina: 'baixa' });
    expect(await e.existe(NINA)).toBe(false);
  });

  test.each([['de quem entrou', 'nina'], ['de quem já estava', 'bia']])('convite %s, com uma lista que falha toda noite: o papel tirado à mão volta no máximo uma vez, e nada se perde', async (_nome, uid) => {
    const e = await ninaEntrou();
    const papeisLista = { l1: 'baixa', l2: 'baixa' };
    if (uid === 'bia') await e.gravar('convites/bia@teste.com', convite('bia', { papeisLista }));
    // Um pedido dessa pessoa puxa da lista com defeito: com o convite já apagado, a ligação não pode ser cortada.
    await e.gravar('listas/c1', lista({ espacoId: 's2', papeis: { [uid]: 'editor' }, criadoPor: uid, estruturaPor: uid, campos: [campoRef('l2')] }));
    let voltas = 0;
    for (let noite = 1; noite <= 3; noite++) {
      expect((await rodar(comDefeito('/listas/l2/servidor'))).falhas[7]).toBeGreaterThan(0);
      if ((await e.ler('listas/l1')).papeis[uid]) voltas++;
      await db.doc(`${e.caminho}/listas/l1`).update({ [`papeis.${uid}`]: FieldValue.delete() });
    }
    expect(voltas).toBe(1);
    expect(await e.existe(`convites/${uid}@teste.com`)).toBe(false);
    // Sem o defeito, a rotina acerta o que faltava, mesmo sem o convite.
    expect((await rodar()).falhas).toEqual({});
    expect((await e.ler('listas/l1')).leitores).not.toContain(uid);
    expect((await e.ler('listas/l2')).leitores).toContain(uid);
    expect(await e.ler('listas/c1')).toMatchObject({ campos: [campoRef('l2')], referencias: ['l2'] });
  }, 60_000);

  test('a rotina cai logo depois de apagar o convite: a noite seguinte completa', async () => {
    const e = await ninaEntrou();
    await e.gravar('listas/doEspaco', lista());
    // Daqui em diante nada mais funciona, como numa queda.
    const caindo = new Proxy(db, {
      get(alvo, nome) {
        if (nome === 'runTransaction') {
          return async (fazer: never) => {
            if (!(await e.existe(NINA))) throw Object.assign(new Error('caiu'), { code: 7 });
            return alvo.runTransaction(fazer);
          };
        }
        const valor = Reflect.get(alvo, nome, alvo) as unknown;
        return typeof valor === 'function' ? valor.bind(alvo) : valor;
      },
    });
    await rodar(caindo);
    expect(await e.existe(NINA)).toBe(false);
    expect((await e.ler('listas/l1')).leitores).toEqual([]);
    await rodar();
    for (const l of ['l1', 'l2', 'doEspaco']) expect((await e.ler(`listas/${l}`)).leitores).toEqual(['nina']);
  });

  test('pessoa que saiu e entrou de novo no meio da soma: o convite fica para o aviso da nova entrada', async () => {
    const e = await ninaEntrou();
    let voltou = false;
    const voltando = new Proxy(db, {
      get(alvo, nome) {
        if (nome === 'runTransaction') {
          return async (fazer: never) => {
            if (!voltou) {
              voltou = true;
              await alvo.doc(`${e.caminho}/membros/nina`).delete();
              await e.gravar('membros/nina', membro('nina'));
            }
            return alvo.runTransaction(fazer);
          };
        }
        const valor = Reflect.get(alvo, nome, alvo) as unknown;
        return typeof valor === 'function' ? valor.bind(alvo) : valor;
      },
    });
    await rodar(voltando);
    expect(voltou).toBe(true);
    expect((await e.ler('listas/l1')).papeis).toEqual({});
    expect(await e.existe(NINA)).toBe(true);
  });

  test('convite feito para quem já estava é somado na hora; o de quem não entrou espera', async () => {
    const e = await empresa();
    await e.gravar('listas/l1', lista({ papeis: { bia: 'editor' } }));
    await e.gravar('convites/bia@teste.com', convite('bia', { papeisLista: { l1: 'leitor' } }));
    await e.gravar('convites/ze@teste.com', convite('ze', { papeisLista: { l1: 'leitor' } }));
    expect((await rodar(db, new Date())).convites).toBe(1);
    expect((await e.ler('listas/l1')).papeis).toEqual({ bia: 'editor' });
    expect(await e.existe('convites/bia@teste.com')).toBe(false);
    expect(await e.existe('convites/ze@teste.com')).toBe(true);
  });

  test('convite de organizador já usado na entrada sai, mesmo que a pessoa tenha sido rebaixada depois', async () => {
    const e = await ninaEntrou({ organizador: true });
    await rodar();
    expect((await e.ler('membros/nina')).organizador).toBe(false);
    expect(await e.existe(NINA)).toBe(false);
  });
});

describe('com tudo certo', () => {
  test('rodar de novo não grava nada, nem com referência suspensa, cópia ou convite à espera', async () => {
    const e = await empresa();
    await e.mudar('espacos/s1', { papeis: { bia: 'baixa' } });
    await e.gravar('listas/produtos', lista({ papeis: { caio: 'leitor' } }));
    await e.gravar('listas/secreta', lista());
    await e.gravar('listas/l1', lista({ papeis: { ana: 'editor' }, campos: [campoRef('produtos')] }));
    await e.gravar('listas/copia', lista({ campos: [campoRef('produtos')], duplicadaDe: 'l1' }));
    await e.gravar('listas/c1', lista({ papeis: { caio: 'editor' }, criadoPor: 'caio', estruturaPor: 'caio', campos: [campoRef('produtos'), campoRef('secreta', 'x')] }));
    await e.gravar('convites/ze@teste.com', convite('ze', { papeisLista: { l1: 'leitor' } }));
    await e.gravar('convites/bia@teste.com', convite('bia', { organizador: true, papeisLista: { l1: 'leitor' } }));
    await rodar();
    await e.mudar('listas/produtos', { papeis: {} });
    await rodar();
    const antes = await gravacoes(e);
    expect(Object.keys(antes).length).toBeGreaterThan(15);
    expect((await rodar()).falhas).toEqual({});
    expect(await gravacoes(e)).toEqual(antes);
  });
});

describe('falhas e corrida', () => {
  test('uma lista ou uma empresa com defeito não segura as outras; o resultado só traz números e códigos', async () => {
    const [ruim, boa] = [await empresa(), await empresa()];
    for (const e of [ruim, boa]) for (const l of ['l1', 'l2']) await e.gravar(`listas/${l}`, lista({ espacoId: 's2', papeis: { ana: 'leitor' } }));
    expect(await rodar(comDefeito(`${ruim.id}/listas/l1`))).toEqual({ empresas: 2, espacos: 2, listas: 3, convites: 0, sairam: 0, falhas: { 7: 1 } });
    expect((await ruim.ler('listas/l1')).leitores).toEqual([]);
    for (const [e, l] of [[ruim, 'l2'], [boa, 'l1'], [boa, 'l2']] as const) expect((await e.ler(`listas/${l}`)).leitores).toEqual(['ana']);

    await boa.mudar('listas/l1', { papeis: { bia: 'leitor' } });
    const tudo = await rodar(comDefeito(ruim.id));
    expect(tudo.falhas).toEqual({ 7: 3 });
    expect((await boa.ler('listas/l1')).leitores).toEqual(['bia']);
  });

  test('acesso mudado bem no meio da rotina: vale a mudança', async () => {
    const e = await empresa();
    await e.gravar('listas/l1', lista({ espacoId: 's2', papeis: { ana: 'editor' } }));
    await db.doc(`${e.caminho}/espacos/s1`).delete(); // assim a primeira transação é a da lista
    const { pausado, leu, soltar } = comPausa(db);
    const rotina = rodar(pausado);
    await leu; // a rotina já leu Ana como editora e ainda não gravou
    const mudanca = e.mudar('listas/l1', { papeis: { bia: 'leitor' } });
    await new Promise((r) => setTimeout(r, 300));
    soltar();
    await Promise.all([rotina, mudanca]);
    await recalcularLista(db, e.id, 'l1'); // o que o gatilho da mudança faz
    expect(await e.ler('listas/l1')).toMatchObject({ papeis: { bia: 'leitor' }, leitores: ['bia'] });
  }, 60_000);

  test('pessoa que volta no meio da rotina não é tratada como quem saiu', async () => {
    const e = await empresa();
    await e.gravar('listas/l1', lista({ espacoId: 's2', papeis: { nina: 'editor' }, leitores: ['nina'] }));
    await e.gravar('membros/nina/aparelhos/f1', { atualizadoEm: 1 });
    // A leitura inicial não vê Nina na empresa. O cadastro dela chega logo depois, antes da limpeza.
    let voltou = false;
    const voltando = new Proxy(db, {
      get(alvo, nome) {
        if (nome === 'doc') {
          return (c: string) => {
            const ref = alvo.doc(c);
            if (voltou || !c.endsWith('membros/nina')) return ref;
            voltou = true;
            const ler = ref.get.bind(ref);
            ref.get = async () => { await ref.set(membro('nina')); return ler(); };
            return ref;
          };
        }
        const valor = Reflect.get(alvo, nome, alvo) as unknown;
        return typeof valor === 'function' ? valor.bind(alvo) : valor;
      },
    });
    await rodar(voltando);
    expect(voltou).toBe(true);
    expect(await e.ler('listas/l1')).toMatchObject({ papeis: { nina: 'editor' }, leitores: ['nina'] });
    expect(await e.existe('membros/nina/aparelhos/f1')).toBe(true);
  });
});

describe('tamanho', () => {
  /** Conta documentos lidos e gravados, como a cobrança do Google: busca vazia ou documento que não existe custam um. */
  function contador() {
    const conta = { leituras: 0, gravacoes: 0 };
    const desfazer: (() => void)[] = [];
    const vigiar = (alvo: object, nome: string, somar: (resposta: unknown) => void) => {
      const proto = alvo as Record<string, (...a: unknown[]) => unknown>;
      const original = proto[nome]!;
      proto[nome] = function (this: unknown, ...args: unknown[]) {
        const resposta = original.apply(this, args);
        if (resposta instanceof Promise) return resposta.then((r: unknown) => { somar(r); return r; });
        somar(resposta);
        return resposta;
      };
      desfazer.push(() => { proto[nome] = original; });
    };
    const lidos = (r: unknown) => { conta.leituras += Array.isArray(r) ? r.length : Math.max(1, (r as { size?: number }).size ?? 1); };
    const colecao = db.collection('x');
    const daBusca = Object.getPrototypeOf(colecao.limit(1)) as object;
    vigiar(daBusca, 'get', lidos);
    vigiar(Object.getPrototypeOf(colecao.doc('x')) as object, 'get', lidos);
    vigiar(Object.getPrototypeOf(colecao) as object, 'listDocuments', lidos);
    vigiar(Object.getPrototypeOf(db) as object, 'getAll', lidos);
    return {
      conta, vigiarTransacao: async () => {
        await db.runTransaction(async (tx) => {
          const proto = Object.getPrototypeOf(tx) as object;
          for (const nome of ['get', 'getAll']) vigiar(proto, nome, lidos);
          for (const nome of ['set', 'update', 'delete']) vigiar(proto, nome, () => { conta.gravacoes++; });
        });
      },
      parar: () => { for (const d of desfazer) d(); },
    };
  }

  test('1 empresa, 10 pessoas e 100 listas: cabe com folga na cota gratuita, e a segunda vez não grava', async () => {
    const e = await empresa();
    const pessoas = Array.from({ length: 6 }, (_, i) => `p${i}`); // com as quatro que já existem, dez
    const lote = db.batch();
    const doc = (c: string) => db.doc(`${e.caminho}/${c}`);
    for (const uid of pessoas) lote.set(doc(`membros/${uid}`), membro(uid));
    for (let s = 1; s <= 5; s++) lote.set(doc(`espacos/s${s}`), espaco({ papeis: { [pessoas[s]!]: 'editor', ana: 'baixa' } }));
    lote.set(doc('listas/produtos'), lista({ papeis: { ana: 'leitor' } }));
    for (let i = 1; i < 100; i++) lote.set(doc(`listas/l${i}`), lista({ espacoId: `s${1 + (i % 5)}`, papeis: { bia: 'baixa' }, campos: [campoRef('produtos')] }));
    lote.set(doc('listas/l1/itens/i1'), item());
    await lote.commit();

    const c = contador();
    try {
      await c.vigiarTransacao();
      let inicio = Date.now();
      expect((await rodar()).falhas).toEqual({});
      const primeira = { ...c.conta, ms: Date.now() - inicio };
      Object.assign(c.conta, { leituras: 0, gravacoes: 0 });
      inicio = Date.now();
      expect((await rodar()).listas).toBe(100);
      const segunda = { ...c.conta, ms: Date.now() - inicio };
      process.stdout.write(`Rotina com tudo errado: ${JSON.stringify(primeira)}; com tudo certo: ${JSON.stringify(segunda)}\n`);
      expect(segunda.gravacoes).toBe(0);
      expect(segunda.leituras).toBeGreaterThan(200); // o contador funciona
      expect(segunda.leituras).toBeLessThan(2_500); // 5% das 50 mil por dia
      expect(primeira.gravacoes).toBeLessThan(1_000); // 5% das 20 mil por dia
    } finally {
      c.parar();
    }
  }, 120_000);
});
