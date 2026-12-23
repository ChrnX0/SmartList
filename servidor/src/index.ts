// O que o Google roda a cada mudança no banco. Aqui só se liga o aviso à função certa;
// a conta fica em acessos.ts, avisos.ts, conclusao.ts e refazer.ts.
import { setGlobalOptions } from 'firebase-functions';
import { onDocumentCreated, onDocumentWritten } from 'firebase-functions/firestore';
import { onSchedule } from 'firebase-functions/scheduler';
import {
  aplicarConvite, avisoDeLista, conferirAssinadasPor, conferirAssinantes, limparMembro, recalcularEspaco, recalcularLista, somarConvite,
} from './acessos.js';
import { avisar, type Enviar } from './avisos.js';
import { getFirestore, getMessaging, initializeApp, type DocumentData } from './banco.js';
import { mudaConclusao, recalcularConclusao } from './conclusao.js';
import { mudouNoEspaco } from './conferir.js';
import { refazerTudo } from './refazer.js';
import { logger, semDadosPessoais } from './registro.js';

initializeApp();
const db = getFirestore();

// Mesma região do banco. O teto de instâncias limita o gasto se algo der errado.
setGlobalOptions({ region: 'southamerica-east1', maxInstances: 5 });

// `retry`: se falhar, o Google repete o aviso por até 24 horas. Sem isso, uma falha passageira deixaria
// acesso velho no lugar para sempre. As funções podem repetir sem estragar nada.
// O tempo maior é para o espaço com muitas listas.
const opcoes = { retry: true, timeoutSeconds: 540 } as const;

type Mudanca = { before: { data(): DocumentData | undefined }; after: { data(): DocumentData | undefined } } | undefined;
const lados = (m: Mudanca) => [m?.before.data(), m?.after.data()] as const;

export const aoMudarAcessoEspaco = onDocumentWritten({ document: 'empresas/{empresaId}/espacos/{espacoId}', ...opcoes }, async (evento) => {
  const [antes, depois] = lados(evento.data);
  const { empresaId, espacoId } = evento.params;
  if (mudouNoEspaco(antes, depois)) await semDadosPessoais('aoMudarAcessoEspaco', { empresaId }, () => recalcularEspaco(db, empresaId, espacoId));
});

export const aoMudarAcessoLista = onDocumentWritten({ document: 'empresas/{empresaId}/listas/{listaId}', ...opcoes }, async (evento) => {
  const [antes, depois] = lados(evento.data);
  const { empresaId, listaId } = evento.params;
  const fazer = avisoDeLista(antes, depois);
  if (fazer === 'recalcular') await semDadosPessoais('aoMudarAcessoLista', { empresaId, listaId }, () => recalcularLista(db, empresaId, listaId, depois));
  if (fazer === 'assinantes') await semDadosPessoais('aoMudarAcessoLista', { empresaId, listaId }, () => conferirAssinantes(db, empresaId, listaId));
});

export const aoMudarAcessoMembro = onDocumentWritten({ document: 'empresas/{empresaId}/membros/{uid}', ...opcoes }, async (evento) => {
  const [antes, depois] = lados(evento.data);
  const { empresaId, uid } = evento.params;
  if (!antes && typeof depois?.email === 'string') {
    const { email } = depois;
    await semDadosPessoais('aoMudarAcessoMembro', { empresaId }, () => aplicarConvite(db, empresaId, uid, email, evento.data?.after.createTime));
  }
  if (antes && depois && antes.organizador !== depois.organizador) {
    await semDadosPessoais('aoMudarAcessoMembro', { empresaId }, () => conferirAssinadasPor(db, empresaId, uid));
  }
  if (antes && !depois) await semDadosPessoais('aoMudarAcessoMembro', { empresaId }, () => limparMembro(db, empresaId, uid));
});

// Convite para quem já está na empresa. Para quem ainda vai entrar, o aviso que vale é o do cadastro, acima.
export const aoMudarConvite = onDocumentWritten({ document: 'empresas/{empresaId}/convites/{email}', ...opcoes }, async (evento) => {
  const { empresaId, email } = evento.params;
  if (evento.data?.after.exists) await semDadosPessoais('aoMudarConvite', { empresaId }, () => somarConvite(db, empresaId, email));
});

export const aoMudarItem = onDocumentWritten({ document: 'empresas/{empresaId}/listas/{listaId}/itens/{itemId}', retry: true }, async (evento) => {
  const [antes, depois] = lados(evento.data);
  if (mudaConclusao(antes, depois)) await semDadosPessoais('aoMudarItem', evento.params, () => recalcularConclusao(db, evento.params, new Date()));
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
  await semDadosPessoais('aoCriarHistorico', evento.params, async () => {
    const falhas = await avisar(db, evento.params, evento.data?.data(), enviar);
    if (Object.keys(falhas).length > 0) logger.warn('Avisos não entregues, por código', { ...falhas, empresaId: evento.params.empresaId, listaId: evento.params.listaId });
  }, 'Falhou, e os avisos não serão repetidos');
});

// Uma vez por dia, de madrugada: refaz os acessos e conserta o que um aviso perdido deixou errado. Se tudo está certo, não
// grava nada. Não repete ao falhar: o que faltou é refeito na noite seguinte. 30 minutos é o máximo que o agendador espera.
export const refazerAcessos = onSchedule({ schedule: '30 3 * * *', timeZone: 'America/Sao_Paulo', timeoutSeconds: 1800, maxInstances: 1 }, async () => {
  const { falhas, ...feito } = await refazerTudo(db, new Date());
  if (Object.keys(falhas).length > 0) logger.error('Acessos refeitos com falhas; o que faltou será refeito amanhã', { ...feito, falhas });
  else logger.info('Acessos refeitos', feito);
});
