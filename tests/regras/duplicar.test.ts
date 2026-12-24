// Compartilhar, duplicar e arquivar: as funções do app, no emulador e com as regras de verdade.
import {
  collection, disableNetwork, doc, enableNetwork, getDocFromServer, getDocsFromServer, query, where, WriteBatch, type Firestore,
} from 'firebase/firestore';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { buscarItens, darBaixa, hoje, ler, type Ref } from '../../src/dados/itens';
import { arquivarLista, definirCriador, definirPapel, definirPapelEspaco, duplicarLista } from '../../src/dados/listas';
import { aoRecusar, contarPendentes, esquecerPessoa, type Operacao } from '../../src/dados/pendentes';
import type { Espaco, Historico, Item, Lista } from '../../src/dominio/tipos';
import { como, item, lista as dadosLista, montarEmpresa, semRegras, setDoc, updateDoc } from './apoio';

const falso = vi.hoisted(() => ({ db: null as unknown, auth: { currentUser: null as { uid: string } | null }, atual: null as unknown }));
vi.mock('../../src/dados/firebase', () => ({ get db() { return falso.db; }, auth: falso.auth }));
vi.mock('../../src/dados/empresa', () => ({ empresaAberta: () => falso.atual }));

let e: string;
let recusas: Operacao[];
let parar: () => void;
const ORGANIZAM = ['olga', 'otto'];
function entrar(uid: string): Firestore {
  const banco = como(uid);
  falso.db = banco;
  falso.auth.currentUser = { uid };
  const membros = new Map(['ana', 'bia', 'caio', 'nina'].map((u) => [u, { uid: u, nome: u[0]!.toUpperCase() + u.slice(1), email: '' }]));
  falso.atual = { empresa: { id: e.split('/')[1] }, eu: { uid, organizador: ORGANIZAM.includes(uid) }, membros };
  return banco;
}
beforeEach(async () => {
  e = await montarEmpresa();
  recusas = [];
  parar = aoRecusar((ops) => recusas.push(...ops));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  parar();
  for (const uid of ['olga', 'otto', 'caio', 'ana', 'nina']) esquecerPessoa(uid);
  vi.restoreAllMocks();
});
async function respondido(quantasRecusas = 0) {
  await vi.waitFor(() => expect(contarPendentes()).toBe(0), 10_000);
  expect(recusas).toHaveLength(quantasRecusas);
}
const noServidor = async <T extends { id: string }>(caminho: string) => ler<T>(await getDocFromServer(doc(como('olga'), `${e}/${caminho}`)));
const lista = (id = 'l1') => noServidor<Lista>(`listas/${id}`);
const espaco = (id = 's1') => noServidor<Espaco>(`espacos/${id}`);
const todosDe = async <T extends { id: string }>(caminho: string) =>
  (await getDocsFromServer(collection(como('olga'), `${e}/${caminho}`))).docs.map((d) => ler<T>(d));
const consegueLer = (uid: string, l = 'l1') => getDocFromServer(doc(como(uid), `${e}/listas/${l}`)).then(() => true, () => false);
const ref = (l = 'l1'): Ref => ({ empresaId: e.split('/')[1]!, listaId: l });

describe('papel na lista', () => {
  test('tirar o papel tira também de `leitores`, na mesma gravação: a pessoa perde a leitura na hora', async () => {
    entrar('olga');
    expect(await consegueLer('ana')).toBe(true);
    definirPapel(await lista(), 'ana', null);
    await respondido();
    const l = await lista();
    expect(l.papeis).toEqual({ bia: 'baixa', leo: 'leitor' });
    expect(l.leitores).toEqual(['bia', 'leo', 'eva', 'davi']);
    expect(await consegueLer('ana')).toBe(false);
  });

  test('dar e trocar papel; o mesmo papel de novo não grava', async () => {
    entrar('olga');
    definirPapel(await lista(), 'nina', 'baixa');
    definirPapel(await lista(), 'leo', 'editor');
    await respondido();
    expect(await lista()).toMatchObject({ papeis: { ana: 'editor', bia: 'baixa', leo: 'editor', nina: 'baixa' }, leitores: ['ana', 'bia', 'leo', 'eva', 'davi', 'nina'] });
    expect(await consegueLer('nina')).toBe(true);
    definirPapel(await lista(), 'nina', 'baixa');
    definirPapel(await lista(), 'caio', null);
    expect(contarPendentes()).toBe(0);
  });

  test('dois organizadores que não viram a mudança um do outro: valem as duas', async () => {
    const vista = await lista();
    entrar('olga');
    definirPapel(vista, 'nina', 'editor');
    await respondido();
    entrar('otto');
    definirPapel(vista, 'ana', null);
    await respondido();
    const l = await lista();
    expect(l.papeis).toEqual({ bia: 'baixa', leo: 'leitor', nina: 'editor' });
    expect(l.leitores).toContain('nina');
    expect(l.leitores).not.toContain('ana');
  });

  test('quem também tem acesso pelo espaço perde só o papel direto e continua lendo', async () => {
    entrar('olga');
    definirPapel(await lista(), 'bia', null);
    await respondido();
    const l = await lista();
    expect(l.papeis).not.toHaveProperty('bia');
    expect(l.leitores).toContain('bia');
    expect(await consegueLer('bia')).toBe(true);
  });

  test('quem não organiza é recusado, e o aviso diz de quem era o acesso', async () => {
    entrar('ana');
    definirPapel(await lista(), 'nina', 'editor');
    await respondido(1);
    expect(recusas[0]!.descricao).toBe('Acesso de Nina à lista Pedido');
    expect((await lista()).papeis).not.toHaveProperty('nina');
  });
});

describe('papel no espaço e quem pode criar', () => {
  test('dois organizadores sem se ver: papéis e criadores dos dois ficam', async () => {
    const visto = await espaco();
    entrar('olga');
    definirPapelEspaco(visto, 'ana', 'baixa');
    definirCriador(visto, 'ana', true);
    await respondido();
    entrar('otto');
    definirPapelEspaco(visto, 'nina', 'leitor');
    definirCriador(visto, 'nina', true);
    await respondido();
    expect(await espaco()).toMatchObject({ papeis: { ana: 'baixa', nina: 'leitor' }, criadores: ['caio', 'ana', 'nina'] });
    definirPapelEspaco(await espaco(), 'ana', null);
    definirCriador(await espaco(), 'caio', false);
    await respondido();
    expect(await espaco()).toMatchObject({ papeis: { nina: 'leitor' }, criadores: ['ana', 'nina'] });
  });

  test('repetir o que já está não grava; quem não organiza é recusado com texto claro', async () => {
    entrar('olga');
    definirPapelEspaco(await espaco(), 'ana', null);
    definirCriador(await espaco(), 'caio', true);
    expect(contarPendentes()).toBe(0);
    entrar('caio');
    definirPapelEspaco(await espaco(), 'caio', 'editor');
    definirCriador(await espaco(), 'nina', true);
    await respondido(2);
    expect(recusas.map((r) => r.descricao).sort()).toEqual(['Acesso de Caio ao espaço Fábrica', 'Criação de listas por Nina no espaço Fábrica']);
  });
});

/** Põe itens na lista l1, direto no banco. */
const porItens = (quantos: number) => semRegras(async (b) => {
  for (let i = 0; i < quantos; i++) {
    await setDoc(doc(b, `${e}/listas/l1/itens/x${i}`), item('olga', 'h0', { valores: { produto: `Sabor ${i}`, antigo: i }, pedida: 1000 + i, baixada: 500, unidade: 'caixa A', dataPedido: '2026-01-02' }));
  }
});
const agora = new Date();

describe('duplicar', () => {
  test('a organizadora leva campos com o mesmo id, grupos, unidades e itens zerados; o acesso, quem leva é o servidor', async () => {
    await semRegras((b) => updateDoc(doc(b, `${e}/listas/l1`), {
      campos: [{ id: 'produto', nome: 'Produto', tipo: 'referencia', listaRef: 'l2', ordem: 0 }, { id: 'antigo', nome: 'Antigo', tipo: 'numero', removido: true, ordem: 1 },
        { id: 'qtd', nome: 'Quantidade', tipo: 'quantidade', ordem: 2 }],
      referencias: ['l2'], agrupamento: [{ campoId: 'produto', campoRefId: 'produto' }], unidades: ['caixa A', 'balde'], temQuantidade: true, arquivada: true,
    }));
    await porItens(2);
    entrar('olga');
    const original = await lista();
    const id = duplicarLista(original, ' Pedido novo ', (await buscarItens(ref())).filter((i) => i.id !== 'i1'));
    await respondido();
    const copia = await lista(id);
    expect(copia).toMatchObject({
      nome: 'Pedido novo', espacoId: 's1', campos: original.campos, agrupamento: original.agrupamento, unidades: original.unidades, temQuantidade: true,
      referencias: ['l2'], papeis: { olga: 'editor' }, papeisEspaco: {}, leitoresRef: [], estruturaPor: 'olga', criadoPor: 'olga',
      duplicadaDe: 'l1', arquivada: false, concluidaEm: null,
    });
    expect(copia.leitores).toEqual(['olga']);
    expect(await consegueLer('ana', id)).toBe(false);

    const itens = (await todosDe<Item>(`listas/${id}/itens`)).sort((a, b) => a.pedida - b.pedida);
    expect(itens).toHaveLength(2);
    expect(itens[1]).toMatchObject({
      valores: { produto: 'Sabor 1', antigo: 1 }, pedida: 1001, baixada: 0, unidade: 'caixa A', dataPedido: hoje(), criadoPor: 'olga',
      restauradoEm: null, concluidoEm: null, excluidoEm: null,
    });
    expect(itens[1]!.criadoEm!.toDate().getTime()).toBeGreaterThan(agora.getTime());
    const registros = await todosDe<Historico>(`listas/${id}/historico`);
    expect(registros).toHaveLength(2);
    for (const r of registros) expect(r).toMatchObject({ tipo: 'criacao', silencioso: true, uid: 'olga' });
  });

  test('a lista vai sozinha e antes; 21 itens vão em 5 lotes de no máximo 5', async () => {
    await porItens(20);
    entrar('olga');
    const itens = await buscarItens(ref());
    expect(itens).toHaveLength(21);
    const lotes = new Map<unknown, number>();
    const por = WriteBatch.prototype.set;
    vi.spyOn(WriteBatch.prototype, 'set').mockImplementation(function conta(this: WriteBatch, ...a: Parameters<typeof por>) {
      lotes.set(this, (lotes.get(this) ?? 0) + 1);
      return por.apply(this, a);
    } as typeof por);
    const id = duplicarLista(await lista(), 'Cópia', itens);
    // Cada item são duas gravações: ele e o registro.
    expect([...lotes.values()]).toEqual([10, 10, 10, 10, 2]);
    expect(contarPendentes()).toBe(6);
    await respondido();
    expect(await todosDe(`listas/${id}/itens`)).toHaveLength(21);
  });

  test('sem itens, só a lista; nome vazio não grava nada', async () => {
    entrar('olga');
    const id = duplicarLista(await lista(), 'Vazia', null);
    expect(contarPendentes()).toBe(1);
    await respondido();
    expect(await todosDe(`listas/${id}/itens`)).toEqual([]);
    expect(() => duplicarLista({ ...dadosLista('olga'), id: 'l1' } as unknown as Lista, '  ', null)).toThrow(RangeError);
    expect(contarPendentes()).toBe(0);
  });

  test('quem só pode criar listas cria a cópia só para si', async () => {
    await semRegras((b) => updateDoc(doc(b, `${e}/listas/l1`), { 'papeis.caio': 'leitor', leitores: ['ana', 'caio'] }));
    entrar('caio');
    const id = duplicarLista(await lista(), 'Do Caio', await buscarItens(ref()));
    await respondido();
    expect(await lista(id)).toMatchObject({ papeis: { caio: 'editor' }, leitores: ['caio'], duplicadaDe: 'l1', estruturaPor: 'caio' });
    expect(await todosDe(`listas/${id}/itens`)).toHaveLength(1);
  });

  test('com a lista velha no aparelho, a cópia não devolve o acesso que outro organizador tirou', async () => {
    const velha = await lista();
    entrar('otto');
    definirPapel(velha, 'ana', null);
    await respondido();
    entrar('olga');
    const id = duplicarLista(velha, 'Cópia', null);
    await respondido();
    expect((await lista(id)).papeis).not.toHaveProperty('ana');
    expect(await consegueLer('ana', id)).toBe(false);
  });

  test('sem poder criar no espaço, a lista e cada lote são recusados, e cada aviso diz o que era', async () => {
    const comprido = 'Coco queimado com cobertura de chocolate branco';
    await porItens(4);
    entrar('ana');
    const itens = (await buscarItens(ref())).filter((i) => i.id !== 'i1').sort((a, b) => a.pedida - b.pedida);
    duplicarLista(await lista(), 'Da Ana', [...itens, ...['Uva', comprido].map((produto) => ({ ...itens[0]!, valores: { produto } }))]);
    await respondido(3);
    // Os itens vão na ordem da lista, em lotes de 5: o aviso de cada lote diz quais eram.
    const textos = recusas.map((r) => r.descricao);
    expect(textos.filter((t) => t === 'Criação da lista Da Ana')).toHaveLength(1);
    for (const nome of ['Coco queimado com cobertura de…', 'Sabor 0', 'Sabor 1', 'Sabor 2', 'Sabor 3', 'Uva']) expect(textos.filter((t) => /^Cópia de .* para a lista Da Ana$/.test(t) && t.includes(nome))).toHaveLength(1);
  });

  test('um item que não dá para gravar: nem a lista é criada, e tentar de novo não deixa duas', async () => {
    entrar('olga');
    const itens = await buscarItens(ref());
    const ruim = { ...itens[0]!, pedida: undefined } as unknown as Item;
    const original = await lista();
    expect(() => duplicarLista(original, 'Cópia', [...itens, ruim])).toThrow();
    expect(contarPendentes()).toBe(0);
    duplicarLista(original, 'Cópia', itens);
    await respondido();
    expect((await todosDe<Lista>('listas')).filter((l) => l.duplicadaDe === 'l1')).toHaveLength(1);
  });
});

describe('todos os itens, para duplicar', () => {
  test('abertos e concluídos, sem os excluídos', async () => {
    await semRegras(async (b) => {
      const { Timestamp } = await import('firebase/firestore');
      await setDoc(doc(b, `${e}/listas/l1/itens/feito`), item('olga', 'h0', { baixada: 6000, concluidoEm: Timestamp.now() }));
      await setDoc(doc(b, `${e}/listas/l1/itens/fora`), item('olga', 'h0', { excluidoEm: Timestamp.now() }));
    });
    entrar('leo');
    expect((await buscarItens(ref())).map((i) => i.id).sort()).toEqual(['feito', 'i1']);
  });

  test('sem internet falha, em vez de devolver só o que está no aparelho', async () => {
    const banco = entrar('ana');
    await buscarItens(ref());
    await disableNetwork(banco);
    await expect(buscarItens(ref())).rejects.toThrow();
    await enableNetwork(banco);
  });
});

test('arquivar com uma baixa feita offline no caminho: a baixa ainda é aceita', async () => {
  const banco = entrar('ana');
  const antes = (await buscarItens(ref())).find((i) => i.id === 'i1')!;
  await disableNetwork(banco);
  darBaixa(ref(), antes, 2000);
  entrar('olga');
  arquivarLista(await lista(), true);
  await vi.waitFor(async () => expect((await lista()).arquivada).toBe(true), 5000);
  await enableNetwork(banco);
  falso.auth.currentUser = { uid: 'ana' };
  await respondido();
  expect((await noServidor<Item>('listas/l1/itens/i1')).baixada).toBe(2000);
  expect((await getDocsFromServer(query(collection(como('leo'), `${e}/listas/l1/historico`), where('itemId', '==', 'i1')))).size).toBe(2);
});
