import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { opcaoCom } from '../dominio/opcoes';
import { estaVazio } from '../dominio/nome';
import { Botao } from './Botao';
import cores from './Cores.module.css';
import { Icone } from './Icone';
import estilos from './Opcoes.module.css';

interface Props {
  rotulo: string;
  valor: string;
  opcoes: string[];
  /** Sem cor, as opções ficam neutras. */
  corDe?: (opcao: string) => number;
  aoEscolher: (opcao: string) => void;
  /** O foco começa aqui ao abrir a folha, se ainda não houver opção nenhuma. */
  focoInicial?: boolean;
  /** Só as opções que vieram: não dá para criar nem para ficar sem nenhuma. */
  fixas?: boolean;
  erro?: string | null;
}

/**
 * Tocar para escolher, ou escrever para criar. Sem nenhuma opção, o campo de escrever já vem aberto.
 * Tocar de novo na escolhida tira a escolha.
 */
export function Opcoes({ rotulo, valor, opcoes, corDe, aoEscolher, focoInicial, fixas = false, erro = null }: Props) {
  const [criando, setCriando] = useState(false);
  const [texto, setTexto] = useState('');
  const campo = useRef<HTMLInputElement>(null);
  const grupo = useRef<HTMLFieldSetElement>(null);
  const voltar = useRef(false); // o campo de escrever vai sair da tela, e o foco com ele
  const id = useId();
  const todas = valor && !opcoes.includes(valor) ? [...opcoes, valor] : opcoes;
  const escrevendo = !fixas && (criando || todas.length === 0);
  useEffect(() => { if (criando) campo.current?.focus(); }, [criando]);
  useEffect(() => {
    if (!voltar.current || escrevendo) return;
    voltar.current = false;
    grupo.current!.querySelector<HTMLElement>('[aria-pressed="true"], [data-criar]')?.focus();
  });

  /** `sair`: a pessoa foi para outro campo sem apertar "Criar". O que ela escreveu vale, mas o foco fica onde ela o pôs. */
  function criar(sair = false) {
    if (!sair) voltar.current = true;
    if (!estaVazio(texto)) aoEscolher(opcaoCom(texto, todas));
    setTexto('');
    setCriando(false);
  }
  function tecla(e: KeyboardEvent) {
    if (e.key === 'Enter') { e.preventDefault(); if (!estaVazio(texto)) criar(); }
    if (e.key === 'Escape' && criando) { e.preventDefault(); e.stopPropagation(); setTexto(''); voltar.current = true; setCriando(false); }
  }

  return (
    <fieldset ref={grupo} className={estilos.campo} data-erro={erro ? '' : undefined} aria-describedby={erro ? `${id}-erro` : undefined}>
      <legend id={id}>{rotulo}</legend>
      <div className={estilos.opcoes}>
        {todas.map((o) => (
          <button type="button" key={o} aria-pressed={o === valor} className={`${estilos.opcao} ${corDe ? cores[`cor${corDe(o)}`] : estilos.neutra}`} onClick={() => aoEscolher(o === valor && !fixas ? '' : o)}>
            {o === valor && <Icone nome="check" />}{o}
          </button>
        ))}
        {escrevendo ? (
          // Sair do campo com algo escrito também cria: quem escreve e toca em "Incluir" não perde o que escreveu.
          <div className={estilos.criar} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) criar(true); }}>
            <input ref={campo} data-foco-inicial={focoInicial || undefined} autoComplete="off" maxLength={100} aria-label={`Novo em ${rotulo}`} value={texto}
              placeholder={todas.length === 0 ? 'Escreva o primeiro' : 'Escreva o nome'} onChange={(e) => setTexto(e.target.value)} onKeyDown={tecla} />
            <Botao aria-label={`Criar em ${rotulo}`} aria-disabled={estaVazio(texto)} onClick={() => { if (estaVazio(texto)) campo.current!.focus(); else criar(); }}>Criar</Botao>
          </div>
        ) : !fixas && (
          <button type="button" data-criar className={`${estilos.opcao} ${estilos.nova}`} aria-label={`Criar em ${rotulo}`} onClick={() => setCriando(true)}><Icone nome="mais" />Criar</button>
        )}
      </div>
      {erro && <p id={`${id}-erro`} role="alert" className={estilos.erro}>{erro}</p>}
    </fieldset>
  );
}
