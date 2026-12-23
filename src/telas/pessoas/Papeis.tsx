import { createContext, use, useEffect, useId, useRef, useState, type ReactNode } from 'react';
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

/** O que segura o acesso da pessoa da folha: 'entrando' tem um convite em uso; 'conferindo' ainda não se sabe. Os outros já não seguram: demorou demais. */
type Segura = 'entrando' | 'conferindo' | 'demorou' | 'convites demoraram' | null;
const Espera = createContext<Segura>(null);
const CONFERINDO = 'Conferindo os convites…';
const DEMORA = 'Está demorando. Se mudar agora, confira depois se ficou.';
const DEMORAM_CONVITES = 'A conferência dos convites está demorando. Se mudar agora, confira depois se ficou.';

function Entrando() {
  return useConectado() ? 'Entrando na empresa. O acesso aparece em instantes.' : 'Entrando na empresa. O acesso aparece quando a internet voltar.';
}

/** O botão que grava, no fim da folha. Espera o convite em uso acabar, sem mexer no que a pessoa já escolheu. */
export function Salvar({ aoSalvar }: { aoSalvar: () => void }) {
  const espera = use(Espera);
  const preso = espera === 'entrando' || espera === 'conferindo';
  return (
    <>
      <p role="status">{espera === 'entrando' ? <Entrando /> : espera === 'conferindo' ? CONFERINDO : espera === 'demorou' ? DEMORA : espera && DEMORAM_CONVITES}</p>
      <Botao principal aria-disabled={preso} onClick={() => { if (!preso) aoSalvar(); }}>Salvar</Botao>
    </>
  );
}

/**
 * Todas as pessoas da empresa, com o acesso de cada uma e "Alterar", que abre uma folha com `miolo`.
 * Organizador vê tudo, então não tem o que alterar. Quem acabou de entrar por um convite espera o servidor usá-lo: até lá,
 * ele apagaria o que fosse mudado aqui. Depois de 1 minuto a tela libera, com aviso: o servidor pode estar parado. Se a pessoa sair da empresa com a folha aberta, ela fecha.
 */
export function PessoasComPapel({ atual, acessoDe, miolo }: {
  atual: EmpresaAtual; acessoDe: (uid: string) => string[]; miolo: (m: Membro, aoTerminar: () => void) => ReactNode;
}) {
  const { eu, membros } = atual;
  const { daCopia, entrando, faltamConvites } = useSituacao();
  const conectado = useConectado();
  const [aberta, setAberta] = useState<string | null>(null);
  const tocado = useRef<Element | null>(null);
  const sumindo = useFocoDeVolta(() => document.getElementById('titulo'));
  const pessoa = [...membros.values()].find((m) => m.uid === aberta && !m.organizador) ?? null;
  const toque = useToqueDuplo(pessoa?.uid ?? '');
  const fechar = () => { sumindo.current = tocado.current; setAberta(null); }; // o "Alterar" tocado pode não estar mais lá
  useEffect(() => { if (aberta && !pessoa) fechar(); });
  const geral: Segura = faltamConvites && (faltamConvites === 'esperando' ? 'conferindo' : 'convites demoraram');
  const espera = (uid: string): Segura => { const dela = entrando.get(uid); return dela === 'esperando' ? 'entrando' : dela ?? geral; };
  const id = useId();
  const todas = [...membros.values()].sort(porNome);
  return (
    <section {...toque}>
      <h2 id={id} className={estilos.titulo}>Quem tem acesso</h2>
      <p role="status" className={estilos.nota}>{!conectado && daCopia && 'Sem internet, pode faltar alguém aqui.'}</p>
      <p role="status" className={estilos.nota}>{geral === 'conferindo' ? CONFERINDO : geral && DEMORAM_CONVITES}</p>
      <Bloco>
        <ul className={estilos.lista} aria-labelledby={id}>
          {todas.map((m) => (
            <li key={m.uid} className={estilos.pessoa}>
              <Foto membro={{ ...m, nome: nomeDe(m) }} />
              <span className={estilos.nome}>
                {nomeDe(m)}{m.uid === eu.uid && ' (você)'}
                {(m.organizador ? ['Organizador: tem acesso a tudo'] : acessoDe(m.uid)).map((t) => <small key={t}>{t}</small>)}
                {!m.organizador && espera(m.uid) === 'entrando' && <small><Entrando /></small>}
                {!m.organizador && entrando.get(m.uid) === 'demorou' && <small>{DEMORA}</small>}
              </span>
              {!m.organizador && espera(m.uid) !== 'entrando' && (
                <Botao className={estilos.alterar} aria-label={`Alterar acesso de ${nomeDe(m)}`} aria-disabled={espera(m.uid) === 'conferindo'}
                  onClick={(e) => { if (espera(m.uid) === 'conferindo') return; tocado.current = e.currentTarget; setAberta(m.uid); }}>Alterar</Botao>
              )}
            </li>
          ))}
        </ul>
      </Bloco>
      {todas.every((m) => m.organizador) && <p className={estilos.nota}>Só há organizadores na empresa. Para dividir com mais gente, convide no início, em Pessoas.</p>}
      <Folha aberta={!!pessoa} titulo={pessoa ? nomeDe(pessoa) : ''} aoFechar={fechar}>
        {pessoa && <Espera value={espera(pessoa.uid)}><div key={pessoa.uid} className={estilos.pilha}>{miolo(pessoa, fechar)}</div></Espera>}
      </Folha>
    </section>
  );
}
