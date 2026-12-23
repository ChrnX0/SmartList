import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { convidar, membroComEmail, mudarOrganizador, removerMembro, type EmpresaAtual } from '../../dados/empresa';
import { aoRecusar } from '../../dados/pendentes';
import { lerEmail, nomeOuEmail } from '../../dominio/convite';
import type { Convite, Membro } from '../../dominio/tipos';
import { Bloco } from '../../ui/Bloco';
import { Botao } from '../../ui/Botao';
import { Campo } from '../../ui/Campo';
import { compartilhar } from '../../ui/compartilhar';
import { Folha } from '../../ui/Folha';
import { Foto } from '../../ui/Foto';
import { useConectado } from '../../ui/useConectado';
import estilos from './Pessoas.module.css';

const nomeDe = (m: Membro) => nomeOuEmail(m.nome, m.email);
const porNome = (a: Membro, b: Membro) => nomeDe(a).localeCompare(nomeDe(b), 'pt-BR') || a.uid.localeCompare(b.uid);

/** O que o organizador pode fazer com outra pessoa. Remover pede confirmação: a pessoa perde o acesso a tudo. */
function Acoes({ membro, aoTerminar }: { membro: Membro; aoTerminar: (removeu: boolean) => void }) {
  const [passo, setPasso] = useState<'escolher' | 'confirmar' | 'voltou'>('escolher');
  const nome = nomeDe(membro);
  // A troca de passo tira da tela o botão tocado; `autoFocus` leva o foco para o que entra no lugar.
  if (passo === 'confirmar') {
    return (
      <div className={estilos.pilha}>
        <p role="alert">Remover {nome}? Quem sai perde o acesso a todas as listas e só volta com um convite novo.</p>
        <Botao autoFocus onClick={() => setPasso('voltou')}>Cancelar</Botao>
        <Botao principal onClick={() => { removerMembro(membro.uid); aoTerminar(true); }}>Remover</Botao>
      </div>
    );
  }
  return (
    <div className={estilos.pilha}>
      <p>{membro.email}</p>
      <p>Organizador vê todas as listas, convida e remove pessoas.</p>
      <Botao onClick={() => { mudarOrganizador(membro.uid, !membro.organizador); aoTerminar(false); }}>
        {membro.organizador ? 'Deixar de ser organizador' : 'Tornar organizador'}
      </Botao>
      <Botao autoFocus={passo === 'voltou'} onClick={() => setPasso('confirmar')}>Remover da empresa</Botao>
    </div>
  );
}

function CompartilharLink({ email, nomeEmpresa }: { email: string; nomeEmpresa: string }) {
  const [recado, setRecado] = useState<string | null>(null);
  const url = window.location.origin;

  async function tocar() {
    setRecado(null); // o mesmo recado de novo só é anunciado se antes sumir
    const resultado = await compartilhar(`Entre no SmartList com a conta Google ${email} para participar de ${nomeEmpresa}.`, url);
    if (resultado === 'copiado') setRecado('Link copiado. Cole na conversa com a pessoa.');
    if (resultado === 'falhou') setRecado(`Copie o link e mande para a pessoa: ${url}`);
  }

  return (
    <>
      <Botao onClick={tocar}>Compartilhar link</Botao>
      <p role="status">{recado}</p>
    </>
  );
}

function Convidar({ atual, convidados }: { atual: EmpresaAtual; convidados: Convite[] }) {
  const [texto, setTexto] = useState('');
  const [organizador, setOrganizador] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [feito, setFeito] = useState<{ email: string; jaTinha: boolean } | null>(null);
  const conectado = useConectado();
  // Recusado, o recado e o botão de mandar o link somem: quem diz o que houve é o aviso de recusa.
  useEffect(() => aoRecusar((ops) => {
    setFeito((f) => (f && ops.some((op) => op.caminho.endsWith(`/convites/${f.email}`)) ? null : f));
  }), []);
  const campo = useRef<HTMLInputElement>(null);

  function recusar(motivo: string) {
    setErro(motivo);
    setFeito(null);
    campo.current?.focus();
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    const email = lerEmail(texto);
    if (!email) return recusar('Digite um e-mail completo, como nome@gmail.com.');
    const membro = membroComEmail(atual, email);
    if (membro) return recusar(`${email} já faz parte da empresa.`);
    // Convite que já existe só é gravado de novo se for para dar mais acesso.
    const antes = convidados.find((c) => c.email === email);
    const jaTinha = !!antes && (antes.organizador || !organizador);
    if (!jaTinha) convidar({ email, organizador, papeisEspaco: {}, papeisLista: {} });
    setFeito({ email, jaTinha });
    setTexto('');
    setOrganizador(false);
  }

  const recado = feito && (feito.jaTinha ? `${feito.email} já tinha convite, e ele continua valendo.`
    // O servidor ainda pode recusar, então o texto não diz que o convite já existe.
    : conectado ? `Convidando ${feito.email}. Se não der certo, o app avisa.` : `O convite para ${feito.email} só vale quando a internet voltar.`);
  return (
    <Bloco>
      <form className={`${estilos.pilha} ${estilos.formulario}`} onSubmit={enviar} noValidate>
        <Campo rotulo="E-mail Google da pessoa" ref={campo} value={texto} erro={erro}
          inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          onChange={(e) => { setTexto(e.target.value); setErro(null); }} />
        <label className={estilos.marcar}>
          <input type="checkbox" checked={organizador} onChange={(e) => setOrganizador(e.target.checked)} />
          <span>Organizador: vê todas as listas, convida e remove pessoas</span>
        </label>
        <Botao type="submit" principal>Convidar</Botao>
        <p role="status">{recado && `${recado} O SmartList não manda e-mail: envie o link do app para a pessoa.`}</p>
        {feito && <CompartilharLink key={feito.email} email={feito.email} nomeEmpresa={atual.empresa.nome} />}
      </form>
    </Bloco>
  );
}

/** Quem faz parte da empresa. Só o organizador vê as ações, e as regras do banco garantem o mesmo no servidor. */
export function Pessoas({ atual, convidados, incompleta }: { atual: EmpresaAtual; convidados: Convite[]; incompleta: boolean }) {
  const { eu, membros } = atual;
  const [uidAberto, setUidAberto] = useState<string | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const removeu = useRef(false);
  const id = useId();
  // Vem sempre da lista atual: se a pessoa sair ou eu deixar de organizar, a folha fecha.
  const aberto = (eu.organizador && uidAberto !== null && membros.get(uidAberto)) || null;

  useEffect(() => {
    // A linha removida some com o botão que estava em foco; sem isto o teclado voltaria ao começo da página.
    if (!removeu.current || document.activeElement !== document.body) return;
    removeu.current = false;
    titulo.current?.focus();
  });

  return (
    <section>
      <h3 id={id} ref={titulo} tabIndex={-1} className={estilos.titulo}>Pessoas</h3>
      <p role="status" className={estilos.nota}>{incompleta && 'Sem internet, a lista pode estar incompleta.'}</p>
      <Bloco>
        <ul className={estilos.lista} aria-labelledby={id}>
          {[...membros.values()].sort(porNome).map((m) => (
            <li key={m.uid} className={estilos.pessoa}>
              <Foto membro={{ ...m, nome: nomeDe(m) }} />
              <span className={estilos.nome}>
                {nomeDe(m)}{m.uid === eu.uid && ' (você)'}
                {m.email !== nomeDe(m) && <small>{m.email}</small>}
                {m.organizador && <small>Organizador</small>}
              </span>
              {eu.organizador && m.uid !== eu.uid && (
                <Botao className={estilos.alterar} aria-label={`Alterar ${nomeDe(m)}`} onClick={() => setUidAberto(m.uid)}>Alterar</Botao>
              )}
            </li>
          ))}
        </ul>
      </Bloco>
      {eu.organizador && (
        <>
          <h3 className={estilos.titulo}>Convidar</h3>
          <Convidar atual={atual} convidados={convidados} />
          {convidados.length > 0 && (
            <>
              <h3 id={`${id}-convidados`} className={estilos.titulo}>Convidados que ainda não entraram</h3>
              <Bloco>
                <ul className={estilos.lista} aria-labelledby={`${id}-convidados`}>
                  {convidados.map((c) => (
                    <li key={c.email} className={`${estilos.pessoa} ${estilos.semFoto}`}>
                      <span className={estilos.nome}>{c.email}{c.organizador && <small>Organizador</small>}</span>
                    </li>
                  ))}
                </ul>
              </Bloco>
            </>
          )}
        </>
      )}
      <Folha aberta={aberto !== null} titulo={aberto ? nomeDe(aberto) : ''} aoFechar={() => setUidAberto(null)}>
        {aberto && <Acoes membro={aberto} aoTerminar={(foi) => { removeu.current = foi; setUidAberto(null); }} />}
      </Folha>
    </section>
  );
}
