// O que o Google roda a cada mudança no banco. Aqui só se liga o aviso à função certa;
// a conta fica em acessos.ts, avisos.ts e conclusao.ts.
import { logger, setGlobalOptions } from 'firebase-functions';
import { onDocumentCreated, onDocumentWritten } from 'firebase-functions/firestore';
import {
  aplicarConvite, avisoDeLista, conferirAssinadasPor, conferirAssinantes, limparMembro, recalcularEspaco, recalcularLista, somarConvite,
} from './acessos.js';
import { avisar, type Enviar } from './avisos.js';
import { getFirestore, getMessaging, initializeApp, type DocumentData } from './banco.js';
import { mudaConclusao, recalcularConclusao } from './conclusao.js';
import { mudouNoEspaco } from './conferir.js';

initializeApp();
const db = getFirestore();

// Mesma região do banco. O teto de instâncias limita o gasto se algo der errado.
setGlobalOptions({ region: 'southamerica-east1', maxInstances: 5 });

// `retry`: se falhar, o Google repete o aviso por até 24 horas. Sem isso, uma falha passageira deixaria
// acesso velho no lugar para sempre. As funções podem repetir sem estragar nada.
// O tempo maior é para o espaço com muitas listas.
const opcoes = { retry: true, timeoutSeconds: 540 } as const;

/**
 * Erro do banco pode trazer o caminho do documento, e o caminho do convite é o e-mail da pessoa.
 * Vai para o registro só o nome da função e o código.
 */
async function semDadosPessoais(funcao: string, tarefa: () => Promise<unknown>, texto = 'Falhou e será repetida'): Promise<void> {
  try {
    await tarefa();
  } catch (erro) {
    const codigo = (erro as { code?: unknown } | null)?.code;
    logger.error(texto, { funcao, codigo: typeof codigo === 'number' || typeof codigo === 'string' ? codigo : 'sem código' });
    throw new Error(`Falha em ${funcao}`);
  }
}

type Mudanca = { before: { data(): DocumentData | undefined }; after: { data(): DocumentData | undefined } } | undefined;
const lados = (m: Mudanca) => [m?.before.data(), m?.after.data()] as const;

export const aoMudarAcessoEspaco = onDocumentWritten({ document: 'empresas/{empresaId}/espacos/{espacoId}', ...opcoes }, async (evento) => {
  const [antes, depois] = lados(evento.data);
  const { empresaId, espacoId } = evento.params;
  if (mudouNoEspaco(antes, depois)) await semDadosPessoais('aoMudarAcessoEspaco', () => recalcularEspaco(db, empresaId, espacoId));
});

export const aoMudarAcessoLista = onDocumentWritten({ document: 'empresas/{empresaId}/listas/{listaId}', ...opcoes }, async (evento) => {
  const [antes, depois] = lados(evento.data);
  const { empresaId, listaId } = evento.params;
  const fazer = avisoDeLista(antes, depois);
  if (fazer === 'recalcular') await semDadosPessoais('aoMudarAcessoLista', () => recalcularLista(db, empresaId, listaId, depois));
  if (fazer === 'assinantes') await semDadosPessoais('aoMudarAcessoLista', () => conferirAssinantes(db, empresaId, listaId));
});

export const aoMudarAcessoMembro = onDocumentWritten({ document: 'empresas/{empresaId}/membros/{uid}', ...opcoes }, async (evento) => {
  const [antes, depois] = lados(evento.data);
  const { empresaId, uid } = evento.params;
  if (!antes && typeof depois?.email === 'string') {
    const { email } = depois;
    await semDadosPessoais('aoMudarAcessoMembro', () => aplicarConvite(db, empresaId, uid, email, evento.data?.after.createTime));
  }
  if (antes && depois && antes.organizador !== depois.organizador) {
    await semDadosPessoais('aoMudarAcessoMembro', () => conferirAssinadasPor(db, empresaId, uid));
  }
  if (antes && !depois) await semDadosPessoais('aoMudarAcessoMembro', () => limparMembro(db, empresaId, uid));
});

// Convite para quem já está na empresa. Para quem ainda vai entrar, o aviso que vale é o do cadastro, acima.
export const aoMudarConvite = onDocumentWritten({ document: 'empresas/{empresaId}/convites/{email}', ...opcoes }, async (evento) => {
  const { empresaId, email } = evento.params;
  if (evento.data?.after.exists) await semDadosPessoais('aoMudarConvite', () => somarConvite(db, empresaId, email));
});

export const aoMudarItem = onDocumentWritten({ document: 'empresas/{empresaId}/listas/{listaId}/itens/{itemId}', retry: true }, async (evento) => {
  const [antes, depois] = lados(evento.data);
  if (mudaConclusao(antes, depois)) await semDadosPessoais('aoMudarItem', () => recalcularConclusao(db, evento.params, new Date()));
});

/** No emulador nada vai ao Google: só fica anotado, sem o texto do aviso, para os testes conferirem. */
const enviar: Enviar = process.env.FUNCTIONS_EMULATOR === 'true'
  ? async (mensagens) => {
    logger.info('Aviso imitado', { aparelhos: mensagens.map((m) => m.fid), empresaId: mensagens[0]?.data?.empresaId });
    return { responses: mensagens.map(() => ({ success: true })) };
  }
  : (mensagens) => getMessaging().sendEach(mensagens);

// Sem `retry`: aviso atrasado não serve, e repetir mandaria de novo a quem já recebeu.
export const aoCriarHistorico = onDocumentCreated('empresas/{empresaId}/listas/{listaId}/historico/{histId}', async (evento) => {
  await semDadosPessoais('aoCriarHistorico', async () => {
    const falhas = await avisar(db, evento.params, evento.data?.data(), enviar);
    if (Object.keys(falhas).length > 0) logger.warn('Avisos não entregues, por código', falhas);
  }, 'Falhou, e os avisos não serão repetidos');
});
