/// <reference lib="dom" />
/// <reference types="vite/client" />
// O app de verdade gravando, com as regras, e os gatilhos de verdade respondendo.
import { doc, getDocFromServer, updateDoc } from 'firebase/firestore';
import { beforeEach, expect, test, vi } from 'vitest';
import { ler } from '../../src/dados/itens';
import { definirPapel, duplicarLista, salvarEstrutura } from '../../src/dados/listas';
import { contarPendentes } from '../../src/dados/pendentes';
import { arrumarLista, incluirCampo, mudarCampos, removerCampo, type Estrutura } from '../../src/dominio/estrutura';
import type { Lista } from '../../src/dominio/tipos';
import { como, montarEmpresa, semRegras } from '../regras/apoio';

const falso = vi.hoisted(() => ({ db: null as unknown, auth: { currentUser: null as { uid: string } | null }, atual: null as unknown }));
vi.mock('../../src/dados/firebase', () => ({ get db() { return falso.db; }, auth: falso.auth }));
vi.mock('../../src/dados/empresa', () => ({ empresaAberta: () => falso.atual }));

let e: string;
beforeEach(async () => { e = await montarEmpresa(); });

const lista = async (id: string) => ler<Lista>(await getDocFromServer(doc(como('olga'), `${e}/listas/${id}`)));
/** `antes` é o que a pessoa estava vendo, mesmo que o banco já tenha mudado. */
async function salvar(uid: string, antes: Lista, mudar: (e: Estrutura) => Estrutura) {
  entrar(uid);
  salvarEstrutura(antes, mudar(arrumarLista(antes)));
  await enviado();
}
function entrar(uid: string) {
  falso.db = como(uid);
  falso.auth.currentUser = { uid };
  falso.atual = { empresa: { id: e.split('/')[1] }, eu: { uid, organizador: ['olga', 'otto'].includes(uid) }, membros: new Map() };
}
const enviado = () => vi.waitFor(() => expect(contarPendentes()).toBe(0), 10_000);
const espera = (conferir: () => Promise<void>) => vi.waitFor(conferir, { timeout: 30_000, interval: 300 });
const leSecreta = (uid: string) => getDocFromServer(doc(como(uid), `${e}/listas/l2`)).then(() => true, () => false);

test('Otto renomeia o campo que puxa da Secreta e Olga, sem ver, o remove: ninguém mais lê a Secreta', async () => {
  await salvar('olga', await lista('l1'), (x) => incluirCampo(x, { id: 'r', nome: 'Item', tipo: 'referencia', listaRef: 'l2' }));
  await espera(async () => expect((await lista('l2')).leitoresRef).toContain('ana'));
  expect(await leSecreta('ana')).toBe(true);

  const vista = await lista('l1');
  await salvar('otto', vista, (x) => mudarCampos(x, (c) => (c.id === 'r' ? { ...c, nome: 'Sabor' } : c)));
  await salvar('olga', vista, (x) => removerCampo(x, 'r'));
  await espera(async () => {
    expect((await lista('l1')).campos.filter((c) => c.id === 'r')).toEqual([expect.objectContaining({ nome: 'Item', removido: true })]);
    expect((await lista('l2')).leitoresRef).toEqual([]);
  });
  expect(await leSecreta('ana')).toBe(false);

  // Caio recebe o Pedido depois.
  await semRegras((b) => updateDoc(doc(b, `${e}/listas/l1`), { 'papeis.caio': 'leitor' }));
  await espera(async () => expect((await lista('l1')).leitores).toContain('caio'));
  expect((await lista('l2')).leitoresRef).toEqual([]);
  expect(await leSecreta('caio')).toBe(false);
}, 120_000);

test('cópia feita com a lista velha no aparelho: leva o acesso de agora, sem quem saiu, e respeita o papel já dado na cópia', async () => {
  const velha = await lista('l1');
  expect(velha.papeis).toEqual({ ana: 'editor', bia: 'baixa', leo: 'leitor' });
  entrar('otto');
  definirPapel(velha, 'ana', null);
  await enviado();
  await espera(async () => expect((await lista('l1')).leitores).not.toContain('ana'));

  entrar('olga');
  const id = duplicarLista(velha, 'Cópia', null);
  definirPapel({ ...velha, id, papeis: { olga: 'editor' }, papeisEspaco: {} }, 'bia', 'editor'); // antes de o servidor olhar
  await enviado();
  await espera(async () => expect((await lista(id)).papeis).toHaveProperty('leo'));
  expect((await lista(id)).papeis).toEqual({ olga: 'editor', bia: 'editor', leo: 'leitor' });
  expect((await lista(id)).leitores).not.toContain('ana');
}, 120_000);
