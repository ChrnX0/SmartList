import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useCancelamentos } from '../../dados/cancelamentos';
import { cancelarConvite, convidar, membroComEmail, mudarOrganizador, removerMembro, renomearEmpresa, type EmpresaAtual } from '../../dados/empresa';
import { aoRecusar } from '../../dados/pendentes';
import { lerEmail } from '../../dominio/convite';
import { erroNoNome, NOME_MAXIMO } from '../../dominio/nome';
import type { Convite, Membro } from '../../dominio/tipos';
import { Bloco } from '../../ui/Bloco';
import { Botao } from '../../ui/Botao';
import { Campo } from '../../ui/Campo';
import { compartilhar } from '../../ui/compartilhar';
import { Folha } from '../../ui/Folha';
import { Foto } from '../../ui/Foto';
import { useConectado } from '../../ui/useConectado';
import { segurarToque, useToqueDuplo } from '../../ui/toqueDuplo';
import { useFocoDeVolta } from '../../ui/useFocoDeVolta';
import { useRascunho } from '../../ui/useRascunho';
import { Cancelamentos } from './Cancelamentos';
import { nomeDe, porNome } from './Papeis';
import estilos from './Pessoas.module.css';

/** O que o organizador pode fazer com outra pessoa. Remover pede confirmação: a pessoa perde o acesso a tudo. */
function Acoes({ membro, remover, aoTerminar }: { membro: Membro; remover: boolean; aoTerminar: (removeu: boolean) => void }) {
  const [passo, setPasso] = useState<'escolher' | 'confirmar' | 'voltou'>(remover ? 'confirmar' : 'escolher');
  const nome = nomeDe(membro);
  // A troca de passo tira da tela o botão tocado; `autoFocus` leva o foco para o que entra no lugar.
  // E o que entra fica debaixo do dedo: sem `segurarToque`, um toque duplo já confirmaria.
  if (passo === 'confirmar') {
    return (
      <div className={estilos.pilha}>
        <p role="alert">Remover {nome}? Quem sai perde o acesso a todas as listas e só volta com um convite novo.</p>
        <Botao autoFocus data-foco-inicial onClick={(e) => { segurarToque(e); setPasso('voltou'); }}>Cancelar</Botao>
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
      <Botao autoFocus={passo === 'voltou'} onClick={(e) => { segurarToque(e); setPasso('confirmar'); }}>Remover da empresa</Botao>
    </div>
  );
}

/** Pergunta antes de fazer. O foco começa em desistir, e o leitor de tela lê a pergunta junto com esse botão. */
function Confirmar({ textos, nao, sim, aoDesistir, aoConfirmar }: {
  textos: string[]; nao: string; sim: string; aoDesistir: () => void; aoConfirmar: () => void;
}) {
  const id = useId();
  return (
    <div className={estilos.pilha}>
      <div id={id} className={estilos.pilha}>{textos.map((t) => <p key={t}>{t}</p>)}</div>
      <Botao data-foco-inicial aria-describedby={id} onClick={aoDesistir}>{nao}</Botao>
      <Botao principal onClick={aoConfirmar}>{sim}</Botao>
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

/** `confirmando`: o e-mail de quem vai ser organizador. Fica em `Pessoas`, que precisa saber qual folha está aberta. */
function Convidar({ atual, convidados, confirmando, setConfirmando }: {
  atual: EmpresaAtual; convidados: Convite[]; confirmando: string | null; setConfirmando: (email: string | null) => void;
}) {
  const [texto, setTexto] = useState('');
  const [organizador, setOrganizador] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [feito, setFeito] = useState<{ email: string; jaTinha: boolean } | null>(null);
  const conectado = useConectado();
  const cancelamentos = useCancelamentos();
  // Cancelado, não há mais convite para mandar o link.
  useEffect(() => {
    setFeito((f) => (f && cancelamentos.some((c) => c.email === f.email && c.empresaId === atual.empresa.id) ? null : f));
  }, [cancelamentos, atual.empresa.id]);
  // Entrou, o recado de que está convidando ficou velho.
  useEffect(() => { setFeito((f) => (f && membroComEmail(atual, f.email) ? null : f)); }, [atual]);
  // Recusado, o recado e o botão de mandar o link somem: quem diz o que houve é o aviso de recusa.
  useEffect(() => aoRecusar((ops) => {
    setFeito((f) => (f && ops.some((op) => op.caminho.endsWith(`/convites/${f.email}`)) ? null : f));
  }), []);
  const campo = useRef<HTMLInputElement>(null);
  // O convite saiu e o campo se esvaziou: o segundo toque acharia o campo vazio e mostraria um erro. Digitar encerra.
  const [saiu, setSaiu] = useState(false);
  const toque = useToqueDuplo(String(saiu));

  function recusar(motivo: string) {
    setErro(motivo);
    setFeito(null);
    campo.current?.focus();
  }

  function enviar(confirmado: boolean) {
    setConfirmando(null);
    const email = lerEmail(texto);
    if (!email) return recusar('Digite um e-mail completo, como nome@gmail.com.');
    const membro = membroComEmail(atual, email);
    if (membro) return recusar(`${email} já faz parte da empresa.`);
    // Convite que já existe só é gravado de novo se for para dar mais acesso.
    const antes = convidados.find((c) => c.email === email);
    const jaTinha = !!antes && (antes.organizador || !organizador);
    if (!jaTinha && organizador && !confirmado) return setConfirmando(email);
    if (!jaTinha) convidar({ email, organizador, papeisEspaco: {}, papeisLista: {} });
    setFeito({ email, jaTinha });
    setTexto('');
    setSaiu(true);
    setOrganizador(false);
  }

  const recado = feito && (feito.jaTinha ? `${feito.email} já tinha convite, e ele continua valendo.`
    // O servidor ainda pode recusar, então o texto não diz que o convite já existe.
    : conectado ? `Convidando ${feito.email}. Se não der certo, o app avisa.` : `O convite para ${feito.email} só vale quando a internet voltar.`);
  return (
    <Bloco>
      <form className={`${estilos.pilha} ${estilos.formulario}`} onSubmit={(e: FormEvent) => { e.preventDefault(); enviar(false); }} noValidate {...toque}>
        <Campo rotulo="E-mail Google da pessoa" ref={campo} value={texto} erro={erro}
          inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          onChange={(e) => { setTexto(e.target.value); setErro(null); setSaiu(false); }} />
        <label className={estilos.marcar}>
          <input type="checkbox" checked={organizador} onChange={(e) => setOrganizador(e.target.checked)} />
          <span>Organizador: vê todas as listas, convida e remove pessoas</span>
        </label>
        <Botao type="submit" principal>Convidar</Botao>
        <p role="status">{recado && `${recado} O SmartList não manda e-mail: envie o link do app para a pessoa.`}</p>
        {feito && <CompartilharLink key={feito.email} email={feito.email} nomeEmpresa={atual.empresa.nome} />}
      </form>
      <Folha aberta={confirmando !== null} titulo="Convidar organizador" aoFechar={() => setConfirmando(null)}>
        <Confirmar nao="Voltar" sim="Convidar como organizador"
          textos={[`Convidar ${confirmando} como organizador?`, 'A pessoa terá acesso a tudo: vê todas as listas, convida e remove pessoas.']}
          aoDesistir={() => setConfirmando(null)} aoConfirmar={() => enviar(true)} />
      </Folha>
    </Bloco>
  );
}

function MudarNome({ atual, aoTerminar }: { atual: string; aoTerminar: () => void }) {
  const { texto, atualMudou, escrever } = useRascunho(atual);
  const [erro, setErro] = useState<string | null>(null);
  const campo = useRef<HTMLInputElement>(null);

  function salvar(e: FormEvent) {
    e.preventDefault();
    const problema = erroNoNome(texto, 'da empresa');
    if (problema) {
      setErro(problema);
      campo.current?.focus();
      return;
    }
    if (texto.trim() !== atual) renomearEmpresa(texto);
    aoTerminar();
  }

  return (
    <form className={estilos.pilha} onSubmit={salvar} noValidate>
      <p>Todos da empresa veem este nome.</p>
      <Campo rotulo="Nome da empresa" ref={campo} data-foco-inicial value={texto} maxLength={NOME_MAXIMO} erro={erro}
        onChange={(e) => { escrever(e.target.value); setErro(null); }} />
      <p role="status">{atualMudou && `O nome mudou para "${atual}". Se você salvar, vale o que está no campo.`}</p>
      <Botao type="submit" principal>Salvar</Botao>
    </form>
  );
}

/** Quem faz parte da empresa. Só o organizador vê as ações, e as regras do banco garantem o mesmo no servidor. */
export function Pessoas({ atual, convidados, incompleta }: { atual: EmpresaAtual; convidados: Convite[]; incompleta: boolean }) {
  const { eu, membros } = atual;
  const [pessoaAberta, setPessoaAberta] = useState<{ uid: string; remover: boolean } | null>(null);
  const [conviteAberto, setConviteAberto] = useState<string | null>(null); // o e-mail
  const [mudandoNome, setMudandoNome] = useState(false);
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const toque = useToqueDuplo(`${pessoaAberta?.uid} ${conviteAberto} ${mudandoNome} ${confirmando}`); // qual folha está aberta
  const titulo = useRef<HTMLHeadingElement>(null);
  const sumindo = useFocoDeVolta(() => titulo.current);
  const tocado = useRef<Element | null>(null); // o botão que abriu a folha; ao fechar, o foco volta para ele
  const id = useId();
  // Vem sempre da lista atual: se a pessoa sair ou eu deixar de organizar, a folha fecha.
  const aberto = (eu.organizador && pessoaAberta && membros.get(pessoaAberta.uid)) || null;
  // O mesmo vale para o convite: se a pessoa entrar com a pergunta aberta, não há mais o que cancelar.
  const convite = (eu.organizador && convidados.find((c) => c.email === conviteAberto)) || null;

  const organizava = useRef(eu.organizador);
  useEffect(() => {
    // Quem deixa de organizar perde os botões e as folhas de uma vez, com o foco que estava neles.
    if (organizava.current && !eu.organizador && document.activeElement === document.body) titulo.current?.focus();
    organizava.current = eu.organizador;
    if (pessoaAberta && !aberto) { sumindo.current = tocado.current; setPessoaAberta(null); }
    if (conviteAberto && !convite) { sumindo.current = tocado.current; setConviteAberto(null); }
    if (confirmando && !eu.organizador) setConfirmando(null);
    if (mudandoNome && !eu.organizador) { sumindo.current = tocado.current; setMudandoNome(false); }
  });

  return (
    <section {...toque}>
      <h3 id={id} ref={titulo} tabIndex={-1} className={estilos.titulo}>Pessoas</h3>
      <p role="status" className={estilos.nota}>{incompleta && 'Sem internet, a lista pode estar incompleta.'}</p>
      <Cancelamentos atual={atual} aoDispensar={() => titulo.current?.focus()}
        aoRemover={(m, botao) => { tocado.current = botao; setPessoaAberta({ uid: m.uid, remover: true }); }} />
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
                <Botao className={estilos.alterar} aria-label={`Alterar ${nomeDe(m)}`} onClick={(e) => { tocado.current = e.currentTarget; setPessoaAberta({ uid: m.uid, remover: false }); }}>Alterar</Botao>
              )}
            </li>
          ))}
        </ul>
      </Bloco>
      {eu.organizador && (
        <>
          <h3 className={estilos.titulo}>Convidar</h3>
          <Convidar atual={atual} convidados={convidados} confirmando={confirmando} setConfirmando={setConfirmando} />
          {convidados.length > 0 && (
            <>
              <h3 id={`${id}-convidados`} className={estilos.titulo}>Convidados que ainda não entraram</h3>
              <Bloco>
                <ul className={estilos.lista} aria-labelledby={`${id}-convidados`}>
                  {convidados.map((c) => (
                    <li key={c.email} className={`${estilos.pessoa} ${estilos.semFoto}`}>
                      <span className={estilos.nome}>{c.email}{c.organizador && <small>Organizador</small>}</span>
                      <Botao className={estilos.alterar} aria-label={`Cancelar convite de ${c.email}`} onClick={(e) => { tocado.current = e.currentTarget; setConviteAberto(c.email); }}>Cancelar convite</Botao>
                    </li>
                  ))}
                </ul>
              </Bloco>
            </>
          )}
          <h3 className={estilos.titulo}>Nome da empresa</h3>
          <Bloco>
            <div className={`${estilos.pessoa} ${estilos.semFoto}`}>
              <span className={estilos.nome}>{atual.empresa.nome}</span>
              <Botao className={estilos.alterar} aria-label="Mudar nome da empresa" onClick={(e) => { tocado.current = e.currentTarget; setMudandoNome(true); }}>Mudar nome</Botao>
            </div>
          </Bloco>
        </>
      )}
      <Folha aberta={mudandoNome && eu.organizador} titulo="Mudar nome da empresa" aoFechar={() => setMudandoNome(false)}>
        <MudarNome atual={atual.empresa.nome} aoTerminar={() => setMudandoNome(false)} />
      </Folha>
      <Folha aberta={aberto !== null} titulo={aberto ? nomeDe(aberto) : ''} aoFechar={() => setPessoaAberta(null)}>
        {aberto && (
          <Acoes membro={aberto} remover={!!pessoaAberta?.remover} aoTerminar={(foi) => { sumindo.current = foi ? tocado.current : null; setPessoaAberta(null); }} />
        )}
      </Folha>
      <Folha aberta={convite !== null} titulo="Cancelar convite" aoFechar={() => setConviteAberto(null)}>
        {convite && (
          <Confirmar nao="Manter convite" sim="Cancelar convite"
            textos={[`Cancelar o convite de ${convite.email}?`,
              convite.organizador ? 'O convite é de organizador, com acesso a tudo.' : 'O convite é de pessoa comum, que vê só as listas liberadas para ela.']}
            aoDesistir={() => setConviteAberto(null)}
            aoConfirmar={() => { cancelarConvite(convite.email); sumindo.current = tocado.current; setConviteAberto(null); }} />
        )}
      </Folha>
    </section>
  );
}
