import { expect, test } from 'vitest';
import { mensagemDeErro } from './erros-login';

test('fechar a janela (ou abrir outra) não é erro', () => {
  expect(mensagemDeErro({ code: 'auth/popup-closed-by-user' })).toBeNull();
  expect(mensagemDeErro({ code: 'auth/cancelled-popup-request' })).toBeNull();
});

test('explica janela bloqueada, falta de internet e outras falhas', () => {
  expect(mensagemDeErro({ code: 'auth/popup-blocked' })).toContain('bloqueou a janela');
  expect(mensagemDeErro({ code: 'auth/network-request-failed' })).toContain('Sem conexão');
  expect(mensagemDeErro({ code: 'auth/internal-error' })).toBe('Não foi possível entrar. Tente de novo.');
  expect(mensagemDeErro(new Error('qualquer'))).toBe('Não foi possível entrar. Tente de novo.');
});

test('sem internet, o Firebase devolve um erro genérico; o aviso fala da conexão', () => {
  expect(mensagemDeErro({ code: 'auth/internal-error' }, false)).toContain('Sem conexão');
  expect(mensagemDeErro({ code: 'auth/popup-closed-by-user' }, false)).toBeNull();
});
