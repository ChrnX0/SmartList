import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, collectionGroup, getDoc, getDocs, query, serverTimestamp, where, type Firestore } from 'firebase/firestore';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import {
  baixar, como, convite, deleteDoc, doc, emailDe, espaco, membro, montarEmpresa, novoId, semConta, semRegras, setDoc, updateDoc, writeBatch,
} from './apoio';

let e: string;
beforeEach(async () => { e = await montarEmpresa(); });

describe('empresa', () => {
  const criar = (b: Firestore, uid: string, dados = {}, eu: Record<string, unknown> | null = {}) => {
    const nova = `empresas/${novoId('n')}`;
    const lote = writeBatch(b);
    lote.set(doc(b, nova), { nome: 'Nova', criadoPor: uid, criadoEm: serverTimestamp(), ...dados });
    if (eu) lote.set(doc(b, `${nova}/membros/${uid}`), membro(uid, { organizador: true, ...eu }));
    return lote.commit();
  };

  test('membro lê; quem é de fora não', async () => {
    await assertSucceeds(getDoc(doc(como('nina'), e)));
    await assertFails(getDoc(doc(como('estranho'), e)));
  });

  test('qualquer pessoa logada cria, já como organizadora', async () => {
    const zeca = como('zeca');
    await assertSucceeds(criar(zeca, 'zeca'));
    await assertFails(criar(zeca, 'zeca', {}, null)); // sem o próprio membro
    await assertFails(criar(zeca, 'zeca', {}, { organizador: false }));
    await assertFails(criar(zeca, 'zeca', {}, { email: 'outra@teste.com' }));
    await assertFails(criar(zeca, 'zeca', { criadoPor: 'olga' }));
    await assertFails(criar(zeca, 'zeca', { criadoEm: new Date(0) }));
    for (const nome of [5, '', '   ', 'a'.repeat(81)]) await assertFails(criar(zeca, 'zeca', { nome }));
    await assertSucceeds(criar(zeca, 'zeca', { nome: 'ã'.repeat(80) }));
    await assertFails(criar(zeca, 'zeca', { plano: 'extra' }));
    await assertFails(criar(semConta(), 'zeca'));
  });

  test('não dá para criar a empresa pondo outra pessoa como organizadora', async () => {
    const b = como('zeca');
    const lote = writeBatch(b);
    const nova = `empresas/${novoId('n')}`;
    lote.set(doc(b, nova), { nome: 'Nova', criadoPor: 'zeca', criadoEm: serverTimestamp() });
    lote.set(doc(b, `${nova}/membros/zeca`), membro('zeca', { organizador: true }));
    lote.set(doc(b, `${nova}/membros/olga`), membro('olga', { organizador: true }));
    await assertFails(lote.commit());
  });

  // O documento vale para o banco inteiro, e só este arquivo cria empresas passando pelas regras: não atrapalha os outros.
  describe('criação fechada pelo dono do projeto', () => {
    const gravar = (dados: object) => semRegras((b) => setDoc(doc(b, 'sistema/criacao'), dados));
    afterEach(() => semRegras((b) => deleteDoc(doc(b, 'sistema/criacao'))));

    test('fechada: ninguém cria, nem quem já organiza outra; reaberta ou sem o documento, volta', async () => {
      const [zeca, olga] = [como('zeca'), como('olga')];
      await gravar({ fechada: true });
      await assertFails(criar(zeca, 'zeca'));
      await assertFails(criar(olga, 'olga'));
      await gravar({ fechada: false });
      await assertSucceeds(criar(zeca, 'zeca'));
      await gravar({ fechada: true });
      await assertFails(criar(zeca, 'zeca'));
      await semRegras((b) => deleteDoc(doc(b, 'sistema/criacao')));
      await assertSucceeds(criar(zeca, 'zeca'));
    });

    test('documento sem o campo, ou com outro valor, não fecha nem quebra a criação', async () => {
      for (const dados of [{}, { outro: true }, { fechada: 'true' }, { fechada: 1 }, { fechada: null }, { fechada: { sim: true } }]) {
        await gravar(dados);
        await assertSucceeds(criar(como('zeca'), 'zeca'));
      }
    });

    test('nenhum outro caminho cria empresa: nem o cadastro, nem o convite, nem um pedaço dela', async () => {
      await gravar({ fechada: true });
      const zeca = como('zeca');
      const nova = `empresas/${novoId('n')}`;
      const eu = membro('zeca', { organizador: true });
      const dados = { nome: 'Nova', criadoPor: 'zeca', criadoEm: serverTimestamp() };
      await assertFails(setDoc(doc(zeca, nova), dados));
      await assertFails(setDoc(doc(zeca, nova), dados, { merge: true }));
      await assertFails(setDoc(doc(zeca, `${nova}/membros/zeca`), eu));
      await assertFails(setDoc(doc(zeca, `${nova}/convites/${emailDe('zeca')}`), convite(emailDe('zeca'), { criadoPor: 'zeca', organizador: true })));
      await assertFails(setDoc(doc(zeca, `${nova}/espacos/s1`), espaco()));
      const lote = writeBatch(zeca);
      lote.set(doc(zeca, nova), dados);
      lote.set(doc(zeca, `${nova}/membros/zeca`), eu);
      lote.set(doc(zeca, `${nova}/convites/${emailDe('bia')}`), convite(emailDe('bia'), { criadoPor: 'zeca' }));
      await assertFails(lote.commit());
      await semRegras(async (b) => {
        expect((await getDoc(doc(b, nova))).exists()).toBe(false);
        expect((await getDoc(doc(b, `${nova}/membros/zeca`))).exists()).toBe(false);
      });
    });

    test('fechada, quem já tem empresa segue igual: muda o nome, convida, e o convidado entra', async () => {
      await gravar({ fechada: true });
      await assertSucceeds(updateDoc(doc(como('olga'), e), { nome: 'Outro nome' }));
      await assertSucceeds(setDoc(doc(como('olga'), `${e}/convites/${emailDe('zeca')}`), convite(emailDe('zeca'))));
      await assertSucceeds(setDoc(doc(como('zeca'), `${e}/membros/zeca`), membro('zeca')));
    });

    test('pelo app ninguém lê, cria, muda nem apaga o documento', async () => {
      for (const b of [como('zeca'), como('olga'), semConta()]) {
        await assertFails(setDoc(doc(b, 'sistema/criacao'), { fechada: false }));
        await gravar({ fechada: true });
        await assertFails(getDoc(doc(b, 'sistema/criacao')));
        await assertFails(getDocs(collection(b, 'sistema')));
        await assertFails(updateDoc(doc(b, 'sistema/criacao'), { fechada: false }));
        await assertFails(deleteDoc(doc(b, 'sistema/criacao')));
        await semRegras((s) => deleteDoc(doc(s, 'sistema/criacao')));
      }
    });
  });

  test('organizador muda só o nome; ninguém apaga', async () => {
    await assertSucceeds(updateDoc(doc(como('olga'), e), { nome: 'Outro nome' }));
    await assertFails(updateDoc(doc(como('ana'), e), { nome: 'Outro nome' }));
    for (const nome of [5, '', '   ', 'a'.repeat(81)]) await assertFails(updateDoc(doc(como('olga'), e), { nome }));
    await assertSucceeds(updateDoc(doc(como('olga'), e), { nome: 'ã'.repeat(80) }));
    await assertFails(updateDoc(doc(como('olga'), e), { criadoPor: 'otto' }));
    await assertFails(updateDoc(doc(como('olga'), e), { criadoEm: serverTimestamp() }));
    await assertFails(deleteDoc(doc(como('olga'), e)));
  });
});

describe('membro', () => {
  const entrar = (b: Firestore, uid: string, mais = {}) => setDoc(doc(b, `${e}/membros/${uid}`), membro(uid, mais));
  const convidar = (email: string, mais = {}) => semRegras((b) => setDoc(doc(b, `${e}/convites/${email}`), convite(email, mais)));

  test('membros se veem; quem é de fora não vê ninguém', async () => {
    await assertSucceeds(getDocs(collection(como('nina'), `${e}/membros`)));
    await assertFails(getDocs(collection(como('estranho'), `${e}/membros`)));
  });

  test('busca as próprias participações em todas as empresas, e só as próprias', async () => {
    const busca = (uid: string) => getDocs(query(collectionGroup(como('nina'), 'membros'), where('uid', '==', uid)));
    const achados = await assertSucceeds(busca('nina'));
    expect(achados.docs.map((d) => d.ref.path)).toContain(`${e}/membros/nina`);
    await assertFails(busca('ana'));
    await assertFails(getDocs(collectionGroup(como('nina'), 'membros')));
    await assertFails(getDocs(query(collectionGroup(semConta(), 'membros'), where('uid', '==', 'nina'))));
  });

  test('entra quem tem convite; sem convite, não', async () => {
    await assertFails(entrar(como('zeca'), 'zeca'));
    await convidar(emailDe('zeca'));
    await assertFails(entrar(como('intruso'), 'intruso'));
    await assertSucceeds(entrar(como('zeca'), 'zeca'));
  });

  test('conta com letra maiúscula no e-mail usa o convite em minúsculas', async () => {
    await convidar(emailDe('zeca'));
    await assertSucceeds(entrar(como('zeca', { email: 'Zeca@Teste.com' }), 'zeca'));
  });

  test('convite com e-mail não verificado', async () => {
    await convidar(emailDe('zeca'));
    const b = como('zeca', { email_verified: false });
    await assertFails(entrar(b, 'zeca'));
    await assertFails(getDoc(doc(b, `${e}/convites/${emailDe('zeca')}`)));
    await assertSucceeds(entrar(como('zeca'), 'zeca'));
  });

  test('entra com o que o convite diz, sem se dar mais poder nem trocar de identidade', async () => {
    await convidar(emailDe('zeca'));
    const zeca = como('zeca');
    await assertFails(entrar(zeca, 'zeca', { organizador: true }));
    await assertFails(entrar(zeca, 'zeca', { uid: 'olga' }));
    await assertFails(entrar(zeca, 'zeca', { email: emailDe('olga') }));
    await assertFails(entrar(zeca, 'zeca', { papeis: { l1: 'editor' } }));
    await assertFails(entrar(zeca, 'zeca', { avisos: 'sim' }));
    await assertFails(entrar(zeca, 'zeca', { nome: 5 }));
    await assertFails(setDoc(doc(zeca, `${e}/membros/comparsa`), membro('zeca')));
    await assertFails(setDoc(doc(zeca, `${e}/membros/comparsa`), membro('comparsa', { email: emailDe('zeca') })));
    await convidar(emailDe('chefe'), { organizador: true });
    await assertFails(entrar(como('chefe'), 'chefe'));
    await assertSucceeds(entrar(como('chefe'), 'chefe', { organizador: true }));
  });

  test('criador da empresa que foi removido não volta sozinho', async () => {
    await assertSucceeds(deleteDoc(doc(como('otto'), `${e}/membros/olga`)));
    await assertFails(entrar(como('olga'), 'olga', { organizador: true }));
  });

  test('organizador promove e rebaixa os outros, nunca a si mesmo', async () => {
    const olga = como('olga');
    await assertSucceeds(updateDoc(doc(olga, `${e}/membros/ana`), { organizador: true }));
    await assertSucceeds(updateDoc(doc(olga, `${e}/membros/otto`), { organizador: false }));
    await assertFails(updateDoc(doc(olga, `${e}/membros/olga`), { organizador: false }));
    await assertFails(updateDoc(doc(olga, `${e}/membros/bia`), { organizador: 'sim' }));
    await assertFails(updateDoc(doc(olga, `${e}/membros/bia`), { uid: 'olga' }));
    await assertFails(updateDoc(doc(olga, `${e}/membros/bia`), { email: emailDe('olga') }));
  });

  test('membro se promove a organizador', async () => {
    const ana = doc(como('ana'), `${e}/membros/ana`);
    await assertFails(updateDoc(ana, { organizador: true }));
    await assertFails(updateDoc(ana, { nome: 'Ana', organizador: true }));
    await assertFails(setDoc(ana, membro('ana', { organizador: true })));
    await assertFails(updateDoc(doc(como('ana'), `${e}/membros/bia`), { organizador: true }));
    await assertSucceeds(updateDoc(ana, { nome: 'Ana' }));
  });

  test('a própria pessoa muda só nome, foto e avisos', async () => {
    const ana = doc(como('ana'), `${e}/membros/ana`);
    await assertSucceeds(updateDoc(ana, { nome: 'Ana', fotoUrl: 'https://exemplo.com/a.png', 'avisos.l1': false }));
    await assertFails(updateDoc(ana, { email: 'nova@teste.com' }));
    await assertFails(updateDoc(ana, { uid: 'bia' }));
    await assertFails(updateDoc(ana, { fotoUrl: null }));
    await assertFails(updateDoc(ana, { 'avisos.l1': 'talvez' }));
    await assertFails(updateDoc(ana, { extra: 1 }));
    await assertFails(updateDoc(doc(como('bia'), `${e}/membros/ana`), { nome: 'Outra' }));
    // O nome sozinho, como o app faz; com o cargo junto, nem quem já organiza.
    await assertSucceeds(updateDoc(ana, { nome: 'Ana da Loja' }));
    await assertFails(updateDoc(ana, { nome: 'Ana', organizador: true }));
    const olga = doc(como('olga'), `${e}/membros/olga`);
    await assertSucceeds(updateDoc(olga, { nome: 'Olga da Loja' }));
    await assertFails(updateDoc(olga, { nome: 'Olga', organizador: false }));
  });

  test('organizador remove os outros, menos a si mesmo', async () => {
    await assertSucceeds(deleteDoc(doc(como('olga'), `${e}/membros/ana`)));
    await assertFails(deleteDoc(doc(como('olga'), `${e}/membros/olga`)));
    await assertFails(deleteDoc(doc(como('bia'), `${e}/membros/leo`)));
    await assertFails(deleteDoc(doc(como('bia'), `${e}/membros/bia`)));
  });

  test('pessoa removida não volta por um convite que ficou para trás', async () => {
    // Otto se convida antes de ser removido; Ana já era membro e recebeu convite.
    const [olga, otto] = [como('olga'), como('otto')];
    await assertSucceeds(setDoc(doc(otto, `${e}/convites/${emailDe('otto')}`), convite(emailDe('otto'), { organizador: true, criadoPor: 'otto' })));
    await convidar(emailDe('ana'));
    for (const uid of ['otto', 'ana']) {
      await assertFails(deleteDoc(doc(olga, `${e}/membros/${uid}`))); // convite pendente
      const lote = writeBatch(olga);
      lote.delete(doc(olga, `${e}/membros/${uid}`));
      lote.delete(doc(olga, `${e}/convites/${emailDe(uid)}`));
      await assertSucceeds(lote.commit());
      await assertFails(entrar(como(uid), uid, { organizador: uid === 'otto' }));
    }
    await assertSucceeds(deleteDoc(doc(olga, `${e}/membros/bia`))); // sem convite
    // O app manda sempre os dois no lote, mesmo sem saber se há convite.
    const lote = writeBatch(olga);
    lote.delete(doc(olga, `${e}/membros/leo`));
    lote.delete(doc(olga, `${e}/convites/${emailDe('leo')}`));
    await assertSucceeds(lote.commit());
  });

  test('e-mail com maiúscula no cadastro também acha o convite pendente', async () => {
    await semRegras((b) => updateDoc(doc(b, `${e}/membros/ana`), { email: 'Ana@Teste.com' }));
    await convidar(emailDe('ana'));
    await assertFails(deleteDoc(doc(como('olga'), `${e}/membros/ana`)));
    await assertSucceeds(deleteDoc(doc(como('olga'), `${e}/convites/${emailDe('ana')}`)));
    await assertSucceeds(deleteDoc(doc(como('olga'), `${e}/membros/ana`)));
  });

  test('membro com conta sem e-mail continua funcionando', async () => {
    const semEmail = { email: undefined, email_verified: undefined };
    const [bia, olga] = [como('bia', semEmail), como('olga', semEmail)];
    await assertSucceeds(getDoc(doc(bia, e)));
    await assertSucceeds(getDocs(collection(bia, `${e}/membros`)));
    await assertSucceeds(getDocs(query(collectionGroup(bia, 'membros'), where('uid', '==', 'bia'))));
    await assertSucceeds(updateDoc(doc(bia, `${e}/membros/bia`), { nome: 'Bia' }));
    await assertSucceeds(baixar(bia, `${e}/listas/l1`, 'bia', 1000));
    await assertSucceeds(getDocs(collection(olga, `${e}/convites`)));
    await assertSucceeds(updateDoc(doc(olga, `${e}/membros/bia`), { organizador: true }));
    await assertFails(entrar(como('zeca', semEmail), 'zeca'));
  });

  test('organizador de uma empresa não manda em outra', async () => {
    const outra = await montarEmpresa();
    await semRegras((b) => setDoc(doc(b, `${outra}/membros/zeca`), membro('zeca', { organizador: true })));
    const zeca = como('zeca');
    await assertSucceeds(getDoc(doc(zeca, `${outra}/listas/l1`)));
    await assertFails(getDoc(doc(zeca, `${e}/listas/l1`)));
    await assertFails(updateDoc(doc(zeca, `${e}/membros/ana`), { organizador: true }));
    await assertFails(setDoc(doc(zeca, `${e}/espacos/s9`), espaco()));
  });
});

describe('aparelho', () => {
  test('cada um cuida só dos próprios aparelhos', async () => {
    const meu = doc(como('ana'), `${e}/membros/ana/aparelhos/f1`);
    await assertSucceeds(setDoc(meu, { atualizadoEm: serverTimestamp() }));
    await assertSucceeds(setDoc(meu, { atualizadoEm: serverTimestamp() }));
    await assertSucceeds(getDoc(meu));
    for (const uid of ['bia', 'olga']) {
      const alheio = doc(como(uid), `${e}/membros/ana/aparelhos/f1`);
      await assertFails(getDoc(alheio));
      await assertFails(setDoc(alheio, { atualizadoEm: serverTimestamp() }));
      await assertFails(deleteDoc(alheio));
    }
    await assertFails(setDoc(meu, { atualizadoEm: 'hoje' }));
    await assertFails(setDoc(meu, { atualizadoEm: serverTimestamp(), extra: 1 }));
    await assertSucceeds(deleteDoc(meu));
  });

  test('o Meu Dia é só de quem o montou', async () => {
    const meu = doc(como('ana'), `${e}/membros/ana/meu/dia`);
    const dia = { itens: { i1: { l: 'l1', d: '2026-12-29', t: 1 } } };
    await assertSucceeds(setDoc(meu, dia, { merge: true }));
    await assertSucceeds(getDocs(collection(como('ana'), `${e}/membros/ana/meu`)));
    for (const uid of ['bia', 'olga']) {
      await assertFails(getDoc(doc(como(uid), `${e}/membros/ana/meu/dia`)));
      await assertFails(setDoc(doc(como(uid), `${e}/membros/ana/meu/dia`), dia));
    }
    await assertFails(setDoc(meu, { ...dia, extra: 1 }));
    await assertFails(setDoc(meu, { itens: 'nada' }));
    await assertFails(setDoc(doc(como('ana'), `${e}/membros/ana/meu/outra`), dia));
  });

  test('quem não é membro não registra aparelho', async () => {
    await assertFails(setDoc(doc(como('estranho'), `${e}/membros/estranho/aparelhos/f1`), { atualizadoEm: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(como('nina'), `${e}/membros/nina/aparelhos/f1`), { atualizadoEm: serverTimestamp() }));
  });
});

describe('convite', () => {
  const caminho = (email: string) => `${e}/convites/${email}`;

  test('organizador cria, muda, lê e cancela; membro comum não', async () => {
    const z = emailDe('zeca');
    const olga = doc(como('olga'), caminho(z));
    await assertFails(setDoc(doc(como('ana'), caminho(z)), convite(z, { criadoPor: 'ana' })));
    await assertSucceeds(setDoc(olga, convite(z, { papeisLista: { l1: 'editor' }, papeisEspaco: { s1: 'baixa' } })));
    await assertSucceeds(updateDoc(olga, { organizador: true }));
    await assertSucceeds(getDocs(collection(como('olga'), `${e}/convites`)));
    await assertFails(getDocs(collection(como('ana'), `${e}/convites`)));
    await assertFails(updateDoc(doc(como('ana'), caminho(z)), { organizador: false }));
    await assertFails(deleteDoc(doc(como('ana'), caminho(z))));
    await assertSucceeds(deleteDoc(olga));
  });

  test('formato: e-mail minúsculo igual ao endereço, papéis conhecidos e nada além', async () => {
    const z = emailDe('zeca');
    const olga = como('olga');
    const tentar = (mais: object, id = z) => setDoc(doc(olga, caminho(id)), convite(id, mais));
    await assertFails(tentar({ email: emailDe('outro') }));
    await assertFails(tentar({}, 'Zeca@Teste.com'));
    await assertFails(tentar({ papeisLista: { l1: 'organizador' } }));
    await assertFails(tentar({ papeisEspaco: { s1: 'dono' } }));
    await assertFails(tentar({ organizador: 'sim' }));
    await assertFails(tentar({ criadoPor: 'otto' }));
    await assertFails(tentar({ extra: 1 }));
    await assertSucceeds(tentar({}));
  });

  test('outro organizador muda o convite, sem assinar por terceiros', async () => {
    const z = emailDe('zeca');
    await assertSucceeds(setDoc(doc(como('olga'), caminho(z)), convite(z)));
    const otto = doc(como('otto'), caminho(z));
    await assertFails(updateDoc(otto, { criadoPor: 'ana' }));
    await assertSucceeds(updateDoc(otto, { 'papeisLista.l1': 'leitor' })); // continua sendo da olga
    await assertSucceeds(updateDoc(otto, { 'papeisLista.l1': 'baixa', criadoPor: 'otto' }));
    await assertFails(updateDoc(otto, { criadoPor: 'olga' }));
  });

  test('convite de organizador não é rebaixado por engano: quem quer rebaixar apaga e cria outro', async () => {
    const z = emailDe('zeca');
    const [olga, otto, ana] = ['olga', 'otto', 'ana'].map((uid) => doc(como(uid), caminho(z)));
    await assertSucceeds(setDoc(olga!, convite(z)));
    await assertSucceeds(updateDoc(otto!, { organizador: true })); // outro organizador promove
    for (const quem of [olga!, otto!]) {
      await assertFails(updateDoc(quem, { organizador: false }));
      await assertSucceeds(updateDoc(quem, { organizador: true, 'papeisLista.l1': 'editor' }));
    }
    // O caso real: quem estava sem internet convida por cima, sem saber que já havia convite de organizador.
    await assertFails(setDoc(otto!, convite(z, { criadoPor: 'otto' }), { merge: true }));
    await assertFails(updateDoc(ana!, { 'papeisLista.l1': 'leitor' })); // membro comum continua sem mexer em nada
    await assertSucceeds(deleteDoc(otto!));
    await assertSucceeds(setDoc(otto!, convite(z, { criadoPor: 'otto' })));
    await assertSucceeds(updateDoc(olga!, { organizador: false })); // já era comum: nada muda
  });

  test('convite diz o nome da empresa e o de quem convidou', async () => {
    const z = emailDe('zeca');
    const olga = doc(como('olga'), caminho(z));
    for (const campo of ['nomeEmpresa', 'convidadoPorNome']) {
      for (const errado of ['', '   ', 5, null]) await assertFails(setDoc(olga, convite(z, { [campo]: errado })));
      const incompleto: Record<string, unknown> = convite(z);
      delete incompleto[campo];
      await assertFails(setDoc(olga, incompleto));
    }
    await assertSucceeds(setDoc(olga, convite(z)));
    // A pessoa convidada lê os dois antes de aceitar, quando ainda não pode ler a empresa.
    expect((await assertSucceeds(getDoc(doc(como('zeca'), caminho(z))))).data()).toMatchObject({ nomeEmpresa: 'Sorvetes Teste', convidadoPorNome: 'Olga' });
    await assertFails(getDoc(doc(como('zeca'), e)));
  });

  test('dono do e-mail acha o próprio convite, mas não mexe nele', async () => {
    const z = emailDe('zeca');
    await semRegras((b) => setDoc(doc(b, caminho(z)), convite(z)));
    const zeca = como('zeca');
    const busca = (email: string) => getDocs(query(collectionGroup(zeca, 'convites'), where('email', '==', email)));
    expect((await assertSucceeds(busca(z))).docs.map((d) => d.ref.path)).toContain(caminho(z));
    await assertSucceeds(getDoc(doc(zeca, caminho(z))));
    await assertFails(busca(emailDe('outro')));
    await assertFails(getDocs(collectionGroup(zeca, 'convites')));
    await assertFails(getDoc(doc(como('intruso'), caminho(z))));
    await assertFails(updateDoc(doc(zeca, caminho(z)), { papeisLista: { l2: 'editor' } }));
    await assertFails(updateDoc(doc(zeca, caminho(z)), { organizador: true }));
    await assertFails(deleteDoc(doc(zeca, caminho(z))));
  });
});

describe('espaço', () => {
  test('membros leem; só organizador cria e altera; ninguém apaga', async () => {
    await assertSucceeds(getDocs(collection(como('nina'), `${e}/espacos`)));
    await assertFails(getDocs(collection(como('estranho'), `${e}/espacos`)));
    await assertSucceeds(setDoc(doc(como('olga'), `${e}/espacos/s3`), espaco()));
    await assertSucceeds(updateDoc(doc(como('olga'), `${e}/espacos/s3`), { 'papeis.bia': 'editor', criadores: ['ana'], arquivado: true }));
    await assertSucceeds(updateDoc(doc(como('olga'), `${e}/espacos/s1`), { nome: 'Loja Centro' }));
    await assertFails(updateDoc(doc(como('caio'), `${e}/espacos/s1`), { nome: 'Outro' })); // cria listas nele, e não organiza
    await assertFails(setDoc(doc(como('ana'), `${e}/espacos/s4`), espaco()));
    await assertFails(updateDoc(doc(como('caio'), `${e}/espacos/s1`), { criadores: ['caio', 'ana'] }));
    await assertFails(updateDoc(doc(como('ana'), `${e}/espacos/s1`), { 'papeis.ana': 'editor' }));
    await assertFails(deleteDoc(doc(como('olga'), `${e}/espacos/s3`)));
  });

  test('formato do espaço', async () => {
    const tentar = (mais: object) => setDoc(doc(como('olga'), `${e}/espacos/s5`), espaco(mais));
    await assertFails(tentar({ nome: 5 }));
    await assertFails(tentar({ ordem: 'primeiro' }));
    await assertFails(tentar({ papeis: { ana: 'dona' } }));
    await assertFails(tentar({ criadores: 'ana' }));
    await assertFails(tentar({ arquivado: null }));
    await assertFails(tentar({ extra: 1 }));
    await assertSucceeds(tentar({}));
  });
});
