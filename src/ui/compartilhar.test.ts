import { afterEach, expect, test, vi } from 'vitest';
import { compartilhar } from './compartilhar';

const URL_APP = 'https://exemplo.test';
const copiar = vi.fn<(texto: string) => Promise<void>>();
const aparelho = (share?: () => Promise<void>) => {
  copiar.mockReset().mockResolvedValue();
  vi.stubGlobal('navigator', { share, clipboard: { writeText: copiar } });
};
const falhar = (nome: string) => () => Promise.reject(new DOMException('', nome));
afterEach(() => vi.unstubAllGlobals());

test('com a janela do aparelho, não copia', async () => {
  aparelho(() => Promise.resolve());
  expect(await compartilhar('Entre', URL_APP)).toBe('compartilhado');
  expect(copiar).not.toHaveBeenCalled();
});

test.each(['AbortError', 'InvalidStateError'])('fechar a janela ou tocar duas vezes não é erro (%s)', async (nome) => {
  aparelho(falhar(nome));
  expect(await compartilhar('Entre', URL_APP)).toBe('cancelado');
  expect(copiar).not.toHaveBeenCalled();
});

test('sem a janela, ou se ela não abre, copia o endereço', async () => {
  for (const share of [undefined, falhar('NotAllowedError')]) {
    aparelho(share);
    expect(await compartilhar('Entre', URL_APP)).toBe('copiado');
    expect(copiar).toHaveBeenCalledWith(URL_APP);
  }
});

test('se nem copiar dá, avisa quem chamou', async () => {
  aparelho();
  copiar.mockRejectedValue(new Error('negado'));
  expect(await compartilhar('Entre', URL_APP)).toBe('falhou');
  vi.stubGlobal('navigator', {}); // sem https o navegador não oferece a área de transferência
  expect(await compartilhar('Entre', URL_APP)).toBe('falhou');
});
