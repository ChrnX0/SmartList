import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useSituacao, type EmpresaAtual } from '../../dados/empresa';
import { nomeOuEmail } from '../../dominio/convite';
import { PAPEIS } from '../../dominio/permissao';
import type { Membro, Papel } from '../../dominio/tipos';
import { Bloco } from '../../ui/Bloco';
import { Botao } from '../../ui/Botao';
import { Folha } from '../../ui/Folha';
import { Foto } from '../../ui/Foto';
import { useToqueDuplo } from '../../ui/toqueDuplo';
import { useConectado } from '../../ui/useConectado';
import { useFocoDeVolta } from '../../ui/useFocoDeVolta';
import estilos from './Pessoas.module.css';

export const nomeDe = (m: Membro) => nomeOuEmail(m.nome, m.email);
export const porNome = (a: Membro, b: Membro) => nomeDe(a).localeCompare(nomeDe(b), 'pt-BR') || a.uid.localeCompare(b.uid);

/** Os papéis, um embaixo do outro, cada um explicado em uma linha. `semAcesso`: o que acontece com quem fica sem papel aqui. */
export function EscolherPapel({ pergunta, semAcesso, valor, aoEscolher }: {
  pergunta: string; semAcesso: string; valor: Papel | null; aoEscolher: (p: Papel | null) => void;
}) {
  const nome = useId();
  const opcoes = [...PAPEIS, { id: null, nome: 'Sem acesso', explica: semAcesso }];
  return (
    <fieldset className={estilos.opcoes}>
      <legend>{pergunta}</legend>
      {opcoes.map((o) => (
        <label key={o.nome} className={estilos.marcar}>
          <input type="radio" name={nome} checked={valor === o.id} onChange={() => aoEscolher(o.id)} />
          <span>{o.nome}<small>{o.explica}</small></span>
        </label>
      ))}
    </fieldset>
  );
}

/**
 * Todas as pessoas da empresa, com o acesso de cada uma e "Alterar", que abre uma folha com `miolo`.
 * Organizador vê tudo, então não tem o que alterar. Se a pessoa sair da empresa com a folha aberta, ela fecha.
 */
export function PessoasComPapel({ atual, acessoDe, miolo }: {
  atual: EmpresaAtual; acessoDe: (uid: string) => string[]; miolo: (m: Membro, aoTerminar: () => void) => ReactNode;
}) {
  const { eu, membros } = atual;
  const { daCopia } = useSituacao();
  const conectado = useConectado();
  const [aberta, setAberta] = useState<string | null>(null);
  const tocado = useRef<Element | null>(null);
  const sumindo = useFocoDeVolta(() => document.getElementById('titulo'));
  const pessoa = [...membros.values()].find((m) => m.uid === aberta && !m.organizador) ?? null;
  const toque = useToqueDuplo(pessoa?.uid ?? '');
  useEffect(() => {
    if (aberta && !pessoa) { sumindo.current = tocado.current; setAberta(null); }
  });
  const id = useId();
  const todas = [...membros.values()].sort(porNome);
  return (
    <section {...toque}>
      <h2 id={id} className={estilos.titulo}>Quem tem acesso</h2>
      <p role="status" className={estilos.nota}>{!conectado && daCopia && 'Sem internet, pode faltar alguém aqui.'}</p>
      <Bloco>
        <ul className={estilos.lista} aria-labelledby={id}>
          {todas.map((m) => (
            <li key={m.uid} className={estilos.pessoa}>
              <Foto membro={{ ...m, nome: nomeDe(m) }} />
              <span className={estilos.nome}>
                {nomeDe(m)}{m.uid === eu.uid && ' (você)'}
                {(m.organizador ? ['Organizador: tem acesso a tudo'] : acessoDe(m.uid)).map((t) => <small key={t}>{t}</small>)}
              </span>
              {!m.organizador && (
                <Botao className={estilos.alterar} aria-label={`Alterar acesso de ${nomeDe(m)}`}
                  onClick={(e) => { tocado.current = e.currentTarget; setAberta(m.uid); }}>Alterar</Botao>
              )}
            </li>
          ))}
        </ul>
      </Bloco>
      {todas.every((m) => m.organizador) && <p className={estilos.nota}>Só há organizadores na empresa. Para dividir com mais gente, convide no início, em Pessoas.</p>}
      <Folha aberta={!!pessoa} titulo={pessoa ? nomeDe(pessoa) : ''} aoFechar={() => setAberta(null)}>
        {pessoa && <div key={pessoa.uid} className={estilos.pilha}>{miolo(pessoa, () => setAberta(null))}</div>}
      </Folha>
    </section>
  );
}
