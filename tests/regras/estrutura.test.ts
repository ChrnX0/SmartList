// As funções que gravam espaços e listas, no emulador e com as regras de verdade.
import { collection, doc, getDocFromServer, getDocs, limit, query, where, type Firestore } from 'firebase/firestore';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ler } from '../../src/dados/itens';
import { arquivarEspaco, arquivarLista, criarEspaco, criarLista, salvarEstrutura } from '../../src/dados/listas';
import { aoRecusar, contarPendentes, esquecerPessoa, type Operacao } from '../../src/dados/pendentes';
import { arrumarCampos } from '../../src/dominio/estrutura';
import type { Campo, Espaco, Lista } from '../../src/dominio/tipos';
import { como, montarEmpresa } from './apoio';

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

test('busca de listas: a organizadora pede todas, os outros só as suas, também com o limite usado quando a escuta fica muda', async () => {
  const todas = (b: Firestore) => query(collection(b, `${e}/listas`), limit(9999));
  expect((await getDocs(todas(como('olga')))).size).toBe(2);
  await expect(getDocs(todas(como('ana')))).rejects.toMatchObject({ code: 'permission-denied' });
  expect((await getDocs(query(collection(como('ana'), `${e}/listas`), where('leitores', 'array-contains', 'ana'), limit(9999)))).size).toBe(1);
});

test('duas organizadoras partem da mesma versão, sem uma ver a outra: ficam os campos das duas', async () => {
  const antes = await lista('l1');
  entrar('otto');
  salvarEstrutura(antes, { ...antes, campos: [...antes.campos, texto('doOtto')] });
  await respondido();
  // A Olga estava sem internet: renomeia, muda a ordem e cria um campo em cima da versão antiga.
  entrar('olga');
  salvarEstrutura(antes, { ...antes, campos: [texto('daOlga'), { ...antes.campos[0]!, nome: 'Sabor' }] });
  await respondido();
  const { campos, estruturaPor } = await lista('l1');
  expect(campos.map((c) => c.id).sort()).toEqual(['daOlga', 'doOtto', 'produto']);
  expect(campos.find((c) => c.id === 'produto')?.nome).toBe('Sabor');
  expect(estruturaPor).toBe('olga');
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
