// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from 'vitest';
import { TUDO } from '../dominio/ver';

const falso = vi.hoisted(() => ({ auth: { currentUser: { uid: 'ana' } as { uid: string } | null } }));
vi.mock('./firebase', () => falso);
const { lembrarVer, lerVer } = await import('./ver');
beforeEach(() => { localStorage.clear(); falso.auth.currentUser = { uid: 'ana' }; });

test('lembra por lista e por pessoa, e esquece ao limpar', () => {
  const ver = { ...TUDO, esconde: ['a'] };
  lembrarVer('l1', ver);
  expect([lerVer('l1'), lerVer('l2')]).toEqual([ver, TUDO]);
  falso.auth.currentUser = { uid: 'bia' };
  expect(lerVer('l1')).toBe(TUDO);
  falso.auth.currentUser = { uid: 'ana' };
  lembrarVer('l1', TUDO);
  expect(localStorage).toHaveLength(0);
});

test.each(['{estragado', '1', '{"so":null}', '{"so":{"a":3},"esconde":[]}', '{"so":{},"esconde":[1]}'])('conteúdo estragado (%s): mostra tudo', (texto) => {
  localStorage.setItem('smartlist:ver:ana:l1', texto);
  expect(lerVer('l1')).toBe(TUDO);
});
