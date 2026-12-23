// O que sai de cada função quando ela falha. O convite tem o e-mail da pessoa no endereço, e o erro do banco traz o
// endereço: aqui se confere que toda função ligada em index.ts passa por `semDadosPessoais`.
import { inspect } from 'node:util';
import { afterEach, expect, test, vi } from 'vitest';
import * as funcoes from '../../servidor/src/index';
import { logger } from '../../servidor/src/registro';

const falhar = vi.hoisted(() => () => Promise.reject(Object.assign(new Error('5 NOT_FOUND: empresas/e1/convites/nina@teste.com'), { code: 5 })));
vi.mock('../../servidor/src/acessos', () => ({
  avisoDeLista: (antes: unknown) => (antes ? 'assinantes' : 'recalcular'),
  aplicarConvite: falhar, conferirAssinadasPor: falhar, conferirAssinantes: falhar, limparMembro: falhar, recalcularEspaco: falhar, recalcularLista: falhar, somarConvite: falhar,
}));
vi.mock('../../servidor/src/avisos', () => ({ avisar: falhar }));
vi.mock('../../servidor/src/conclusao', () => ({ mudaConclusao: () => true, recalcularConclusao: falhar }));
afterEach(() => { vi.restoreAllMocks(); });

const lado = (dados?: object) => ({ exists: !!dados, data: () => dados });
const params = { empresaId: 'e1', listaId: 'l1', espacoId: 's1', itemId: 'i1', histId: 'h1', uid: 'nina', email: 'nina@teste.com' };
const NINA = { email: 'nina@teste.com', nome: 'Nina Particular', organizador: false };

test.each<[keyof typeof funcoes, object | undefined, object | undefined]>([
  ['aoMudarConvite', undefined, NINA],
  ['aoMudarAcessoMembro', undefined, NINA],
  ['aoMudarAcessoMembro', NINA, { ...NINA, organizador: true }],
  ['aoMudarAcessoMembro', NINA, undefined],
  ['aoMudarAcessoEspaco', undefined, { papeis: { nina: 'leitor' } }],
  ['aoMudarAcessoLista', undefined, { nome: 'Pedido' }],
  ['aoMudarAcessoLista', { nome: 'Pedido' }, { nome: 'Pedido' }],
  ['aoMudarItem', undefined, { valores: {} }],
  ['aoCriarHistorico', undefined, { porNome: 'Nina Particular' }],
])('%s, de %o para %o: nem o registro nem o erro trazem e-mail ou nome', async (funcao, antes, depois) => {
  const registrar = vi.spyOn(logger, 'error').mockImplementation(() => {});
  const data = funcao === 'aoCriarHistorico' ? lado(depois) : { before: lado(antes), after: lado(depois) };
  const rodar = funcoes[funcao].run as unknown as (evento: object) => Promise<unknown>;
  const lancado = await rodar({ params, data }).then(() => 'não falhou', (e: unknown) => e);
  expect(lancado).toMatchObject({ message: `Falha em ${funcao}` });
  expect(registrar).toHaveBeenCalledOnce();
  expect(registrar.mock.calls[0]![1]).toMatchObject({ funcao, codigo: 5, empresaId: 'e1' });
  expect(inspect([lancado, registrar.mock.calls], { depth: null, showHidden: true })).not.toMatch(/nina|convites/i);
});
