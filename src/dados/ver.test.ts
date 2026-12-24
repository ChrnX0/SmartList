// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from 'vitest';
import { TUDO } from '../dominio/ver';

const falso = vi.hoisted(() => ({ auth: { currentUser: { uid: 'ana' } as { uid: string } | null } }));
vi.mock('./firebase', () => falso);
const { lembrarVer, lerVer } = await import('./ver');
const NADA = { ver: null, visao: null, mexida: false };
beforeEach(() => { localStorage.clear(); falso.auth.currentUser = { uid: 'ana' }; });

test('lembra por lista e por pessoa, e esquece ao limpar', () => {
  const g = { ver: { ...TUDO, esconde: ['a'] }, visao: null, mexida: false };
  lembrarVer('l1', g);
  expect([lerVer('l1'), lerVer('l2')]).toEqual([g, NADA]);
  falso.auth.currentUser = { uid: 'bia' };
  expect(lerVer('l1')).toEqual(NADA);
  falso.auth.currentUser = { uid: 'ana' };
  lembrarVer('l1', NADA);
  expect(localStorage).toHaveLength(0);
});

test.each(['{estragado', '1', '{"so":null}', '{"so":{"a":3},"esconde":[]}', '{"so":{},"esconde":[1]}'])('conteúdo estragado (%s): mostra tudo', (texto) => {
  localStorage.setItem('smartlist:ver:ana:l1', texto);
  expect([null, TUDO]).toContainEqual(lerVer('l1').ver);
  expect(lerVer('l1').visao).toBeNull();
});

test('lembra a visão aberta, mesmo a que não filtra nada', () => {
  for (const mexida of [false, true]) {
    lembrarVer('l1', { ver: TUDO, visao: 'v1', mexida });
    expect(lerVer('l1')).toEqual({ ver: TUDO, visao: 'v1', mexida });
  }
});

test('o que foi guardado antes de haver visões continua valendo', () => {
  localStorage.setItem('smartlist:ver:ana:l1', '{"so":{"a":["x"]},"ordem":{"campoId":"n","desc":true},"esconde":[],"grupos":["a/"]}');
  expect(lerVer('l1')).toEqual({ ver: { so: { a: ['x'] }, ordem: { campoId: 'n', desc: true }, esconde: [], grupos: ['a/'] }, visao: null, mexida: false });
});
