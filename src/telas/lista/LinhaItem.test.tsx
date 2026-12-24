// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Timestamp } from 'firebase/firestore';
import { afterEach, expect, test, vi } from 'vitest';
import { item, membro } from '../../dominio/exemplos';
import { MAXIMO_MILESIMOS } from '../../dominio/quantidade';
import type { Item } from '../../dominio/tipos';
import { LinhaConcluida, LinhaItem, type PropsLinha } from './LinhaItem';

afterEach(cleanup);

const em = (ano: number, mes: number, dia: number, h: number, min: number) => Timestamp.fromDate(new Date(ano, mes - 1, dia, h, min));
const ANO = new Date().getFullYear();
const bia = membro({ id: 'bia', uid: 'bia', nome: 'Bia Nogueira' });
const morango = (mais: Partial<Item> = {}) => item({ unidade: 'caixa A', pedida: 6000, ultimo: { ...item().ultimo, uid: 'bia' }, ...mais });
function abrir(mais: Partial<PropsLinha> = {}, Linha = LinhaItem) {
  const acoes = { baixarTudo: vi.fn(), abrirBaixa: vi.fn(), pedir: vi.fn(), restaurar: vi.fn(), abrirHistorico: vi.fn(), editar: vi.fn() , mudarCelula: vi.fn()};
  render(<ul><Linha item={morango()} nome="Morango" detalhes="" quem={bia} papel="editor" comQuantidade desligada={false} acoes={acoes} {...mais} /></ul>);
  return acoes;
}
const linha = () => screen.getByRole('listitem', { name: 'Morango' });
const botao = (nome: RegExp) => screen.queryByRole('button', { name: nome });

test('pedido 6 e baixado 2: mostra que faltam 4 de 6', () => {
  abrir({ item: morango({ baixada: 2000 }) });
  expect(linha().textContent).toContain('faltam 4 de 6, caixa A');
  expect(botao(/^Morango: faltam 4 de 6, caixa A\. Dar baixa em parte$/)).toBeTruthy();
  expect(botao(/^Baixa de tudo: Morango, 4 caixa A$/)).toBeTruthy();
});

test('sem unidade, não sobra vírgula', () => {
  abrir({ item: morango({ unidade: '', baixada: 2000 }) });
  expect(linha().querySelector('small')!.textContent).toBe('faltam 4 de 6');
  expect(botao(/^Baixa de tudo: Morango, 4$/)).toBeTruthy();
});

test('excedente aparece como "+2 a mais"', () => {
  abrir({ item: morango({ baixada: 8000, concluidoEm: em(ANO - 1, 1, 10, 14, 32) }) }, LinhaConcluida);
  expect(linha().textContent).toContain('8 de 6, caixa A');
  expect(linha().textContent).toContain('+2 a mais');
  expect(botao(new RegExp(`^Morango: 8 de 6, caixa A\\. \\+2 a mais\\. Concluído em 10/01/${ANO - 1}, 14:32\\. Editar$`))).toBeTruthy();
});

test('concluído mostra quando; sem a data do servidor, a hora da última mudança', () => {
  abrir({ papel: 'leitor', item: morango({ baixada: 6000, concluidoEm: em(ANO - 1, 1, 10, 14, 32) }) }, LinhaConcluida);
  expect(screen.getByText(`Concluído em 10/01/${ANO - 1}, 14:32`)).toBeTruthy();
  cleanup();
  const agora = new Date();
  abrir({ item: morango({ baixada: 6000, ultimo: { ...item().ultimo, em: Timestamp.fromDate(agora) } }) }, LinhaConcluida);
  expect(screen.getByText(/^Concluído hoje, \d\d:\d\d$/)).toBeTruthy();
});

test('o app ficou aberto de um dia para o outro: ao voltar para ele, a hora de ontem ganha a data', () => {
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 22, 0) });
  try {
    abrir({ item: morango({ baixada: 6000, concluidoEm: em(2026, 12, 23, 21, 5) }) }, LinhaConcluida);
    expect(screen.getByText('Concluído hoje, 21:05')).toBeTruthy();
    vi.setSystemTime(new Date(2026, 11, 24, 7, 0));
    fireEvent(document, new Event('visibilitychange'));
    expect(screen.getByText('Concluído em 23/12, 21:05')).toBeTruthy();
  } finally { vi.useRealTimers(); }
});

test('a foto é de quem mexeu por último, e o toque nela abre o histórico', () => {
  const acoes = abrir();
  const foto = botao(/^Bia Nogueira mexeu por último em Morango\. Ver histórico$/)!;
  expect(foto.querySelector('[data-iniciais]')!.getAttribute('data-iniciais')).toBe('BN');
  expect(foto.textContent).toBe(''); // texto à vista que o nome do botão não diz confunde quem usa por voz;
  fireEvent.click(foto);
  expect(acoes.abrirHistorico).toHaveBeenCalledWith(expect.objectContaining({ id: 'i1' }));
});

test('quem só dá baixa vê a quantidade e a baixa, sem [−] e [+] e sem restaurar', () => {
  const acoes = abrir({ papel: 'baixa' });
  expect(screen.queryByRole('group')).toBeNull();
  expect(screen.getByText('6')).toBeTruthy();
  fireEvent.click(botao(/^Baixa de tudo/)!);
  expect(acoes.baixarTudo).toHaveBeenCalled();
  cleanup();
  abrir({ papel: 'baixa', item: morango({ baixada: 6000 }) }, LinhaConcluida);
  expect(botao(/^Restaurar/)).toBeNull();
});

test('leitor vê a quantidade e o histórico, e mais nenhum botão', () => {
  abrir({ papel: 'leitor' });
  expect(screen.getAllByRole('button')).toHaveLength(1);
  expect(botao(/Ver histórico$/)).toBeTruthy();
  expect(screen.getByText('6').getAttribute('aria-hidden')).toBeNull(); // sem botão que diga, o leitor de tela lê o número
});

test('lista sem quantidade mostra só a caixa de marcar', () => {
  const acoes = abrir({ comQuantidade: false, item: morango({ pedida: 1000 }) });
  expect(linha().textContent!.trim()).toBe('Morango');
  expect(screen.queryByRole('group')).toBeNull();
  const caixa = screen.getByRole('checkbox', { name: 'Concluir Morango' });
  expect(caixa.getAttribute('aria-checked')).toBe('false');
  fireEvent.click(caixa);
  expect(acoes.baixarTudo).toHaveBeenCalled();
  cleanup();
  abrir({ comQuantidade: false, item: morango({ pedida: 1000, baixada: 1000, concluidoEm: em(ANO - 1, 1, 10, 14, 32) }) }, LinhaConcluida);
  expect(linha().textContent!.replace(/ +/g, ' ')).toBe(`Morango Concluído em 10/01/${ANO - 1}, 14:32Restaurar`);
});

test('[−] desliga quando o pedido é 1 ou menos; [+], no maior pedido possível', () => {
  const desligados = (pedida: number) => {
    cleanup();
    const acoes = abrir({ item: morango({ pedida }) });
    const [menos, mais] = [botao(/^Diminuir/)!, botao(/^Aumentar/)!];
    fireEvent.click(menos);
    fireEvent.click(mais);
    return [menos.getAttribute('aria-disabled'), mais.getAttribute('aria-disabled'), acoes.pedir.mock.calls.map((c) => c[1])];
  };
  expect(desligados(1000)).toEqual(['true', 'false', [1]]);
  expect(desligados(500)).toEqual(['true', 'false', [1]]);
  expect(desligados(2000)).toEqual(['false', 'false', [-1, 1]]);
  expect(desligados(MAXIMO_MILESIMOS)).toEqual(['false', 'true', [-1]]);
});

test('desligada: a baixa não responde até a tela mostrar a anterior', () => {
  const acoes = abrir({ desligada: true });
  const baixa = botao(/^Baixa de tudo/)!;
  expect(baixa.getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(baixa);
  expect(acoes.baixarTudo).not.toHaveBeenCalled();
});

test('o que mais o item tem aparece embaixo do nome e no nome do botão', () => {
  abrir({ detalhes: 'Entrega: 12/01' });
  expect(linha().textContent).toContain('Entrega: 12/01');
  expect(botao(/^Morango, caixa A\. Entrega: 12\/01, faltam 6\. Dar baixa em parte$/)).toBeTruthy();
});
