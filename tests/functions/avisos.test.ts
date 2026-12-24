// Quem é avisado e com que texto. O envio é imitado: nada sai para o Google. O gatilho de verdade está em gatilhos.test.ts.
import { describe, expect, test, vi } from 'vitest';
import { limparMembro } from '../../servidor/src/acessos';
import { avisar, destinatarios, montarAviso, nomeDoItem, PRAZO, quantidadeNoTexto } from '../../servidor/src/avisos';
import { Timestamp, type DocumentData, type FidMessage } from '../../servidor/src/banco';
import { recebeAvisos } from '../../src/dominio/avisos';
import { arrumarLista, referenciasDe, referenciaSuspensa } from '../../src/dominio/estrutura';
import { tituloItem } from '../../src/dominio/item';
import { mostrarQuantidade } from '../../src/dominio/quantidade';
import type { Item, Lista, Membro } from '../../src/dominio/tipos';
import { campoRef, comFalha, direto as db, item, lista, novaEmpresa, type Empresa } from './apoio';

const TEXTO = { id: 'produto', nome: 'Produto', tipo: 'texto', ordem: 0 };
const QUANTIDADE = { id: 'q', nome: 'Quantidade', tipo: 'quantidade', ordem: 1 };
const registro = (mais: DocumentData = {}) => ({
  itemId: 'i1', tipo: 'baixa', quantidade: 2000, alvo: null, mudancas: null, uid: 'ana', em: Timestamp.now(), registradoEm: Timestamp.now(), silencioso: false, ...mais,
});

/** Guarda o que seria enviado. `erros`: por aparelho, o código que o Google devolveria. */
function correio(erros: Record<string, string> = {}) {
  const enviadas: FidMessage[] = [];
  const lotes: number[] = [];
  const enviar = vi.fn(async (mensagens: FidMessage[]) => {
    enviadas.push(...mensagens);
    lotes.push(mensagens.length);
    return { responses: mensagens.map(({ fid }) => (erros[fid] ? { success: false, error: { code: erros[fid]! } } : { success: true })) };
  });
  return { enviar, enviadas, lotes, para: () => enviadas.map((m) => m.data!.para).sort() };
}

/** Pedido da Loja A com Morango. Ana e Bia editam; cada pessoa tem um aparelho com o nome dela. */
async function pedido(mais: DocumentData = {}): Promise<Empresa> {
  const e = await novaEmpresa(db);
  await e.mudar('espacos/s1', { nome: 'Loja A' });
  await e.mudar('membros/ana', { nome: 'Ana' });
  await e.gravar('listas/l1', lista({ nome: 'Pedido · Loja A', campos: [TEXTO, QUANTIDADE], papeis: { ana: 'editor', bia: 'editor' }, leitores: ['ana', 'bia'], ...mais }));
  await e.gravar('listas/l1/itens/i1', item({ valores: { produto: 'Morango' } }));
  for (const uid of ['olga', 'ana', 'bia', 'caio']) await e.gravar(`membros/${uid}/aparelhos/f-${uid}`, { atualizadoEm: Timestamp.now() });
  return e;
}
const mandar = (e: Empresa, c: ReturnType<typeof correio>, h: DocumentData = registro(), banco = db) =>
  avisar(banco, { empresaId: e.id, listaId: 'l1', histId: 'h1' }, h, c.enviar);

describe('quem recebe', () => {
  const l = { id: 'l1', leitores: ['ana', 'bia'] };
  const m = (uid: string, mais: DocumentData = {}) => ({ uid, organizador: false, avisos: {}, ...mais });

  test('quem tem acesso, menos quem fez', () => {
    expect(destinatarios(l, [m('ana'), m('bia'), m('caio')], 'ana')).toEqual(['bia']);
  });
  test('quem desligou esta lista não recebe; ter desligado outra não importa', () => {
    expect(destinatarios(l, [m('bia', { avisos: { l1: false } })], 'ana')).toEqual([]);
    expect(destinatarios(l, [m('bia', { avisos: { l2: false } })], 'ana')).toEqual(['bia']);
  });
  test('quem organiza e não tem papel na lista, só se pediu', () => {
    expect(destinatarios(l, [m('olga', { organizador: true })], 'ana')).toEqual([]);
    expect(destinatarios(l, [m('olga', { organizador: true, avisos: { l1: true } })], 'ana')).toEqual(['olga']);
  });
  test('ter pedido não dá acesso a quem não tem', () => {
    expect(destinatarios(l, [m('caio', { avisos: { l1: true } })], 'ana')).toEqual([]);
  });
  test('preferência estragada conta como nenhuma', () => {
    expect(destinatarios(l, [m('bia', { avisos: null }), m('olga', { organizador: true, avisos: { l1: 'sim' } })], 'ana')).toEqual(['bia']);
  });
  test('o app mostra "ligado" para as mesmas pessoas a quem o servidor manda', () => {
    for (const organizador of [true, false]) for (const papel of [true, false]) for (const avisos of [{}, { l1: true }, { l1: false }] as Record<string, boolean>[]) {
      const eu = { uid: 'bia', organizador, avisos } as unknown as Membro;
      const la = { id: 'l1', papeis: papel ? { bia: 'leitor' } : {}, papeisEspaco: {} } as unknown as Lista;
      expect(recebeAvisos(la, eu)).toBe(destinatarios({ id: 'l1', leitores: papel ? ['bia'] : [] }, [eu], 'ana').length === 1);
    }
  });
});

describe('o texto', () => {
  const l = { nome: 'Pedido · Loja A', campos: [TEXTO, QUANTIDADE] };
  test('baixa e inclusão', () => {
    expect(montarAviso(registro(), l, { nome: 'Ana' }, 'Morango')).toEqual({ titulo: 'Pedido · Loja A', corpo: 'Ana deu baixa de 2 em Morango' });
    expect(montarAviso(registro({ tipo: 'criacao', quantidade: 0 }), l, { nome: 'Ana' }, 'Morango').corpo).toBe('Ana incluiu Morango');
  });
  test('sem nome para mostrar, não inventa nem mostra código', () => {
    expect(montarAviso(registro(), l, { nome: 'Ana' }, null).corpo).toBe('Ana deu baixa de 2 em um item');
    expect(montarAviso(registro({ tipo: 'criacao' }), l, undefined, null).corpo).toBe('Pessoa removida incluiu um item');
    expect(montarAviso(registro(), l, { nome: ' ', email: 'ana@teste.com' }, 'Uva').corpo).toBe('ana@teste.com deu baixa de 2 em Uva');
  });
  test('lista sem quantidade não fala em número', () => {
    expect(montarAviso(registro(), { nome: 'Compras', campos: [TEXTO] }, { nome: 'Ana' }, 'Leite').corpo).toBe('Ana deu baixa em Leite');
    expect(montarAviso(registro(), { nome: 'Compras', campos: [TEXTO, { ...QUANTIDADE, removido: true }] }, { nome: 'Ana' }, 'Leite').corpo).toBe('Ana deu baixa em Leite');
  });
  test('nome enorme é cortado: a mensagem do Google tem limite de tamanho', () => {
    const { corpo } = montarAviso(registro(), l, { nome: 'Ana' }, 'á'.repeat(5000));
    expect(corpo.length).toBeLessThan(200);
    expect(corpo.endsWith('…')).toBe(true);
  });
  test('a quantidade sai igual à do app', () => {
    for (const q of [1, 10, 500, 1000, 1500, 2050, 12_500, 1_250_000, 999_999_999_999, 1_000_000_000_000]) expect(quantidadeNoTexto(q)).toBe(mostrarQuantidade(q));
  });
});

describe('o nome do item é o mesmo do app', () => {
  const ref = (listaRef: string, mais: DocumentData = {}) => campoRef(listaRef, 'produto', mais);
  /** [caso, campos do pedido, referencias, campos de Produtos, nome no app] */
  const casos: [string, DocumentData[], string[], DocumentData[], string][] = [
    ['texto', [TEXTO], [], [], 'Morango'],
    ['o primeiro pela ordem, não pelo lugar no banco', [{ ...TEXTO, ordem: 5 }, { id: 'outro', nome: 'Outro', tipo: 'texto', ordem: 1 }], [], [], 'Segundo'],
    ['campo removido não conta', [{ ...TEXTO, removido: true }, { id: 'outro', nome: 'Outro', tipo: 'texto', ordem: 1 }], [], [], 'Segundo'],
    ['duas versões do campo: vale a última', [TEXTO, { id: 'outro', nome: 'Outro', tipo: 'texto', ordem: 1 }, { ...TEXTO, removido: true }], [], [], 'Segundo'],
    ['sem ordem, vale o lugar', [{ id: 'outro', nome: 'Outro', tipo: 'texto' }, { id: 'produto', nome: 'Produto', tipo: 'texto' }], [], [], 'Segundo'],
    ['só espaços', [{ id: 'vazio', nome: 'Vazio', tipo: 'texto' }], [], [], 'Sem nome'],
    ['só invisíveis', [{ id: 'invisivel', nome: 'Invisível', tipo: 'texto' }], [], [], 'Sem nome'],
    ['número no lugar do nome', [{ id: 'numero', nome: 'N', tipo: 'texto' }], [], [], 'Sem nome'],
    ['sem campo de nome', [QUANTIDADE], [], [], 'Sem nome'],
    ['puxado de outra lista', [ref('produtos')], ['produtos'], [{ id: 'n', nome: 'Nome', tipo: 'texto' }], 'Coco'],
    ['ligação suspensa: o nome não aparece', [ref('produtos')], [], [{ id: 'n', nome: 'Nome', tipo: 'texto' }], 'Sem nome'],
    ['puxado de uma lista que puxa de outra, sem ligação daqui', [ref('produtos')], ['produtos'], [ref('sabores', { id: 'n' })], 'Sem nome'],
    ['puxado de uma lista que puxa de outra, com ligação daqui', [ref('produtos'), campoRef('sabores', 'outra', { ordem: 9 })], ['produtos', 'sabores'], [ref('sabores', { id: 'n' })], 'Baunilha'],
    ['duas listas que puxam uma da outra não giram', [ref('produtos')], ['produtos'], [ref('l1', { id: 'n' })], 'Sem nome'],
  ];
  test.each(casos)('%s', async (_, campos, referencias, camposProdutos, esperado) => {
    const e = await novaEmpresa(db);
    const valores = { produto: campos[0]!.tipo === 'referencia' ? 'p1' : ' Morango ', outro: 'Segundo', vazio: '   ', invisivel: ' \u200B\u3164', numero: 3 };
    await e.gravar('listas/l1', lista({ campos, referencias }));
    await e.gravar('listas/l1/itens/i1', item({ valores }));
    await e.gravar('listas/produtos', lista({ campos: camposProdutos, referencias: ['sabores', 'l1'] }));
    await e.gravar('listas/produtos/itens/p1', item({ valores: { n: camposProdutos[0]?.tipo === 'referencia' ? (camposProdutos[0].listaRef === 'l1' ? 'i1' : 's1') : 'Coco' } }));
    await e.gravar('listas/sabores', lista({ campos: [{ id: 'n', nome: 'Nome', tipo: 'texto' }] }));
    await e.gravar('listas/sabores/itens/s1', item({ valores: { n: 'Baunilha' } }));

    // O que a tela tem em mãos: as listas que esta puxa e cuja ligação vale (useItens.ts).
    const ler = async (id: string) => arrumarLista({ id, ...(await e.ler(`listas/${id}`)) } as Lista);
    const daqui = await ler('l1');
    const suspensas = daqui.campos.filter((c) => referenciaSuspensa(c, daqui)).map((c) => c.listaRef);
    const puxadas = referenciasDe(daqui.campos).filter((id) => !suspensas.includes(id));
    const listasRef = new Map(await Promise.all(puxadas.map(async (id) => [id, await ler(id)] as const)));
    const refs = new Map(await Promise.all(puxadas.map(async (id) => {
      const itens = await db.collection(`${e.caminho}/listas/${id}/itens`).get();
      return [id, new Map(itens.docs.map((d) => [d.id, d.data() as Item]))] as const;
    })));
    const noApp = tituloItem({ valores } as unknown as Item, daqui, refs, listasRef);
    expect(noApp).toBe(esperado);
    const { nome } = await nomeDoItem(db, e.id, await e.ler('listas/l1'), item({ valores }));
    expect(nome ?? 'Sem nome').toBe(noApp);
  });
});

describe('o envio', () => {
  test('a mensagem: só dados, com o destinatário, a lista, o registro e o texto', async () => {
    const e = await pedido();
    const c = correio();
    await mandar(e, c);
    expect(c.enviadas).toEqual([{
      fid: 'f-bia',
      data: { para: 'bia', empresaId: e.id, listaId: 'l1', histId: 'h1', titulo: 'Pedido · Loja A', corpo: 'Ana deu baixa de 2 em Morango' },
      webpush: { headers: { TTL: '14400', Urgency: 'high' } },
    }]);
  });

  test.each(['estorno', 'restauracao', 'edicao', 'exclusao', 'recuperacao'])('%s não avisa', async (tipo) => {
    const e = await pedido();
    const c = correio();
    await mandar(e, c, registro({ tipo }));
    expect(c.enviar).not.toHaveBeenCalled();
  });
  test('cópia de lista não avisa; registro sem a marca, também não', async () => {
    const e = await pedido();
    const c = correio();
    await mandar(e, c, registro({ tipo: 'criacao', silencioso: true }));
    await mandar(e, c, registro({ tipo: 'criacao', silencioso: undefined as unknown as boolean }));
    expect(c.enviar).not.toHaveBeenCalled();
  });
  test('registro velho não avisa; até o prazo, sim', async () => {
    const e = await pedido();
    const c = correio();
    const ha = (ms: number) => Timestamp.fromMillis(Date.now() - ms);
    await mandar(e, c, registro({ registradoEm: ha(PRAZO + 1000) }));
    await mandar(e, c, registro({ registradoEm: null }));
    expect(c.enviar).not.toHaveBeenCalled();
    // Baixa feita ontem sem internet e enviada agora é novidade: o que conta é a hora em que chegou.
    await mandar(e, c, registro({ registradoEm: ha(PRAZO - 5000), em: ha(86_400_000) }));
    expect(c.para()).toEqual(['bia']);
  });

  test('perdeu o acesso pelo espaço e a lista ainda não foi refeita: não recebe', async () => {
    const e = await pedido({ papeis: { ana: 'editor' }, papeisEspaco: { bia: 'editor' } }); // leitores e papeisEspaco atrasados
    const c = correio();
    await mandar(e, c);
    expect(c.enviar).not.toHaveBeenCalled();
  });
  test('ganhou acesso pelo espaço e a lista ainda não foi refeita: recebe', async () => {
    const e = await pedido({ papeis: { ana: 'editor' }, leitores: ['ana'] });
    await e.mudar('espacos/s1', { papeis: { caio: 'leitor' } });
    const c = correio();
    await mandar(e, c);
    expect(c.para()).toEqual(['caio']);
  });
  test('perdeu o papel direto, com `leitores` atrasado: não recebe', async () => {
    const e = await pedido({ papeis: { ana: 'editor' }, leitores: ['ana', 'bia'] });
    const c = correio();
    await mandar(e, c);
    expect(c.enviar).not.toHaveBeenCalled();
  });
  test('saiu da empresa, com o papel e o aparelho ainda lá: não recebe', async () => {
    const e = await pedido();
    await db.doc(`${e.caminho}/membros/bia`).delete();
    const c = correio();
    await mandar(e, c);
    expect(c.enviar).not.toHaveBeenCalled();
  });
  test('papel que não existe não dá acesso', async () => {
    const e = await pedido({ papeis: { ana: 'editor', bia: 'dono' } });
    const c = correio();
    await mandar(e, c);
    expect(c.enviar).not.toHaveBeenCalled();
  });
  test('quem mudou o próprio nome aparece com o nome de agora', async () => {
    const e = await pedido();
    await e.mudar('membros/ana', { nome: 'Ana da Loja' });
    const c = correio();
    await mandar(e, c);
    expect(c.enviadas.map((m) => m.data!.corpo)).toEqual(['Ana da Loja deu baixa de 2 em Morango']);
  });
  test('organizadora sem papel recebe só depois de pedir', async () => {
    const e = await pedido();
    const antes = correio();
    await mandar(e, antes);
    expect(antes.para()).toEqual(['bia']);
    await e.mudar('membros/olga', { avisos: { l1: true } });
    const depois = correio();
    await mandar(e, depois);
    expect(depois.para()).toEqual(['bia', 'olga']);
  });

  test('nome puxado de uma lista que a pessoa não lê: ela recebe o aviso sem o nome', async () => {
    // A ligação acabou de ser gravada pelo aparelho, e o servidor ainda não a conferiu.
    const e = await pedido({ campos: [campoRef('secreta'), QUANTIDADE], referencias: ['secreta'] });
    await e.gravar('listas/secreta', lista({ papeis: { ana: 'leitor' }, leitores: ['ana'], campos: [{ id: 'n', nome: 'Nome', tipo: 'texto' }] }));
    await e.gravar('listas/secreta/itens/s1', item({ valores: { n: 'Receita secreta' } }));
    await e.mudar('listas/l1/itens/i1', { valores: { produto: 's1' } });
    await e.mudar('membros/olga', { avisos: { l1: true } });
    const corpo = async () => {
      const c = correio();
      await mandar(e, c);
      return Object.fromEntries(c.enviadas.map((m) => [m.data!.para, m.data!.corpo]));
    };
    expect(await corpo()).toEqual({ bia: 'Ana deu baixa de 2 em um item', olga: 'Ana deu baixa de 2 em Receita secreta' });

    // `leitores` e `leitoresRef` atrasados: Bia já não tem papel na secreta, nem pelo espaço dela.
    await e.mudar('listas/secreta', { leitores: ['ana', 'bia'], leitoresRef: ['ana', 'bia'] });
    expect((await corpo()).bia).toBe('Ana deu baixa de 2 em um item');
    // E o contrário: Bia acabou de ganhar o papel, na lista ou no espaço dela, e os dois ainda não sabem.
    await e.mudar('listas/secreta', { leitores: [], leitoresRef: [], papeis: { bia: 'leitor' } });
    expect((await corpo()).bia).toBe('Ana deu baixa de 2 em Receita secreta');
    await e.gravar('espacos/s2', { nome: 'Fábrica', papeis: { bia: 'leitor' } });
    await e.mudar('listas/secreta', { papeis: {}, espacoId: 's2' });
    expect((await corpo()).bia).toBe('Ana deu baixa de 2 em Receita secreta');
    await e.mudar('espacos/s2', { papeis: {} });
    expect((await corpo()).bia).toBe('Ana deu baixa de 2 em um item');

    // A ligação conferida mostra o nome a quem lê o pedido, enquanto quem a fez ler a secreta.
    const ligacao = (mais: DocumentData = {}) => e.gravar('listas/l1/servidor/referencias', { aprovadas: [{ campo: 'produto', lista: 'secreta', por: 'ana', organizador: false, assinaram: [], estado: 'vale', ...mais }] });
    await e.mudar('listas/secreta', { papeis: { ana: 'leitor' } });
    await ligacao();
    expect((await corpo()).bia).toBe('Ana deu baixa de 2 em Receita secreta');
    for (const outra of [{ estado: 'suspensa' }, { estado: 'indecisa' }, { campo: 'outro' }, { lista: 'outra' }]) {
      await ligacao(outra);
      expect((await corpo()).bia, JSON.stringify(outra)).toBe('Ana deu baixa de 2 em um item');
    }
    await ligacao();
    await e.mudar('listas/secreta', { papeis: {}, leitoresRef: ['bia'] }); // Ana perdeu a secreta agora, e a ligação ainda não foi suspensa
    expect((await corpo()).bia).toBe('Ana deu baixa de 2 em um item');
    await ligacao({ por: 'olga', organizador: true }); // de quem organiza, vale sempre
    expect((await corpo()).bia).toBe('Ana deu baixa de 2 em Receita secreta');
    await ligacao({ por: 'saiu' }); // quem saiu da empresa não derruba o que valia
    expect((await corpo()).bia).toBe('Ana deu baixa de 2 em Receita secreta');
  });

  test('ligação de quem perdeu a outra lista: o nome aparece se quem criou o pedido a lê agora, como em acessos.ts', async () => {
    const e = await pedido({ criadoPor: 'caio', campos: [campoRef('secreta'), QUANTIDADE], referencias: ['secreta'] });
    const secreta = (papeis: DocumentData) => e.gravar('listas/secreta', lista({ papeis, campos: [{ id: 'n', nome: 'Nome', tipo: 'texto' }], leitoresRef: ['bia'] }));
    await secreta({});
    await e.gravar('listas/secreta/itens/s1', item({ valores: { n: 'Receita secreta' } }));
    await e.mudar('listas/l1/itens/i1', { valores: { produto: 's1' } });
    const aparece = async () => {
      const c = correio();
      await mandar(e, c);
      return c.enviadas.find((m) => m.data!.para === 'bia')!.data!.corpo === 'Ana deu baixa de 2 em Receita secreta';
    };
    const ligacao = (mais: DocumentData = {}) => e.gravar('listas/l1/servidor/referencias', { aprovadas: [{ campo: 'produto', lista: 'secreta', por: 'ana', criador: 'caio', organizador: false, assinaram: [], estado: 'suspensa', ...mais }] });
    // `vale`: Ana perdeu a secreta e a conta ainda não foi refeita. O nome não pode depender disso.
    for (const estado of ['vale', 'suspensa', 'indecisa']) {
      await ligacao({ estado });
      await secreta({});
      expect(await aparece(), estado).toBe(false);
      await secreta({ caio: 'leitor' });
      expect(await aparece(), estado).toBe(true);
    }
    await ligacao({ campo: 'outro' });
    expect(await aparece()).toBe(false);
    // Quem criou organiza: vale. Saiu da empresa: não sustenta nada, mesmo que o papel tenha sobrado.
    await ligacao();
    await secreta({});
    await e.mudar('membros/caio', { organizador: true });
    expect(await aparece()).toBe(true);
    await secreta({ caio: 'leitor' });
    await db.doc(`${e.caminho}/membros/caio`).delete();
    expect(await aparece()).toBe(false);
  });

  test('nome que passa por duas listas: quem só lê a do meio recebe sem o nome', async () => {
    // O pedido puxa de Produtos, e o nome de Produtos vem de Sabores. As ligações ainda não foram conferidas.
    const e = await pedido({ campos: [campoRef('produtos'), campoRef('sabores', 'outra', { ordem: 9 }), QUANTIDADE], referencias: ['produtos', 'sabores'] });
    await e.gravar('listas/produtos', lista({ papeis: { bia: 'leitor' }, campos: [campoRef('sabores', 'n')], referencias: ['sabores'] }));
    await e.gravar('listas/produtos/itens/p1', item({ valores: { n: 's1' } }));
    await e.gravar('listas/sabores', lista({ campos: [{ id: 'n', nome: 'Nome', tipo: 'texto' }] }));
    await e.gravar('listas/sabores/itens/s1', item({ valores: { n: 'Receita secreta' } }));
    await e.mudar('listas/l1/itens/i1', { valores: { produto: 'p1' } });
    const paraBia = async () => {
      const c = correio();
      await mandar(e, c);
      return c.enviadas.map((m) => [m.data!.para, m.data!.corpo]);
    };
    expect(await paraBia()).toEqual([['bia', 'Ana deu baixa de 2 em um item']]);
    // Só com as duas o nome aparece; só com a última, também não.
    await e.mudar('listas/sabores', { papeis: { bia: 'leitor' } });
    expect(await paraBia()).toEqual([['bia', 'Ana deu baixa de 2 em Receita secreta']]);
    await e.mudar('listas/produtos', { papeis: {} });
    expect(await paraBia()).toEqual([['bia', 'Ana deu baixa de 2 em um item']]);
  });

  test('quem organizava e foi rebaixado para de receber, mesmo tendo pedido os avisos', async () => {
    const e = await pedido({ leitores: ['ana', 'bia', 'olga'] }); // `leitores` atrasado não pode valer
    await e.mudar('membros/olga', { avisos: { l1: true } });
    const antes = correio();
    await mandar(e, antes);
    expect(antes.para()).toEqual(['bia', 'olga']);
    await e.mudar('membros/olga', { organizador: false });
    const depois = correio();
    await mandar(e, depois);
    expect(depois.para()).toEqual(['bia']);
    // Com papel na lista ela volta a receber, como qualquer pessoa.
    await e.mudar('listas/l1', { papeis: { ana: 'editor', olga: 'leitor' } });
    const comPapel = correio();
    await mandar(e, comPapel);
    expect(comPapel.para()).toEqual(['olga']);
  });

  test('lista, item ou espaço que sumiu não derruba o envio', async () => {
    const e = await pedido();
    const c = correio();
    await db.doc(`${e.caminho}/espacos/s1`).delete();
    await db.doc(`${e.caminho}/listas/l1/itens/i1`).delete();
    await mandar(e, c);
    expect(c.enviadas[0]!.data!.corpo).toBe('Ana deu baixa de 2 em um item');
    await db.doc(`${e.caminho}/listas/l1`).delete();
    await mandar(e, c);
    expect(c.enviadas).toHaveLength(1);
  });

  test('aparelho que não existe mais é apagado; outros erros não apagam nada, e ninguém atrapalha ninguém', async () => {
    const e = await pedido();
    await e.gravar('membros/bia/aparelhos/morto', { atualizadoEm: Timestamp.now() });
    await e.gravar('membros/bia/aparelhos/fora', { atualizadoEm: Timestamp.now() });
    const c = correio({ morto: 'messaging/installation-id-not-registered', fora: 'messaging/server-unavailable' });
    expect(await mandar(e, c)).toEqual({ 'messaging/server-unavailable': 1 });
    expect(c.enviadas.map((m) => m.fid).sort()).toEqual(['f-bia', 'fora', 'morto']);
    expect(await e.existe('membros/bia/aparelhos/morto')).toBe(false);
    expect(await e.existe('membros/bia/aparelhos/fora')).toBe(true);
    expect(await e.existe('membros/bia/aparelhos/f-bia')).toBe(true);
  });

  test('mais de 500 aparelhos vão em lotes, e um lote que falha não segura o outro', async () => {
    const e = await pedido();
    const lote = db.batch();
    for (let i = 0; i < 499; i++) lote.set(db.doc(`${e.caminho}/membros/bia/aparelhos/a${i}`), { atualizadoEm: Timestamp.now() });
    await lote.commit();
    await e.gravar('membros/bia/aparelhos/z', { atualizadoEm: Timestamp.now() });
    const c = correio();
    c.enviar.mockRejectedValueOnce(new Error('caiu'));
    await expect(mandar(e, c)).rejects.toThrow('caiu');
    expect(c.enviar).toHaveBeenCalledTimes(2);
    expect(c.enviar.mock.calls.map(([m]) => m.length)).toEqual([500, 1]);
    expect(c.lotes).toEqual([1]);
  });
});

test('remover da empresa apaga os aparelhos primeiro, mesmo que o resto falhe', async () => {
  const e = await pedido();
  await db.doc(`${e.caminho}/membros/bia`).delete();
  await expect(limparMembro(comFalha(db, 1), e.id, 'bia')).rejects.toThrow('falha de propósito');
  expect(await e.existe('membros/bia/aparelhos/f-bia')).toBe(false);
  expect(await e.existe('membros/ana/aparelhos/f-ana')).toBe(true);
});
