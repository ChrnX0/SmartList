// O que vai para os registros do Google quando uma função falha.
import { inspect } from 'node:util';
import { afterEach, expect, test, vi } from 'vitest';
import { logger, semDadosPessoais } from '../../servidor/src/registro';

afterEach(() => { vi.restoreAllMocks(); });

const erroDoBanco = Object.assign(new Error('5 NOT_FOUND: empresas/e1/convites/nina@teste.com, de Nina Particular'), { code: 5 });

test('diz a função, o código, a empresa e a lista, e nada que venha do erro', async () => {
  const registrar = vi.spyOn(logger, 'error').mockImplementation(() => {});
  // O endereço do convite chega inteiro da função; mesmo assim não pode sair no registro.
  const onde = { empresaId: 'e1', listaId: 'l1', email: 'nina@teste.com' };
  const lancado: unknown = await semDadosPessoais('aoMudarItem', onde, () => Promise.reject(erroDoBanco)).catch((e: unknown) => e);
  expect(lancado).toMatchObject({ message: 'Falha em aoMudarItem' });
  // O Google registra o erro lançado inteiro, com a causa e tudo que estiver pendurado nele.
  expect(inspect(lancado, { depth: null, showHidden: true })).not.toMatch(/nina|convites/i);
  expect(registrar.mock.calls).toEqual([['Falhou e será repetida', { funcao: 'aoMudarItem', codigo: 5, empresaId: 'e1', listaId: 'l1' }]]);
});

test('sem lista, só a empresa; erro sem código não vira texto do erro', async () => {
  const registrar = vi.spyOn(logger, 'error').mockImplementation(() => {});
  await expect(semDadosPessoais('aoMudarConvite', { empresaId: 'e1' }, () => Promise.reject(new Error('nina@teste.com')))).rejects.toThrow();
  expect(registrar.mock.calls).toEqual([['Falhou e será repetida', { funcao: 'aoMudarConvite', codigo: 'sem código', empresaId: 'e1' }]]);
});

test('quando dá certo, não registra nada', async () => {
  const registrar = vi.spyOn(logger, 'error').mockImplementation(() => {});
  await semDadosPessoais('aoMudarItem', { empresaId: 'e1' }, () => Promise.resolve());
  expect(registrar).not.toHaveBeenCalled();
});
