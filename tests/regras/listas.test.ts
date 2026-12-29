import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, disableNetwork, enableNetwork, getDoc, getDocs, query, serverTimestamp, where, writeBatch, type DocumentData } from 'firebase/firestore';
import { beforeEach, describe, expect, test } from 'vitest';
import { baixar, como, deleteDoc, doc, lista, montarEmpresa, mover, novoId, semRegras, setDoc, updateDoc } from './apoio';

let e: string;
beforeEach(async () => { e = await montarEmpresa(); });
const l1 = (uid: string) => doc(como(uid), `${e}/listas/l1`);
const criar = (uid: string, mais: DocumentData = {}) => setDoc(doc(como(uid), `${e}/listas/${novoId('l')}`), lista(uid, mais));

describe('ler listas', () => {
  test('abre quem é organizador, leitor direto ou leitor por referência', async () => {
    for (const uid of ['olga', 'ana', 'bia', 'leo', 'eva', 'rita']) await assertSucceeds(getDoc(l1(uid)));
    for (const uid of ['nina', 'caio', 'estranho']) await assertFails(getDoc(l1(uid)));
    await assertFails(getDoc(doc(como('ana'), `${e}/listas/l2`)));
  });

  test('buscas: cada um recebe só as suas, e o banco recusa a busca que traria lista proibida', async () => {
    const buscar = (uid: string, campo: string, valor = uid) =>
      getDocs(query(collection(como(uid), `${e}/listas`), where(campo, 'array-contains', valor)));
    const ids = async (busca: ReturnType<typeof buscar>) => (await assertSucceeds(busca)).docs.map((d) => d.id);
    expect(await ids(buscar('ana', 'leitores'))).toEqual(['l1']);
    expect(await ids(buscar('rita', 'leitoresRef'))).toEqual(['l1']);
    expect(await ids(buscar('nina', 'leitores'))).toEqual([]);
    expect((await assertSucceeds(getDocs(collection(como('olga'), `${e}/listas`)))).size).toBe(2);
    await assertFails(getDocs(collection(como('ana'), `${e}/listas`)));
    await assertFails(buscar('nina', 'leitores', 'olga'));
    await assertFails(buscar('nina', 'leitoresRef', 'rita'));
    await assertFails(buscar('estranho', 'leitores'));
  });

  test('membro removido lê lista', async () => {
    await assertSucceeds(getDoc(l1('ana')));
    await assertSucceeds(deleteDoc(doc(como('olga'), `${e}/membros/ana`)));
    // O nome dela ainda está em `leitores` até a Cloud Function limpar; mesmo assim, perde na hora.
    await assertFails(getDoc(l1('ana')));
    await assertFails(getDocs(query(collection(como('ana'), `${e}/listas`), where('leitores', 'array-contains', 'ana'))));
    await assertFails(getDocs(collection(como('ana'), `${e}/listas/l1/itens`)));
    await assertFails(getDocs(collection(como('ana'), `${e}/listas/l1/historico`)));
  });
});

describe('criar lista', () => {
  test('organizador cria em qualquer espaço e já compartilha', async () => {
    await assertSucceeds(criar('olga'));
    await assertSucceeds(criar('olga', { espacoId: 's2', papeis: { ana: 'editor', bia: 'baixa' }, leitores: ['ana', 'bia'] }));
    await assertFails(criar('olga', { espacoId: 'nao-existe' }));
  });

  test('pedido feito offline sobrevive ao arquivamento do espaço', async () => {
    // Recusar a lista derrubaria também o item e a baixa, que vêm depois dela: a pessoa perderia tudo.
    const caio = como('caio');
    const nova = `${e}/listas/nova`;
    await disableNetwork(caio);
    const envios = [
      setDoc(doc(caio, nova), lista('caio')),
      mover(caio, nova, { uid: 'caio', tipo: 'criacao', itemId: 'i1' }),
      baixar(caio, nova, 'caio', 2000),
    ];
    await assertSucceeds(updateDoc(doc(como('olga'), `${e}/espacos/s1`), { arquivado: true }));
    await enableNetwork(caio);
    await assertSucceeds(Promise.all(envios));
    expect((await getDoc(doc(como('olga'), `${nova}/itens/i1`))).data()?.baixada).toBe(2000);
  });

  test('quem está em criadores cria só naquele espaço e só para si', async () => {
    await assertSucceeds(criar('caio'));
    await assertSucceeds(criar('caio', { duplicadaDe: 'l1' }));
    await assertFails(criar('caio', { espacoId: 's2' }));
    await assertFails(criar('ana'));
    await assertFails(criar('caio', { papeis: { caio: 'editor', ana: 'editor' } }));
    await assertFails(criar('caio', { papeis: { ana: 'editor' } }));
    await assertFails(criar('caio', { papeis: { caio: 'baixa' } }));
    await assertFails(criar('caio', { papeis: {} }));
    await assertFails(criar('caio', { leitores: ['caio', 'ana'] }));
    await assertFails(criar('caio', { leitores: [] }));
  });

  test('ninguém cria lista em empresa de que não faz parte', async () => {
    const outra = await montarEmpresa();
    await semRegras((b) => deleteDoc(doc(b, `${outra}/membros/caio`)));
    await assertFails(setDoc(doc(como('caio'), `${outra}/listas/l9`), lista('caio')));
    await assertSucceeds(setDoc(doc(como('caio'), `${e}/listas/l9`), lista('caio')));
  });

  test('ninguém se passa por outro nem preenche os campos do servidor', async () => {
    for (const uid of ['caio', 'olga']) {
      await assertFails(criar(uid, { criadoPor: 'otto' }));
      await assertFails(criar(uid, { criadoEm: new Date(0) }));
      await assertFails(criar(uid, { estruturaPor: 'otto' }));
      await assertFails(criar(uid, { estruturaPor: null })); // há campos, então precisa dizer quem os gravou
      await assertFails(criar(uid, { estruturaPor: null, campos: [], referencias: ['l2'] }));
      await assertFails(criar(uid, { papeisEspaco: { [uid]: 'editor' } }));
      await assertFails(criar(uid, { leitoresRef: [uid] }));
      await assertFails(criar(uid, { concluidaEm: serverTimestamp() }));
      await assertSucceeds(criar(uid, { estruturaPor: null, campos: [] }));
    }
  });

  test('formato da lista', async () => {
    const errados: DocumentData[] = [
      { nome: 5 }, { campos: {} }, { agrupamento: 'tipo' }, { temQuantidade: 1 }, { unidades: null },
      { papeis: { ana: 'dona' } }, { papeis: [] }, { leitores: { olga: true } }, { referencias: 'l2' },
      { duplicadaDe: 7 }, { arquivada: null }, { extra: 1 }, { jeito: 'rosa' },
    ];
    for (const errado of errados) await assertFails(criar('olga', errado));
    const { unidades: _, ...incompleta } = lista('olga');
    await assertFails(setDoc(doc(como('olga'), `${e}/listas/l8`), incompleta));
    await assertSucceeds(criar('olga'));
  });
});

describe('no máximo 100 campos', () => {
  const campos = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `c${i}`, nome: `Campo ${i}`, tipo: 'texto', ordem: i }));
  const mudar = (n: number, mais: DocumentData = {}) => updateDoc(l1('olga'), { campos: campos(n), estruturaPor: 'olga', ...mais });

  test('criar e alterar: 100 passa, 101 não', async () => {
    for (const uid of ['olga', 'caio']) {
      await assertSucceeds(criar(uid, { campos: campos(100) }));
      await assertFails(criar(uid, { campos: campos(101) }));
    }
    await assertSucceeds(mudar(100));
    await assertFails(mudar(101));
    // Com 100, ainda dá para mudar o nome de um: o app tira a versão velha e põe a nova na mesma gravação.
    const [velho, ...resto] = campos(100);
    const banco = como('olga');
    const alvo = doc(banco, `${e}/listas/l1`);
    const lote = writeBatch(banco);
    lote.update(alvo, { campos: resto, estruturaPor: 'olga' });
    lote.update(alvo, { campos: [...resto, { ...velho, nome: 'Outro' }], estruturaPor: 'olga' });
    await assertSucceeds(lote.commit());
  });

  test('lista que já passou do limite não fica presa: muda de nome, arquiva, muda o acesso e diminui, mas não cresce', async () => {
    await semRegras((b) => updateDoc(doc(b, `${e}/listas/l1`), { campos: campos(130), criadoPor: 'ana' }));
    await assertSucceeds(updateDoc(l1('olga'), { nome: 'Outro', 'papeis.nina': 'leitor', arquivada: true }));
    await assertSucceeds(updateDoc(l1('ana'), { nome: 'Da Ana', arquivada: false }));
    await assertSucceeds(updateDoc(l1('olga'), { espacoId: 's2' }));
    await assertFails(mudar(131));
    await assertSucceeds(mudar(130, { agrupamento: [{ campoId: 'c1' }] }));
    await assertSucceeds(mudar(110));
    await assertFails(mudar(111));
    await assertSucceeds(mudar(100));
    await assertFails(mudar(101));
  });
});

describe('alterar lista', () => {
  test('organizador muda estrutura e acesso', async () => {
    await assertSucceeds(updateDoc(l1('otto'), { 'papeis.nina': 'leitor', leitores: ['ana', 'nina'] }));
    await assertSucceeds(updateDoc(l1('otto'), { nome: 'Novo', espacoId: 's2', agrupamento: [{ campoId: 'produto' }], unidades: [], temQuantidade: false, arquivada: true }));
    await assertSucceeds(updateDoc(l1('otto'), { campos: [], referencias: ['l2'], estruturaPor: 'otto' }));
    await assertFails(updateDoc(l1('otto'), { 'papeis.nina': 'dona' }));
    await assertFails(updateDoc(l1('otto'), { nome: 5 }));
    await assertFails(updateDoc(l1('otto'), { espacoId: 5 }));
    await assertFails(updateDoc(l1('otto'), { espacoId: 'nao-existe' }));
    await assertSucceeds(updateDoc(l1('otto'), { espacoId: 's1' }));
    await assertFails(updateDoc(l1('otto'), { extra: 1 }));
  });

  test('quem grava campos ou referências assina com o próprio uid', async () => {
    await assertFails(updateDoc(l1('otto'), { campos: [] }));
    await assertFails(updateDoc(l1('otto'), { referencias: ['l2'] }));
    await assertFails(updateDoc(l1('otto'), { campos: [], estruturaPor: 'ana' }));
    await assertFails(updateDoc(l1('otto'), { estruturaPor: 'ana' }));
    await assertFails(updateDoc(l1('otto'), { estruturaPor: null }));
    await assertSucceeds(updateDoc(l1('otto'), { campos: [], estruturaPor: 'otto' }));
  });

  test('nem organizador muda os campos do servidor nem a origem da lista', async () => {
    for (const m of [{ papeisEspaco: {} }, { leitoresRef: [] }, { concluidaEm: serverTimestamp() }, { criadoPor: 'otto' },
      { criadoEm: serverTimestamp() }, { duplicadaDe: 'l2' }]) await assertFails(updateDoc(l1('otto'), m));
    await assertSucceeds(updateDoc(l1('otto'), { nome: 'Novo' }));
  });

  test('quem só participa da lista não muda nada nela', async () => {
    for (const uid of ['ana', 'eva', 'bia', 'leo', 'rita', 'nina', 'caio']) {
      await assertFails(updateDoc(l1(uid), { nome: 'Novo' }));
      await assertFails(updateDoc(l1(uid), { [`papeis.${uid}`]: 'editor' }));
      await assertFails(updateDoc(l1(uid), { leitores: [uid] }));
    }
    await assertSucceeds(updateDoc(l1('olga'), { nome: 'Novo' }));
  });

  test('a cara da lista é de quem organiza e de quem criou; quem só usa não muda', async () => {
    await assertSucceeds(updateDoc(l1('otto'), { 'jeito.cor': 2, 'jeito.modo': 'quadro' }));
    for (const uid of ['ana', 'bia', 'eva', 'nina']) await assertFails(updateDoc(l1(uid), { 'jeito.cor': 3 }));
    await assertFails(updateDoc(l1('otto'), { jeito: Object.fromEntries(Array.from({ length: 21 }, (_, n) => [`x${n}`, n])) }));
  });

  test('quem criou muda só nome, arquivada e a cara, enquanto tiver acesso', async () => {
    const minha = doc(como('caio'), `${e}/listas/l9`);
    await assertSucceeds(setDoc(minha, lista('caio')));
    await assertSucceeds(updateDoc(minha, { nome: 'Semana 2', arquivada: true }));
    await assertSucceeds(updateDoc(minha, { 'jeito.cor': 2 }));
    await assertFails(updateDoc(minha, { arquivada: 'sim' }));
    await assertFails(updateDoc(minha, { 'papeis.ana': 'editor' }));
    await assertFails(updateDoc(minha, { leitores: ['caio', 'ana'] }));
    await assertFails(updateDoc(minha, { campos: [], estruturaPor: 'caio' }));
    await assertFails(updateDoc(minha, { referencias: ['l2'], estruturaPor: 'caio' }));
    await assertFails(updateDoc(minha, { espacoId: 's2' }));
    await assertSucceeds(updateDoc(doc(como('olga'), `${e}/listas/l9`), { papeis: {}, leitores: [] }));
    await assertFails(updateDoc(minha, { nome: 'Semana 3' }));
  });

  test('mudar de espaço: só quem organiza, e só para um espaço que existe', async () => {
    await semRegras((b) => updateDoc(doc(b, `${e}/listas/l1`), { criadoPor: 'ana' }));
    await assertFails(updateDoc(l1('ana'), { espacoId: 's2' })); // criou e tem acesso
    await assertFails(updateDoc(l1('olga'), { espacoId: 'nao-existe' }));
    await assertSucceeds(updateDoc(l1('olga'), { espacoId: 's2' }));
  });

  test('ninguém apaga lista', async () => {
    await assertFails(deleteDoc(l1('olga')));
    await assertSucceeds(updateDoc(l1('olga'), { arquivada: true }));
  });
});

test('lista que aponta para outra sem acesso não abre a outra', async () => {
  // As regras aceitam a referência (não dá para conferir todas); quem decide se ela vale é a Cloud Function,
  // olhando `estruturaPor`. O que as regras garantem: apontar, sozinho, não dá leitura.
  await assertSucceeds(setDoc(doc(como('caio'), `${e}/listas/l9`), lista('caio', { referencias: ['l2'] })));
  await assertFails(getDoc(doc(como('caio'), `${e}/listas/l2`)));
  await assertFails(getDocs(collection(como('caio'), `${e}/listas/l2/itens`)));
  await assertFails(setDoc(doc(como('caio'), `${e}/listas/l10`), lista('caio', { referencias: ['l2'], estruturaPor: 'olga' })));
});
