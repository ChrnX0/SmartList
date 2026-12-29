// As funções que gravam espaços e listas, no emulador e com as regras de verdade.
import { collection, doc, getDocFromServer, getDocs, query, updateDoc, where, type Firestore } from 'firebase/firestore';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ler } from '../../src/dados/itens';
import { arquivarEspaco, arquivarLista, criarEspaco, criarLista, mudarJeito, ordenarEspaco, salvarEstrutura } from '../../src/dados/listas';
import { aoRecusar, contarPendentes, esquecerPessoa, type Operacao } from '../../src/dados/pendentes';
import { arrumarCampos, arrumarLista, incluirCampo, levarCampo, mudarCampos, removerCampo, type Estrutura } from '../../src/dominio/estrutura';
import { tituloItem } from '../../src/dominio/item';
import { MODELOS } from '../../src/dominio/modelos';
import type { Campo, Espaco, Lista } from '../../src/dominio/tipos';
import { como, montarEmpresa, semRegras } from './apoio';

const falso = vi.hoisted(() => ({ db: null as unknown, auth: { currentUser: null as { uid: string } | null }, atual: null as unknown }));
vi.mock('../../src/dados/firebase', () => ({ get db() { return falso.db; }, auth: falso.auth }));
vi.mock('../../src/dados/empresa', () => ({ empresaAberta: () => falso.atual }));

let e: string;
let recusas: Operacao[];
let parar: () => void;
function entrar(uid: string): Firestore {
  const banco = como(uid);
  falso.db = banco;
  falso.auth.currentUser = { uid };
  falso.atual = { empresa: { id: e.split('/')[1] }, eu: { uid } };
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
  for (const uid of ['olga', 'otto', 'caio', 'nina']) esquecerPessoa(uid);
  vi.restoreAllMocks();
});
async function respondido(quantasRecusas = 0) {
  await vi.waitFor(() => expect(contarPendentes()).toBe(0), 5000);
  expect(recusas).toHaveLength(quantasRecusas);
}
const noServidor = async <T extends { id: string }>(caminho: string) => ler<T>(await getDocFromServer(doc(como('olga'), `${e}/${caminho}`)));
const lista = (id: string) => noServidor<Lista>(`listas/${id}`);
const texto = (id: string, mais: Partial<Campo> = {}): Campo => ({ id, nome: id, tipo: 'texto', ...mais });

test('organizadora cria espaço e, nele, lista de cada modelo; arquiva e desarquiva os dois', async () => {
  entrar('olga');
  const s = criarEspaco('Loja A');
  const ids = (['pedidoLoja', 'compras', 'manutencao', 'pedidoCliente', 'vazia'] as const).map((m) => criarLista(s, m, m));
  await respondido();
  expect((await lista(ids[0]!)).campos.map((c) => c.nome)).toEqual(['Produto', 'Tipo', 'Subtipo', 'Quantidade']);
  arquivarLista(await lista(ids[0]!), true);
  arquivarEspaco(await noServidor<Espaco>(`espacos/${s}`), true);
  await respondido();
  expect((await lista(ids[0]!)).arquivada).toBe(true);
  expect((await noServidor<Espaco>(`espacos/${s}`)).arquivado).toBe(true);
});

test('cor, ícone e lugar: nascem com a lista e mudam um a um, sem desfazer o que outra pessoa acertou', async () => {
  entrar('olga');
  const id = criarLista('s1', 'Nova', 'vazia', { cor: 3, modo: 'quadro' });
  await respondido();
  const vista = await lista(id);
  expect(vista.jeito).toEqual({ cor: 3, modo: 'quadro' });
  mudarJeito(vista, { icone: 'caixa', modo: null });
  entrar('otto');
  mudarJeito(vista, { cor: 5, lugar: 1.5 });
  await respondido();
  expect((await lista(id)).jeito).toEqual({ cor: 5, icone: 'caixa', lugar: 1.5 });
  mudarJeito(await lista('l1'), { cor: 1 }); // lista antiga, que não tem nada disto
  ordenarEspaco(await noServidor<Espaco>('espacos/s1'), 0.5);
  await respondido();
  expect((await lista('l1')).jeito).toEqual({ cor: 1 });
  expect((await noServidor<Espaco>('espacos/s1')).ordem).toBe(0.5);
});

test('quem está em `criadores` cria só no espaço liberado; quem não está, em nenhum', async () => {
  entrar('caio');
  const id = criarLista('s1', 'Pedido do Caio', 'pedidoLoja');
  await respondido();
  expect(await lista(id)).toMatchObject({ papeis: { caio: 'editor' }, leitores: ['caio'] });
  criarLista('s2', 'Fora', 'vazia');
  await respondido(1);
  entrar('nina');
  criarLista('s1', 'Fora', 'vazia');
  await respondido(2);
});

test('busca de listas: a organizadora pede todas, os outros só as suas', async () => {
  const todas = (b: Firestore) => query(collection(b, `${e}/listas`));
  expect((await getDocs(todas(como('olga')))).size).toBe(2);
  await expect(getDocs(todas(como('ana')))).rejects.toMatchObject({ code: 'permission-denied' });
  expect((await getDocs(query(collection(como('ana'), `${e}/listas`), where('leitores', 'array-contains', 'ana')))).size).toBe(1);
});

// ---------- Duas organizadoras, sem uma ver a mudança da outra ----------

const renomear = (id: string, nome: string) => (e: Estrutura) => mudarCampos(e, (c) => (c.id === id ? { ...c, nome } : c));
const nomes = (l: Lista) => l.campos.filter((c) => !c.removido).map((c) => c.nome);

/** As duas partem da mesma versão de um "Pedido de loja". Olga grava por último. Devolve como a tela mostra. */
async function asDuas(otto: (e: Estrutura) => Estrutura, olga: (e: Estrutura) => Estrutura): Promise<Lista> {
  const modelo = structuredClone(MODELOS.pedidoLoja) as Estrutura;
  await semRegras((b) => updateDoc(doc(b, `${e}/listas/l1`), { ...modelo, campos: arrumarCampos(modelo.campos) }));
  const antes = arrumarLista(await lista('l1'));
  for (const [uid, mudar] of [['otto', otto], ['olga', olga]] as const) {
    entrar(uid);
    salvarEstrutura(antes, mudar(antes));
    await respondido();
  }
  return arrumarLista(await lista('l1'));
}

describe('cada uma mexe numa coisa', () => {
  test('opções e nome que o Otto pôs em outros campos ficam', async () => {
    const l = await asDuas((x) => renomear('produto', 'Sabor')(mudarCampos(x, (c) => (c.id === 'tipo' ? { ...c, opcoes: ['Picolé', 'Massa'] } : c))), renomear('quantidade', 'Qtd'));
    expect(nomes(l)).toEqual(['Sabor', 'Tipo', 'Subtipo', 'Qtd']);
    expect(l.campos[1]!.opcoes).toEqual(['Picolé', 'Massa']);
  });

  test('campo que o Otto criou entra no fim, e o título dos itens continua o mesmo', async () => {
    const l = await asDuas((x) => incluirCampo(x, texto('Observação')), renomear('quantidade', 'Qtd'));
    expect(nomes(l)).toEqual(['Produto', 'Tipo', 'Subtipo', 'Qtd', 'Observação']);
    expect(tituloItem({ valores: { produto: 'Morango' } }, l, new Map(), new Map())).toBe('Morango');
  });

  test('os dois criam campos: ficam os dois, no fim', async () => {
    expect(nomes(await asDuas((x) => incluirCampo(x, texto('doOtto')), (x) => incluirCampo(x, texto('daOlga')))).sort()).toEqual(['Produto', 'Quantidade', 'Subtipo', 'Tipo', 'daOlga', 'doOtto']);
  });

  test('remoção feita pelo Otto não é desfeita por mudança em outro campo, e a quantidade não se contradiz', async () => {
    const l = await asDuas((x) => removerCampo(x, 'quantidade'), renomear('produto', 'Sabor'));
    expect(nomes(l)).toEqual(['Sabor', 'Tipo', 'Subtipo']);
    expect(l.temQuantidade).toBe(false);
    expect(l.campos).toHaveLength(4);
  });

  test('os dois movem campos diferentes: valem as duas mudanças', async () => {
    const l = await asDuas((x) => levarCampo(x, 'tipo', 'quantidade'), (x) => levarCampo(x, 'quantidade', 'subtipo'));
    expect(nomes(l)).toEqual(['Produto', 'Quantidade', 'Subtipo', 'Tipo']);
  });

  test('grupo que o Otto pôs fica quando a Olga só mexe em campos', async () => {
    const l = await asDuas((x) => ({ ...x, agrupamento: [{ campoId: 'subtipo' }] }), renomear('tipo', 'Linha'));
    expect(l.agrupamento).toEqual([{ campoId: 'subtipo' }]);
  });
});

test('as duas renomeiam o mesmo campo sem se ver: fica um só, com o nome gravado por último', async () => {
  const antes = await lista('l1');
  for (const [uid, nome] of [['otto', 'Item'], ['olga', 'Sabor']] as const) {
    entrar(uid);
    salvarEstrutura(antes, { ...antes, campos: [{ ...antes.campos[0]!, nome }] });
    await respondido();
  }
  expect(arrumarCampos((await lista('l1')).campos).map((c) => c.nome)).toEqual(['Sabor']);
});

test('referência é aceita e assinada; quem não organiza não muda a estrutura', async () => {
  const antes = await lista('l1');
  entrar('olga');
  salvarEstrutura(antes, { ...antes, campos: [...antes.campos, { id: 'r', nome: 'Produto', tipo: 'referencia', listaRef: 'l2', listaRefNome: 'Secreta' }] });
  await respondido();
  expect(await lista('l1')).toMatchObject({ referencias: ['l2'], estruturaPor: 'olga' });
  entrar('nina');
  salvarEstrutura(antes, { ...antes, unidades: ['kg'] });
  await respondido(1);
});
