// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from 'vitest';

const falso = vi.hoisted(() => ({ auth: { currentUser: { uid: 'ana' } as { uid: string } | null } }));
vi.mock('./firebase', () => falso);
const { gruposFechados, lembrarGrupo } = await import('./grupos');

beforeEach(() => { localStorage.clear(); falso.auth.currentUser = { uid: 'ana' }; });

test('lembra os grupos fechados de cada lista e de cada pessoa', () => {
  lembrarGrupo('l1', '["Picolé"]', false);
  lembrarGrupo('l1', '["Balde"]', false);
  lembrarGrupo('l1', '["Balde"]', true);
  expect(gruposFechados('l1')('["Picolé"]')).toBe(true);
  expect(gruposFechados('l1')('["Balde"]')).toBe(false);
  expect(gruposFechados('l2')('["Picolé"]')).toBe(false);
  falso.auth.currentUser = { uid: 'bia' };
  expect(gruposFechados('l1')('["Picolé"]')).toBe(false);
});

test('o nome do grupo não fica no aparelho: ele vem dos dados da empresa', () => {
  lembrarGrupo('l1', '["Picolé"]', false);
  expect(JSON.stringify({ ...localStorage })).not.toContain('Picol');
});

test('memória cheia ou conteúdo estragado: nada quebra, e tudo começa aberto', () => {
  localStorage.setItem('smartlist:grupos:ana:l1', '{estragado');
  expect(gruposFechados('l1')('x')).toBe(false);
  const cheia = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('cheia'); });
  expect(() => lembrarGrupo('l1', 'x', false)).not.toThrow();
  cheia.mockRestore();
});
