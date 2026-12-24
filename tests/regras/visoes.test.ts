// Visões guardadas: quem vê, quem guarda, quem muda e quem apaga.
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, getDoc, getDocs, query, where, type DocumentData } from 'firebase/firestore';
import { beforeEach, describe, expect, test } from 'vitest';
import { como, deleteDoc, doc, montarEmpresa, semConta, semRegras, setDoc, updateDoc } from './apoio';

const VER = { so: { prioridade: ['1a2b'] }, ordem: { campoId: 'produto', desc: false }, esconde: ['obs'], grupos: null };
const visao = (dono: string, mais: DocumentData = {}) => ({ nome: 'Só urgentes', dono, equipe: false, ver: VER, ...mais });

let v: string;
let e: string;
beforeEach(async () => {
  e = await montarEmpresa();
  v = `${e}/listas/l1/visoes`;
  await semRegras(async (b) => {
    await setDoc(doc(b, `${v}/daAna`), visao('ana'));
    await setDoc(doc(b, `${v}/equipeAna`), visao('ana', { equipe: true }));
  });
});
const em = (uid: string, id: string) => doc(como(uid), `${v}/${id}`);

describe('ler', () => {
  test('a da equipe é de quem recebeu a lista, por ela ou pelo espaço, e de quem organiza', async () => {
    for (const uid of ['ana', 'bia', 'leo', 'eva', 'davi', 'olga']) await assertSucceeds(getDoc(em(uid, 'equipeAna')));
  });
  test('quem não recebeu a lista não lê, nem quem chega por referência', async () => {
    for (const uid of ['rita', 'nina', 'estranho']) await assertFails(getDoc(em(uid, 'equipeAna')));
    await assertFails(getDoc(doc(semConta(), `${v}/equipeAna`)));
  });
  test('a que é só de uma pessoa ninguém mais lê, nem quem organiza', async () => {
    await assertSucceeds(getDoc(em('ana', 'daAna')));
    for (const uid of ['bia', 'eva', 'olga']) await assertFails(getDoc(em(uid, 'daAna')));
  });
  test('a busca do app, em duas partes: as da equipe e as minhas', async () => {
    const daEquipe = await assertSucceeds(getDocs(query(collection(como('leo'), v), where('equipe', '==', true))));
    expect(daEquipe.docs.map((d) => d.id)).toEqual(['equipeAna']);
    const minhas = await assertSucceeds(getDocs(query(collection(como('ana'), v), where('dono', '==', 'ana'))));
    expect(minhas.docs.map((d) => d.id).sort()).toEqual(['daAna', 'equipeAna']);
  });
  test('a busca sem filtro ou pelas de outra pessoa é recusada', async () => {
    await assertFails(getDocs(collection(como('olga'), v)));
    await assertFails(getDocs(query(collection(como('leo'), v), where('dono', '==', 'ana'))));
  });
  test('a que não existe responde que não existe', async () => {
    expect((await assertSucceeds(getDoc(em('leo', 'nada')))).exists()).toBe(false);
    await assertFails(getDoc(em('nina', 'nada')));
  });
});

describe('guardar', () => {
  test('só para si: qualquer um que recebeu a lista', async () => {
    for (const uid of ['ana', 'bia', 'leo', 'davi', 'olga']) await assertSucceeds(setDoc(em(uid, `de-${uid}`), visao(uid)));
    for (const uid of ['rita', 'nina']) await assertFails(setDoc(em(uid, `de-${uid}`), visao(uid)));
  });
  test('para a equipe: editor, pela lista ou pelo espaço, e quem organiza', async () => {
    for (const uid of ['ana', 'eva', 'olga']) await assertSucceeds(setDoc(em(uid, `e-${uid}`), visao(uid, { equipe: true })));
    for (const uid of ['bia', 'leo', 'davi', 'rita', 'nina']) await assertFails(setDoc(em(uid, `e-${uid}`), visao(uid, { equipe: true })));
  });
  test('ninguém guarda em nome de outra pessoa', () => assertFails(setDoc(em('olga', 'x'), visao('ana', { equipe: true }))));
  test('quadro, galeria e calendário também se guardam; jeito que não existe, não', async () => {
    await assertSucceeds(setDoc(em('ana', 'q'), visao('ana', { ver: { ...VER, modo: 'quadro', raia: 'prioridade' } })));
    await assertSucceeds(setDoc(em('ana', 'c'), visao('ana', { ver: { ...VER, modo: 'calendario', dia: 'prazo' } })));
    for (const mais of [{ modo: 'mapa' }, { raia: 3 }, { outro: 1 }]) await assertFails(setDoc(em('ana', 'x'), visao('ana', { ver: { ...VER, ...mais } })));
  });
  test('sem filtro nenhum também vale', () =>
    assertSucceeds(setDoc(em('ana', 'x'), visao('ana', { ver: { so: {}, ordem: null, esconde: [], grupos: ['a/', 'b/c'] } }))));
  test.each<[string, DocumentData]>([
    ['nome vazio', { nome: '  ' }], ['nome comprido demais', { nome: 'x'.repeat(81) }], ['nome que não é texto', { nome: 1 }],
    ['equipe que não é sim ou não', { equipe: 'sim' }], ['campo inventado', { cor: 1 }],
    ['ver sem uma parte', { ver: { so: {}, ordem: null, esconde: [] } }], ['ver com parte inventada', { ver: { ...VER, x: 1 } }],
    ['ver que não é mapa', { ver: null }], ['filtro que não é mapa', { ver: { ...VER, so: [] } }],
    ['colunas demais', { ver: { ...VER, esconde: Array.from({ length: 101 }, String) } }],
    ['grupos que não são lista', { ver: { ...VER, grupos: 'a' } }], ['ordem que não é mapa', { ver: { ...VER, ordem: 'a' } }],
  ])('recusa %s', (_, mais) => assertFails(setDoc(em('ana', 'x'), visao('ana', mais))));
});

describe('mudar', () => {
  test('a pessoa muda a sua: nome, conteúdo e para quem aparece', async () => {
    await assertSucceeds(updateDoc(em('ana', 'daAna'), { nome: 'Urgentes', ver: { ...VER, so: {} } }));
    await assertSucceeds(updateDoc(em('ana', 'daAna'), { equipe: true }));
    await assertSucceeds(updateDoc(em('ana', 'daAna'), { equipe: false }));
  });
  test('quem organiza acerta a da equipe, mas não a tira da equipe nem troca a dona', async () => {
    await assertSucceeds(updateDoc(em('olga', 'equipeAna'), { nome: 'Outro nome' }));
    await assertFails(updateDoc(em('olga', 'equipeAna'), { equipe: false }));
    await assertFails(updateDoc(em('olga', 'equipeAna'), { dono: 'olga' }));
    await assertFails(updateDoc(em('ana', 'equipeAna'), { dono: 'eva' }));
  });
  test('os outros não mudam: nem editor, nem quem organiza na que é só da pessoa', async () => {
    for (const uid of ['eva', 'bia', 'leo']) await assertFails(updateDoc(em(uid, 'equipeAna'), { nome: 'X' }));
    for (const uid of ['eva', 'olga']) await assertFails(updateDoc(em(uid, 'daAna'), { nome: 'X' }));
  });
  test('quem não edita não passa a sua para a equipe', async () => {
    await assertSucceeds(setDoc(em('leo', 'doLeo'), visao('leo')));
    await assertFails(updateDoc(em('leo', 'doLeo'), { equipe: true }));
  });
  test('quem deixou de editar não muda mais a da equipe, mas pode guardá-la só para si', async () => {
    await semRegras((b) => updateDoc(doc(b, `${e}/listas/l1`), { 'papeis.ana': 'leitor' }));
    await assertFails(updateDoc(em('ana', 'equipeAna'), { nome: 'X' }));
    await assertSucceeds(updateDoc(em('ana', 'equipeAna'), { equipe: false }));
  });
  test('a mudança também passa pela conferência', () => assertFails(updateDoc(em('ana', 'daAna'), { nome: '' })));
});

describe('apagar', () => {
  test('a pessoa apaga a sua e quem organiza apaga a da equipe', async () => {
    await assertSucceeds(deleteDoc(em('ana', 'daAna')));
    await assertSucceeds(deleteDoc(em('olga', 'equipeAna')));
  });
  test('os outros não', async () => {
    for (const uid of ['eva', 'leo', 'nina']) await assertFails(deleteDoc(em(uid, 'equipeAna')));
    await assertFails(deleteDoc(em('olga', 'daAna')));
  });
  test('quem saiu da lista não mexe mais na sua', async () => {
    await semRegras((b) => updateDoc(doc(b, `${e}/listas/l1`), { leitores: ['bia'], papeis: { bia: 'baixa' } }));
    await assertFails(getDoc(em('ana', 'daAna')));
    await assertFails(updateDoc(em('ana', 'daAna'), { nome: 'X' }));
    await assertFails(deleteDoc(em('ana', 'daAna')));
  });
});
