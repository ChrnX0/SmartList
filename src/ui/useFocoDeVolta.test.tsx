// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { useFocoDeVolta } from './useFocoDeVolta';

afterEach(cleanup);

function Tela({ linha }: { linha: boolean }) {
  const sumindo = useFocoDeVolta(() => document.getElementById('titulo'));
  return (
    <>
      <h1 id="titulo" tabIndex={-1}>Pessoas</h1>
      {linha && <button id="botao" onClick={(e) => { sumindo.current = e.currentTarget; }}>Cancelar convite</button>}
      <input id="campo" />
    </>
  );
}
const em = (id: string) => document.getElementById(id)!;
function tocarNoBotao() {
  const tela = render(<Tela linha />);
  em('botao').focus();
  em('botao').click();
  tela.rerender(<Tela linha />); // uma novidade qualquer, com o botão ainda na tela
  expect(document.activeElement?.id).toBe('botao');
  return tela;
}

test('o botão tocado some da tela: o foco vai para o título', () => {
  tocarNoBotao().rerender(<Tela linha={false} />);
  expect(document.activeElement?.id).toBe('titulo');
});

test('a pessoa já foi para um campo: nada puxa o foco, nem depois que ela sai dele', () => {
  const tela = tocarNoBotao();
  em('campo').focus();
  tela.rerender(<Tela linha={false} />);
  expect(document.activeElement?.id).toBe('campo');
  em('campo').blur();
  tela.rerender(<Tela linha={false} />);
  expect(document.activeElement).toBe(document.body);
});
