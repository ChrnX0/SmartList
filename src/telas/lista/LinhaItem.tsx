import { memo, type CSSProperties, type ReactNode, type TouchEvent } from 'react';
import type { papelNaLista } from '../../dominio/permissao';
import { horaDaConclusao, situacao } from '../../dominio/item';
import { MAXIMO_MILESIMOS, mostrarQuantidade } from '../../dominio/quantidade';
import type { Campo, Item, Membro } from '../../dominio/tipos';
import { Botao } from '../../ui/Botao';
import { Foto } from '../../ui/Foto';
import { Icone } from '../../ui/Icone';
import { useHoje } from '../../ui/useHoje';
import estilos from './Lista.module.css';
import { Celula } from './Tabela';
import { comVirgula, faltaDe, mostrarQuando, type Nomes } from './textos';
import type { Parada } from './useListaParada';

export type PapelNaTela = NonNullable<ReturnType<typeof papelNaLista>>;
export const podeEditar = (p: PapelNaTela) => p === 'editor' || p === 'organizador';
export const podeBaixar = (p: PapelNaTela) => p !== 'leitor';

export interface Acoes {
  baixarTudo: (i: Item) => void;
  abrirBaixa: (i: Item) => void;
  /** `passo`: 1 ou −1 no pedido. */
  pedir: (i: Item, passo: 1 | -1) => void;
  restaurar: (i: Item) => void;
  abrirHistorico: (i: Item) => void;
  editar: (i: Item) => void;
  mudarCelula: (i: Item, campo: Campo, onde: HTMLElement) => void;
}

/** As colunas da tela larga. */
export interface EmColunas { colunas: Campo[]; nomes: Nomes }

export interface PropsLinha {
  item: Item;
  nome: string;
  /** O que mais o item tem, em uma frase. Pode ser vazio. */
  detalhes: string;
  quem: Pick<Membro, 'nome' | 'fotoUrl'>;
  papel: PapelNaTela;
  comQuantidade: boolean;
  /** A baixa, ou a volta, já foi pedida e a tela ainda não a mostrou. */
  desligada: boolean;
  /** Acabou de ser concluído por esta pessoa e ainda não saiu do lugar. */
  parada?: Parada;
  acoes: Acoes;
  tabela?: EmColunas;
}

/** Diz ao CSS o comprimento do número, para a letra diminuir em vez de esconder algarismos. */
export const caber = (numero: string) => ({ '--letras': Math.max(numero.length, 1) }) as CSSProperties;

export function Quem({ nome, quem, aoTocar }: { nome: string; quem: PropsLinha['quem']; aoTocar: () => void }) {
  return (
    <button type="button" className={estilos.quem} aria-label={`${quem.nome} mexeu por último em ${nome}. Ver histórico`} onClick={aoTocar}>
      <Foto membro={quem} />
    </button>
  );
}

/** Anel em volta do ✓: a parte colorida é o que já saiu. Os traços medem em centésimos da volta. */
function Anel({ item: i }: { item: Item }) {
  return (
    <svg className={estilos.anel} viewBox="0 0 38 38" aria-hidden="true">
      <circle cx="19" cy="19" r="17" className={estilos.trilho} />
      {i.baixada > 0 && (
        <circle data-progresso cx="19" cy="19" r="17" pathLength="100" transform="rotate(-90 19 19)"
          strokeDasharray={`${Math.min((100 * i.baixada) / i.pedida, 100)} 100`} />
      )}
    </svg>
  );
}

/**
 * Entre o [+] e a baixa há um vão que não faz nada. Só deixar vazio não basta: o navegador do celular leva o toque
 * até o botão mais perto. A posição do dedo continua a verdadeira, então é ela que diz se o toque foi no vão.
 */
function ignorarToqueNoVao(e: TouchEvent<HTMLElement>) {
  const vao = e.currentTarget.querySelector('[data-vao]')?.getBoundingClientRect();
  const x = e.changedTouches[0]!.clientX;
  // Cancelar o fim do toque impede o clique que viria depois. No fim de uma rolagem não há o que cancelar.
  if (vao && x > vao.left && x < vao.right && e.cancelable) e.preventDefault();
}

/** O nome e o que vem embaixo dele. É botão quando tocar nele faz alguma coisa. */
function Nome({ nome, rotulo, aoTocar, children }: { nome: string; rotulo: string; aoTocar?: () => void; children: ReactNode }) {
  const classe = `${estilos.nome} ${nome.length > 32 ? estilos.nomeLongo : ''}`;
  if (!aoTocar) return <span className={classe}>{nome} {children}</span>;
  return <button type="button" data-foco className={classe} aria-label={rotulo} onClick={aoTocar}>{nome} {children}</button>;
}

const emFrases = (...partes: string[]) => partes.filter(Boolean).join('. ');
const quantoSaiu = (i: Item) => comVirgula(`${mostrarQuantidade(i.baixada)} de ${mostrarQuantidade(i.pedida)}`, i.unidade);
const PARADO: Acoes = { baixarTudo() {}, abrirBaixa() {}, pedir() {}, restaurar() {}, abrirHistorico() {}, editar() {}, mudarCelula() {} };

/**
 * Item com algo a baixar. Tocar no nome abre a baixa de uma parte; o ✓ dá baixa de tudo.
 * Parado, já está concluído: guarda o lugar e a altura, sem ação, e o teclado e o leitor de tela passam direto por ele.
 */
export const LinhaItem = memo(function LinhaItem({ item: i, nome, detalhes, quem, papel, comQuantidade, desligada, parada, acoes: vivas, tabela }: PropsLinha) {
  const acoes = parada ? PARADO : vivas;
  const pedida = mostrarQuantidade(i.pedida);
  const [minimo, maximo] = [!!parada || i.pedida <= 1000, !!parada || i.pedida >= MAXIMO_MILESIMOS];
  const falta = !comQuantidade ? '' : parada ? quantoSaiu(i) : comVirgula(faltaDe(i), i.unidade);
  const [edita, baixa] = [podeEditar(papel), podeBaixar(papel)];
  const [aoTocar, convite] = comQuantidade && baixa ? [acoes.abrirBaixa, 'Dar baixa em parte'] : edita ? [acoes.editar, 'Editar'] : [undefined, ''];
  // Antes da primeira baixa, só a unidade: o número já está ao lado.
  const apoio = !comQuantidade ? '' : (parada ? parada.comecada : i.baixada > 0) ? falta : i.unidade;
  // O que se lê na tela vem junto e na mesma ordem: é o que diz quem usa o app por voz.
  const lido = !falta ? emFrases(nome, detalhes)
    : apoio === falta ? emFrases(`${nome}: ${falta}`, detalhes)
      : `${emFrases(comVirgula(nome, apoio), detalhes)}${detalhes ? ',' : ':'} ${faltaDe(i)}`;
  return (
    <li className={`${estilos.item} ${parada ? estilos.parada : ''}`} data-item={i.id} aria-label={nome} inert={!!parada} style={{ height: parada?.altura }}>
      <Quem nome={nome} quem={quem} aoTocar={() => acoes.abrirHistorico(i)} />
      <Nome nome={nome} aoTocar={aoTocar && (() => aoTocar(i))} rotulo={emFrases(lido, convite)}>
        {apoio && <small>{apoio}</small>}{' '}
        {detalhes && <small>{detalhes}</small>}
      </Nome>
      {tabela?.colunas.map((c) => <Celula key={c.id} item={i} campo={c} nomes={tabela.nomes} aoTocar={edita ? (onde) => acoes.mudarCelula(i, c, onde) : undefined} />)}
      <div className={estilos.controles} onTouchEnd={ignorarToqueNoVao}>
        {comQuantidade && (edita ? (
          <div role="group" aria-label={`Pedido de ${nome}`} className={estilos.pedido}>
            {/* `aria-disabled` e não `disabled`: um botão desligado perde o foco do teclado. */}
            <button type="button" aria-label={`Diminuir o pedido de ${nome}`} aria-disabled={minimo} onClick={() => { if (!minimo) acoes.pedir(i, -1); }}>
              <Icone nome="menos" className={estilos.sinal} />
            </button>
            <span className={estilos.quantidade} style={caber(pedida)}>{pedida}</span>
            <button type="button" aria-label={`Aumentar o pedido de ${nome}`} aria-disabled={maximo} onClick={() => { if (!maximo) acoes.pedir(i, 1); }}>
              <Icone nome="mais" className={estilos.sinal} />
            </button>
          </div>
        ) : (
          // Quem dá baixa já ouve a quantidade no botão do nome; o leitor não tem esse botão.
          <span aria-hidden={baixa || undefined} className={`${estilos.quantidade} ${estilos.soLeitura}`} style={caber(pedida)}>{pedida}</span>
        ))}
        {baixa && (
          <>
            <span data-vao className={estilos.vao} />
            <button type="button" className={estilos.baixa} aria-disabled={desligada || !!parada}
              {...(comQuantidade
                ? { 'aria-label': `Baixa de tudo: ${comVirgula(nome, `${mostrarQuantidade(situacao(i).restante)} ${i.unidade}`.trim())}` }
                : { role: 'checkbox', 'aria-checked': !!parada, 'aria-label': `Concluir ${nome}` })}
              onClick={() => { if (!desligada) acoes.baixarTudo(i); }}>
              <Anel item={i} />
              <Icone nome="check" className={estilos.check} />
            </button>
          </>
        )}
      </div>
    </li>
  );
});

/** Item concluído: quanto saiu, o que passou do pedido, quando concluiu e, para quem edita, a volta para a lista. */
export const LinhaConcluida = memo(function LinhaConcluida({ item: i, nome, detalhes, quem, papel, comQuantidade, desligada, acoes }: PropsLinha) {
  const { excedente } = situacao(i);
  const quanto = quantoSaiu(i);
  const aMais = comQuantidade && excedente > 0 ? `+${mostrarQuantidade(excedente)} a mais` : '';
  const quando = `Concluído ${mostrarQuando(horaDaConclusao(i).toDate(), useHoje())}`;
  return (
    <li className={estilos.item} data-outro={i.id} aria-label={nome}>
      <Quem nome={nome} quem={quem} aoTocar={() => acoes.abrirHistorico(i)} />
      <Nome nome={nome} aoTocar={podeEditar(papel) ? () => acoes.editar(i) : undefined}
        rotulo={emFrases(comQuantidade ? `${nome}: ${quanto}` : nome, aMais, detalhes, quando, 'Editar')}>
        {comQuantidade && <small>{quanto}</small>}{' '}
        {aMais && <small><strong>{aMais}</strong></small>}{' '}
        {detalhes && <small>{detalhes}</small>}{' '}
        <small>{quando}</small>
      </Nome>
      {podeEditar(papel) && (
        <Botao className={estilos.restaurar} aria-label={`Restaurar ${nome}`} aria-disabled={desligada}
          onClick={() => { if (!desligada) acoes.restaurar(i); }}>Restaurar</Botao>
      )}
    </li>
  );
});
