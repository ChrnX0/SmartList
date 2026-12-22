import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {
  collection, disableNetwork, enableNetwork, getDoc, getDocs, increment, orderBy, query, serverTimestamp, Timestamp, where,
} from 'firebase/firestore';
import { beforeEach, describe, expect, test } from 'vitest';
import { MAXIMO_MILESIMOS as TETO } from '../../src/dominio/quantidade';
import {
  baixar, como, deleteDoc, doc, estornar, historico, item, montarEmpresa, mover, novoId, porMovimento, restaurar, semRegras,
  setDoc, updateDoc, writeBatch,
} from './apoio';

let l: string; // caminho da lista l1
let l2: string; // lista só da olga
beforeEach(async () => { const e = await montarEmpresa(); l = `${e}/listas/l1`; l2 = `${e}/listas/l2`; });

const lerItem = async (id = 'i1') => (await getDoc(doc(como('olga'), `${l}/itens/${id}`))).data()!;

describe('ler itens e histórico', () => {
  test('lê itens quem lê a lista', async () => {
    for (const uid of ['olga', 'ana', 'bia', 'leo', 'eva', 'rita']) {
      await assertSucceeds(getDocs(collection(como(uid), `${l}/itens`)));
      await assertSucceeds(getDoc(doc(como(uid), `${l}/itens/i1`)));
    }
    for (const uid of ['nina', 'caio', 'estranho']) await assertFails(getDocs(collection(como(uid), `${l}/itens`)));
    await assertFails(getDocs(collection(como('ana'), `${l2}/itens`)));
  });

  test('as buscas da tela da lista funcionam', async () => {
    const itens = collection(como('leo'), `${l}/itens`);
    const abertos = await assertSucceeds(getDocs(query(itens, where('excluidoEm', '==', null), where('concluidoEm', '==', null))));
    expect(abertos.size).toBe(1);
    await assertSucceeds(getDocs(query(itens, where('excluidoEm', '==', null), where('concluidoEm', '>', new Timestamp(0, 0)), orderBy('concluidoEm', 'desc'))));
  });

  test('leitoresRef lê itens mas não histórico', async () => {
    await assertSucceeds(getDocs(collection(como('rita'), `${l}/itens`)));
    await assertFails(getDocs(collection(como('rita'), `${l}/historico`)));
    await assertFails(getDoc(doc(como('rita'), `${l}/historico/h0`)));
    for (const uid of ['olga', 'leo']) await assertSucceeds(getDocs(query(collection(como(uid), `${l}/historico`), where('itemId', '==', 'i1'))));
    await assertFails(getDocs(collection(como('nina'), `${l}/historico`)));
  });
});

describe('criar item', () => {
  const criar = (uid: string, mais: Partial<Parameters<typeof mover>[2]> = {}) =>
    mover(como(uid), l, { uid, tipo: 'criacao', itemId: novoId('i'), ...mais });

  test('editor e organizador criam; os outros não', async () => {
    for (const uid of ['ana', 'eva', 'olga']) await assertSucceeds(criar(uid));
    for (const uid of ['bia', 'davi', 'leo', 'rita', 'nina', 'caio', 'estranho']) await assertFails(criar(uid));
  });

  test('item sem histórico', async () => {
    const b = como('ana');
    await assertFails(setDoc(doc(b, `${l}/itens/i9`), item('ana', 'h9')));
    await assertFails(setDoc(doc(b, `${l}/itens/i9`), item('ana', 'h0'))); // aponta para registro que já existia
    await assertFails(updateDoc(doc(b, `${l}/itens/i1`), { baixada: increment(1000) }));
    await assertFails(updateDoc(doc(b, `${l}/itens/i1`), { pedida: 9000 }));
    await assertSucceeds(criar('ana', { itemId: 'i9' }));
  });

  test('histórico sem item', async () => {
    const b = como('ana');
    await assertFails(setDoc(doc(b, `${l}/historico/h9`), historico('ana', 'criacao', 'i9')));
    await assertFails(setDoc(doc(b, `${l}/historico/h9`), historico('ana', 'baixa', 'i1', { quantidade: 1000 })));
    await assertSucceeds(baixar(b, l, 'ana', 1000, 'h9'));
  });

  test('nasce sem baixa, com pedido maior que zero e números inteiros', async () => {
    const errados = [
      { baixada: 1000 }, { baixada: -0 /* o Firestore guarda -0 como decimal */ }, { pedida: 0 }, { pedida: -1 }, { pedida: TETO + 1 }, { pedida: 2.5 }, { pedida: '6' }, { valores: 'Morango' }, { unidade: null },
      { dataPedido: '22/12/2026' }, { dataPedido: null }, { criadoPor: 'olga' }, { criadoEm: new Date(0) }, { extra: 1 },
    ];
    for (const noItem of errados) await assertFails(criar('ana', { noItem }));
    await assertFails(criar('ana', { quantidade: 1000 }));
    await assertFails(criar('ana', { quantidade: 1000, noItem: { baixada: 1000 } }));
    const semTipo = { noUltimo: { tipo: 'edicao' }, noHistorico: { tipo: 'edicao', mudancas: { pedida: { de: 1, para: 2 } } } };
    await assertFails(criar('ana', semTipo)); // item novo registrado como se fosse edição
    await assertSucceeds(criar('ana', { noItem: { pedida: 2500 } }));
    await assertSucceeds(criar('ana', { noItem: { pedida: TETO } }));
  });

  test('cliente grava concluidoEm', async () => {
    for (const campo of ['concluidoEm', 'restauradoEm', 'excluidoEm']) await assertFails(criar('ana', { noItem: { [campo]: serverTimestamp() } }));
    const concluir = { noItem: { concluidoEm: serverTimestamp() } };
    await assertFails(baixar(como('ana'), l, 'ana', 6000, undefined, concluir));
    await assertFails(mover(como('olga'), l, { uid: 'olga', tipo: 'edicao', ...concluir }));
    await assertSucceeds(baixar(como('ana'), l, 'ana', 6000));
  });

  test('não cria item em lista que não existe', async () => {
    await assertFails(mover(como('olga'), l.replace('/l1', '/fantasma'), { uid: 'olga', tipo: 'criacao', itemId: 'i9' }));
    await assertSucceeds(criar('olga'));
  });

  test('lote de 5 itens novos', async () => {
    const b = como('ana');
    const lote = writeBatch(b);
    for (let n = 0; n < 5; n++) porMovimento(b, lote, l, { uid: 'ana', tipo: 'criacao', itemId: `n${n}`, noHistorico: { silencioso: true } });
    await assertSucceeds(lote.commit());
  });
});

describe('baixa', () => {
  test('editor, só dá baixa e organizador baixam, com acesso direto ou pelo espaço', async () => {
    for (const uid of ['ana', 'bia', 'eva', 'davi', 'olga']) await assertSucceeds(baixar(como(uid), l, uid, 1000));
    expect((await lerItem()).baixada).toBe(5000);
  });

  test('leitor dá baixa', async () => {
    for (const uid of ['leo', 'rita', 'nina', 'estranho']) await assertFails(baixar(como(uid), l, uid, 1000));
    await assertSucceeds(baixar(como('bia'), l, 'bia', 1000));
  });

  test('membro removido não dá baixa', async () => {
    await assertSucceeds(baixar(como('bia'), l, 'bia', 1000));
    await semRegras((b) => deleteDoc(doc(b, `${l.split('/listas')[0]}/membros/bia`)));
    await assertFails(baixar(como('bia'), l, 'bia', 1000));
  });

  test('baixa com número diferente do histórico', async () => {
    await assertFails(baixar(como('bia'), l, 'bia', 2000, undefined, { soma: 3000 }));
    await assertFails(baixar(como('bia'), l, 'bia', 2000, undefined, { soma: 0 }));
    await assertSucceeds(baixar(como('bia'), l, 'bia', 2000));
  });

  test('só número inteiro e maior que zero; passar do pedido pode', async () => {
    await assertFails(baixar(como('bia'), l, 'bia', 0.5));
    await assertFails(baixar(como('bia'), l, 'bia', 0));
    await assertSucceeds(baixar(como('bia'), l, 'bia', 3000));
    await assertFails(baixar(como('bia'), l, 'bia', -1000));
    await assertSucceeds(baixar(como('bia'), l, 'bia', 9000));
  });

  test('uma baixa tem teto; o total baixado e a restauração não', async () => {
    await assertFails(baixar(como('bia'), l, 'bia', TETO + 1));
    await assertSucceeds(baixar(como('bia'), l, 'bia', TETO));
    await assertSucceeds(baixar(como('bia'), l, 'bia', TETO));
    await assertSucceeds(restaurar(como('ana'), l, 'ana', 2 * TETO));
  });

  test('criar e dar baixa offline, em gravações separadas', async () => {
    const ana = como('ana');
    await disableNetwork(ana);
    const envios = [
      mover(ana, l, { uid: 'ana', tipo: 'criacao', itemId: 'novo' }),
      baixar(ana, l, 'ana', 2000, 'b1', { itemId: 'novo' }),
      estornar(ana, l, 'ana', 'b1', 2000, { itemId: 'novo' }),
      baixar(ana, l, 'ana', 1000, 'b2', { itemId: 'novo' }),
    ];
    await enableNetwork(ana);
    await assertSucceeds(Promise.all(envios));
    expect((await lerItem('novo')).baixada).toBe(1000);
  });

  test('baixa em item excluído é aceita', async () => {
    // Quem estava offline não sabia da exclusão; recusar faria a pessoa perder a baixa.
    await assertSucceeds(mover(como('ana'), l, { uid: 'ana', tipo: 'exclusao', noItem: { excluidoEm: serverTimestamp() } }));
    await assertSucceeds(baixar(como('bia'), l, 'bia', 1000));
  });

  test('duas baixas offline somam', async () => {
    const [ana, bia] = [como('ana'), como('bia')];
    await assertSucceeds(baixar(ana, l, 'ana', 2000));
    await Promise.all([disableNetwork(ana), disableNetwork(bia)]);
    const envios = [baixar(ana, l, 'ana', 1000), baixar(bia, l, 'bia', 3000)];
    await Promise.all([enableNetwork(ana), enableNetwork(bia)]);
    await assertSucceeds(Promise.all(envios));
    expect((await lerItem()).baixada).toBe(6000);
  });

  test('reenvio da mesma baixa', async () => {
    const bia = como('bia');
    await assertSucceeds(baixar(bia, l, 'bia', 2000, 'b1'));
    await assertFails(baixar(bia, l, 'bia', 2000, 'b1'));
    expect((await lerItem()).baixada).toBe(2000);
  });

  test('registro antigo não serve para somar de novo', async () => {
    const bia = como('bia');
    await assertSucceeds(baixar(bia, l, 'bia', 2000, 'b1'));
    const reusar = () => updateDoc(doc(bia, `${l}/itens/i1`), {
      baixada: increment(2000), ultimo: { id: 'b1', tipo: 'baixa', uid: 'bia', em: Timestamp.now() },
    });
    await assertFails(reusar());
    await assertSucceeds(baixar(bia, l, 'bia', 1000, 'b2'));
    await assertFails(reusar());
    expect((await lerItem()).baixada).toBe(3000);
  });

  test('um registro não paga duas alterações do item no mesmo lote', async () => {
    const bia = como('bia');
    const lote = writeBatch(bia);
    porMovimento(bia, lote, l, { uid: 'bia', tipo: 'baixa', id: 'b1', quantidade: 2000 });
    lote.update(doc(bia, `${l}/itens/i1`), { baixada: increment(2000), ultimo: { id: 'b1', tipo: 'baixa', uid: 'bia', em: Timestamp.now() } });
    await assertFails(lote.commit());
    expect((await lerItem()).baixada).toBe(0);
    await assertSucceeds(baixar(bia, l, 'bia', 2000, 'b1'));
  });

  test('um registro não serve para dois itens', async () => {
    await assertSucceeds(mover(como('ana'), l, { uid: 'ana', tipo: 'criacao', itemId: 'i2' }));
    const bia = como('bia');
    const lote = writeBatch(bia);
    porMovimento(bia, lote, l, { uid: 'bia', tipo: 'baixa', id: 'b1', quantidade: 2000 });
    lote.update(doc(bia, `${l}/itens/i2`), { baixada: increment(2000), ultimo: { id: 'b1', tipo: 'baixa', uid: 'bia', em: Timestamp.now() } });
    await assertFails(lote.commit());
  });

  test('papel baixa altera pedida', async () => {
    for (const noItem of [{ pedida: 9000 }, { valores: { produto: 'Uva' } }, { unidade: 'caixa' }, { dataPedido: '2026-12-25' }]) {
      await assertFails(mover(como('bia'), l, { uid: 'bia', tipo: 'edicao', noItem }));
      await assertFails(baixar(como('bia'), l, 'bia', 1000, undefined, { noItem })); // escondido numa baixa
      await assertSucceeds(mover(como('ana'), l, { uid: 'ana', tipo: 'edicao', noItem }));
    }
  });

  test('ninguém assina no lugar de outro', async () => {
    const bia = como('bia');
    await assertFails(baixar(bia, l, 'ana', 1000));
    await assertFails(baixar(bia, l, 'bia', 1000, undefined, { noUltimo: { uid: 'ana' } }));
    await assertFails(baixar(bia, l, 'bia', 1000, undefined, { noHistorico: { uid: 'ana' } }));
    await assertFails(baixar(bia, l, 'bia', 1000, undefined, { noUltimo: { tipo: 'edicao' } }));
    await assertSucceeds(baixar(bia, l, 'bia', 1000));
  });

  test('aparelho com em no futuro é aceito', async () => {
    const em = Timestamp.fromDate(new Date('2030-01-01'));
    await assertSucceeds(baixar(como('bia'), l, 'bia', 1000, undefined, { noHistorico: { em }, noUltimo: { em } }));
    await assertFails(baixar(como('bia'), l, 'bia', 1000, undefined, { noHistorico: { em: 'amanhã' } }));
    await assertFails(baixar(como('bia'), l, 'bia', 1000, undefined, { noUltimo: { em: 'amanhã' } }));
    await assertFails(baixar(como('bia'), l, 'bia', 1000, undefined, { noHistorico: { registradoEm: em } }));
  });

  test('formato do histórico', async () => {
    const bia = como('bia');
    for (const noHistorico of [{ silencioso: null }, { alvo: 'h0' }, { mudancas: {} }, { extra: 1 }]) {
      await assertFails(baixar(bia, l, 'bia', 1000, undefined, { noHistorico }));
    }
    await assertFails(baixar(bia, l, 'bia', 1000, undefined, { noUltimo: { extra: 1 } }));
    await assertSucceeds(baixar(bia, l, 'bia', 1000));
  });

  test('só a criação pode ser silenciosa', async () => {
    const noHistorico = { silencioso: true };
    await assertFails(baixar(como('bia'), l, 'bia', 1000, undefined, { noHistorico }));
    await assertFails(mover(como('ana'), l, { uid: 'ana', tipo: 'exclusao', noItem: { excluidoEm: serverTimestamp() }, noHistorico }));
    await assertSucceeds(mover(como('ana'), l, { uid: 'ana', tipo: 'criacao', itemId: 'i5', noHistorico }));
  });

  test('lista arquivada ainda aceita a baixa feita offline', async () => {
    await assertSucceeds(updateDoc(doc(como('olga'), l), { arquivada: true }));
    await assertSucceeds(baixar(como('bia'), l, 'bia', 1000));
  });
});

describe('estorno', () => {
  test('desfaz a própria baixa; editor e organizador desfazem qualquer uma', async () => {
    for (const [autor, quem] of [['bia', 'bia'], ['davi', 'davi'], ['bia', 'ana'], ['bia', 'eva'], ['ana', 'olga']] as const) {
      const id = novoId('b');
      await assertSucceeds(baixar(como(autor), l, autor, 2000, id));
      await assertSucceeds(estornar(como(quem), l, quem, id, 2000));
    }
    expect((await lerItem()).baixada).toBe(0);
  });

  test('papel baixa desfaz baixa alheia', async () => {
    await assertSucceeds(baixar(como('ana'), l, 'ana', 2000, 'b1'));
    for (const uid of ['bia', 'davi', 'leo', 'nina']) await assertFails(estornar(como(uid), l, uid, 'b1', 2000));
    await assertSucceeds(estornar(como('ana'), l, 'ana', 'b1', 2000));
  });

  test('quem virou leitor não desfaz nem a própria baixa', async () => {
    await assertSucceeds(baixar(como('bia'), l, 'bia', 2000, 'b1'));
    await assertSucceeds(updateDoc(doc(como('olga'), l), { 'papeis.bia': 'leitor' }));
    await assertFails(estornar(como('bia'), l, 'bia', 'b1', 2000));
  });

  test('estorno repetido', async () => {
    await assertSucceeds(baixar(como('bia'), l, 'bia', 2000, 'b1'));
    await assertSucceeds(baixar(como('bia'), l, 'bia', 3000, 'b2'));
    await assertSucceeds(estornar(como('bia'), l, 'bia', 'b1', 2000));
    await assertFails(estornar(como('ana'), l, 'ana', 'b1', 2000));
    await assertFails(estornar(como('ana'), l, 'ana', 'b1', 2000, { id: 'outro-id' }));
    expect((await lerItem()).baixada).toBe(3000);
  });

  test('estorno de baixa de outro item', async () => {
    await assertSucceeds(mover(como('ana'), l, { uid: 'ana', tipo: 'criacao', itemId: 'i2' }));
    await assertSucceeds(baixar(como('bia'), l, 'bia', 2000, 'b1'));
    await assertSucceeds(baixar(como('bia'), l, 'bia', 2000, 'b2', { itemId: 'i2' }));
    await assertFails(estornar(como('bia'), l, 'bia', 'b1', 2000, { itemId: 'i2' }));
    await assertSucceeds(estornar(como('bia'), l, 'bia', 'b1', 2000));
  });

  test('valor e alvo precisam ser os da baixa', async () => {
    await assertSucceeds(baixar(como('bia'), l, 'bia', 2000, 'b1'));
    await assertSucceeds(baixar(como('bia'), l, 'bia', 2000, 'b2'));
    await assertFails(estornar(como('bia'), l, 'bia', 'b1', 1000));
    await assertFails(estornar(como('bia'), l, 'bia', 'nao-existe', 2000));
    await assertFails(estornar(como('ana'), l, 'ana', 'h0', 0)); // h0 é a criação
    await assertFails(estornar(como('bia'), l, 'bia', 'b1', 2000, { noItem: { pedida: 1 } }));
    await assertSucceeds(estornar(como('bia'), l, 'bia', 'b1', 2000));
    await assertFails(estornar(como('ana'), l, 'ana', 'estorno_b1', -2000)); // estorno não se desfaz
  });

  test('ninguém ocupa o endereço do estorno para impedir o desfazer', async () => {
    await assertSucceeds(baixar(como('ana'), l, 'ana', 2000, 'b1'));
    await assertFails(baixar(como('bia'), l, 'bia', 1000, 'estorno_b1'));
    await assertSucceeds(estornar(como('ana'), l, 'ana', 'b1', 2000));
  });
});

describe('restauração', () => {
  test('editor e organizador restauram; os outros não', async () => {
    for (const uid of ['ana', 'olga']) {
      await assertSucceeds(baixar(como('bia'), l, 'bia', 6000));
      for (const outro of ['bia', 'leo']) await assertFails(restaurar(como(outro), l, outro, 6000));
      await assertSucceeds(restaurar(como(uid), l, uid, 6000));
    }
    expect((await lerItem()).baixada).toBe(0);
  });

  test('restaurar zera: parte do baixado não vale', async () => {
    await assertSucceeds(baixar(como('bia'), l, 'bia', 6000));
    await assertFails(restaurar(como('ana'), l, 'ana', 2000));
    await assertFails(restaurar(como('ana'), l, 'ana', 7000));
    await assertSucceeds(restaurar(como('ana'), l, 'ana', 6000));
  });

  test('restauração que cruzou com a baixa de outra pessoa é recusada, e a baixa fica', async () => {
    const ana = como('ana');
    await assertSucceeds(baixar(como('bia'), l, 'bia', 6000));
    await disableNetwork(ana);
    const envio = restaurar(ana, l, 'ana', 6000); // ana viu 6000
    await assertSucceeds(baixar(como('davi'), l, 'davi', 1000));
    await Promise.all([assertFails(envio), enableNetwork(ana)]);
    const depois = await lerItem();
    expect(depois.baixada).toBe(7000);
    expect(depois.restauradoEm).toBeNull();
  });

  test('restauração repetida', async () => {
    await assertSucceeds(baixar(como('bia'), l, 'bia', 6000));
    await assertSucceeds(restaurar(como('ana'), l, 'ana', 6000));
    await assertFails(restaurar(como('ana'), l, 'ana', 6000));
  });

  test('tira do baixado, usa a hora do servidor e não muda mais nada', async () => {
    await assertSucceeds(baixar(como('bia'), l, 'bia', 6000));
    await assertFails(restaurar(como('ana'), l, 'ana', -1000));
    await assertFails(restaurar(como('ana'), l, 'ana', 6000, { tipo: 'exclusao' })); // zerar registrado como outra coisa
    await assertFails(restaurar(como('ana'), l, 'ana', 6000, { soma: 0, noItem: { baixada: -0, restauradoEm: serverTimestamp() } }));
    await assertFails(restaurar(como('ana'), l, 'ana', 6000, { noItem: {} }));
    await assertFails(restaurar(como('ana'), l, 'ana', 6000, { noItem: { restauradoEm: new Date(0) } }));
    await assertFails(restaurar(como('ana'), l, 'ana', 6000, { noItem: { restauradoEm: serverTimestamp(), pedida: 1 } }));
    await assertSucceeds(restaurar(como('ana'), l, 'ana', 6000));
  });

  test('estorno de baixa anterior à restauração', async () => {
    await assertSucceeds(baixar(como('bia'), l, 'bia', 6000, 'b1'));
    await assertSucceeds(restaurar(como('ana'), l, 'ana', 6000));
    await assertSucceeds(baixar(como('bia'), l, 'bia', 6000, 'b2'));
    await assertFails(estornar(como('ana'), l, 'ana', 'b1', 6000));
    await assertSucceeds(estornar(como('ana'), l, 'ana', 'b2', 6000));
  });
});

describe('edição, exclusão e recuperação', () => {
  const editar = (uid: string, noItem: object, mais = {}) => mover(como(uid), l, { uid, tipo: 'edicao', noItem, ...mais });

  test('editor e organizador editam', async () => {
    const mudancas = { produto: { de: 'Morango', para: 'Uva' } };
    await assertSucceeds(editar('ana', { 'valores.produto': 'Uva' }, { noHistorico: { mudancas } }));
    await assertSucceeds(editar('eva', { pedida: increment(1000) }));
    await assertSucceeds(editar('olga', { unidade: 'caixa', dataPedido: '2026-12-25' }));
    await assertFails(editar('leo', { pedida: 1000 }));
  });

  test('edição não mexe no baixado nem aceita valor inválido', async () => {
    await assertFails(editar('ana', { baixada: 3000 }));
    await assertFails(editar('ana', {}, { quantidade: 1000 }));
    for (const errado of [{ pedida: 0 }, { pedida: 1.5 }, { valores: null }, { unidade: 1 }, { dataPedido: 'hoje' }, { criadoPor: 'ana' },
      { criadoEm: serverTimestamp() }, { excluidoEm: serverTimestamp() }, { restauradoEm: serverTimestamp() }, { extra: 1 }]) {
      await assertFails(editar('ana', errado));
    }
    for (const mudancas of ['tudo', null, {}]) await assertFails(editar('ana', { pedida: 1000 }, { noHistorico: { mudancas } }));
    await assertFails(editar('ana', { pedida: TETO + 1 }));
    await assertSucceeds(editar('ana', { pedida: 1000 }));
  });

  test('excluir e recuperar', async () => {
    const excluir = (uid: string, noItem: object = { excluidoEm: serverTimestamp() }, mais = {}) => mover(como(uid), l, { uid, tipo: 'exclusao', noItem, ...mais });
    const recuperar = (uid: string, noItem: object = { excluidoEm: null }, mais = {}) => mover(como(uid), l, { uid, tipo: 'recuperacao', noItem, ...mais });
    for (const uid of ['bia', 'leo']) await assertFails(excluir(uid));
    await assertFails(excluir('ana', { excluidoEm: new Date(0) }));
    await assertFails(excluir('ana', { excluidoEm: null }));
    await assertFails(excluir('ana', { excluidoEm: serverTimestamp(), pedida: 1 }));
    await assertFails(excluir('ana', undefined, { quantidade: 1000 }));
    await assertSucceeds(excluir('ana'));
    for (const uid of ['bia', 'leo']) await assertFails(recuperar(uid));
    await assertFails(recuperar('ana', {}));
    await assertFails(recuperar('ana', { excluidoEm: null, pedida: 1 }));
    await assertFails(recuperar('ana', undefined, { quantidade: 1000 }));
    await assertSucceeds(recuperar('ana'));
  });

  test('tipo desconhecido é recusado', async () => {
    await assertFails(mover(como('olga'), l, { uid: 'olga', tipo: 'magia' as never }));
    await assertFails(mover(como('olga'), l, { uid: 'olga', tipo: 'criacao' })); // criar por cima de item existente
    await assertSucceeds(editar('olga', { pedida: 1000 }));
  });

  test('ninguém apaga item, nem altera ou apaga histórico', async () => {
    const olga = como('olga');
    await assertFails(deleteDoc(doc(olga, `${l}/itens/i1`)));
    await assertFails(deleteDoc(doc(olga, `${l}/historico/h0`)));
    await assertFails(updateDoc(doc(olga, `${l}/historico/h0`), { quantidade: 5 }));
    await assertSucceeds(getDoc(doc(olga, `${l}/historico/h0`)));
  });
});
