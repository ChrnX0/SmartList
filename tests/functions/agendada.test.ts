// A função agendada como ela vai para o Google. O emulador não roda agendamento, então aqui se confere a ficha dela
// e o que ela registra. A conta em si está em refazer.test.ts.
import { afterEach, expect, test, vi } from 'vitest';
import { refazerAcessos } from '../../servidor/src/index';
import { refazerTudo } from '../../servidor/src/refazer';
import { logger } from '../../servidor/src/registro';

vi.mock('../../servidor/src/refazer', () => ({ refazerTudo: vi.fn() }));
afterEach(() => { vi.restoreAllMocks(); });

const feito = { empresas: 1, espacos: 2, listas: 100, convites: 0, sairam: 0 };
const rodar = () => refazerAcessos.run({ scheduleTime: '2026-12-23T06:30:00Z' });

test('uma vez por dia, de madrugada no Brasil, na mesma região do banco e sem repetir', () => {
  const ficha = (refazerAcessos as unknown as { __endpoint: Record<string, unknown> }).__endpoint;
  expect(ficha).toMatchObject({
    region: ['southamerica-east1'], timeoutSeconds: 1800, maxInstances: 1,
    scheduleTrigger: { schedule: '30 3 * * *', timeZone: 'America/Sao_Paulo' },
  });
});

test('registra só números; com falha, vira erro com os códigos', async () => {
  const info = vi.spyOn(logger, 'info').mockImplementation(() => {});
  const erro = vi.spyOn(logger, 'error').mockImplementation(() => {});
  vi.mocked(refazerTudo).mockResolvedValueOnce({ ...feito, falhas: {} });
  await rodar();
  expect(info.mock.calls).toEqual([['Acessos refeitos', feito]]);
  expect(erro).not.toHaveBeenCalled();
  vi.mocked(refazerTudo).mockResolvedValueOnce({ ...feito, falhas: { 10: 2 } });
  await rodar();
  expect(erro.mock.calls).toEqual([['Acessos refeitos com falhas; o que faltou será refeito amanhã', { ...feito, falhas: { 10: 2 } }]]);
});
