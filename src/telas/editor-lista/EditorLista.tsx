import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { useEmpresa, type EmpresaAtual } from '../../dados/empresa';
import { NOME_MAXIMO, repetidosNoBanco, salvarEstrutura, useListas, type ListasRef } from '../../dados/listas';
import { useItens } from '../../dados/useItens';
import {
  ativos, cabeOutroCampo, configurarCampo, conferirEstrutura, igual, incluirCampo, juntarEstrutura, LISTA_CHEIA, moverCampo, mudarCampos, niveisPossiveis, nomeDoNivel,
  podePuxarProdutos, puxarProdutos, referenciaSuspensa, removerCampo, servemDeOrigem, trazerDeVolta, type Estrutura, type MudancaCampo,
} from '../../dominio/estrutura';
import { estaVazio } from '../../dominio/nome';
import { corDaOpcao, coresFirmes, opcoesDe } from '../../dominio/opcoes';
import { lerNumero } from '../../dominio/quantidade';
import type { Campo as CampoLista, Lista, NivelGrupo, TipoCampo } from '../../dominio/tipos';
import { Bloco } from '../../ui/Bloco';
import { Botao } from '../../ui/Botao';
import { Campo, CampoLongo, Escolha } from '../../ui/Campo';
import { Folha } from '../../ui/Folha';
import { Icone } from '../../ui/Icone';
import linhas from '../../ui/Linhas.module.css';
import { voltar } from '../../ui/rota';
import { Topo } from '../../ui/Topo';
import { useRascunho } from '../../ui/useRascunho';
import estilos from '../inicio/Inicio.module.css';
import { EsperarLista, SairSemSalvar, useLista } from '../lista/SemLista';
import { descreverCampo, emPalavras, NOMES_TIPOS, NUMERO_INVALIDO } from '../lista/textos';
import pessoas from '../pessoas/Pessoas.module.css';
import { CoresDasOpcoes } from './CoresDasOpcoes';
import meus from './EditorLista.module.css';

const estruturaDe = ({ campos, agrupamento, unidades, temQuantidade }: Lista): Estrutura => ({ campos, agrupamento, unidades, temQuantidade });
const mesma = (a: Estrutura, b: Estrutura) => igual([a.campos, a.agrupamento, a.unidades], [b.campos, b.agrupamento, b.unidades]);
const mensagem = (erro: unknown) => (erro instanceof RangeError ? erro.message : 'Não foi possível mudar. Tente de novo.');
/** Uma por linha, sem linha vazia nem repetida. */
const separar = (texto: string) => [...new Set(texto.split('\n').filter((l) => !estaVazio(l)).map((l) => l.trim()))];
const novoId = () => `c${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;

/** Os botões de mudar de lugar. Na ponta, o botão fica apagado mas continua com o foco. */
function SubirDescer({ nome, primeiro, ultimo, aoMover }: { nome: string; primeiro: boolean; ultimo: boolean; aoMover: (passo: -1 | 1) => void }) {
  return (
    <>
      <button type="button" className={meus.mover} aria-label={`Subir ${nome}`} aria-disabled={primeiro} onClick={() => !primeiro && aoMover(-1)}>
        <Icone nome="seta" className={meus.paraCima} />
      </button>
      <button type="button" className={meus.mover} aria-label={`Descer ${nome}`} aria-disabled={ultimo} onClick={() => !ultimo && aoMover(1)}>
        <Icone nome="seta" />
      </button>
    </>
  );
}

function Opcoes({ valor, aoMudar }: { valor: string; aoMudar: (v: string) => void }) {
  return <CampoLongo rotulo="Opções, uma em cada linha" value={valor} onChange={(e) => aoMudar(e.target.value)} />;
}

const PADROES_MARCACAO = [{ id: 'sim', nome: 'Sim' }, { id: 'nao', nome: 'Não' }];

interface PropsMudarCampo {
  campo: CampoLista;
  /** Sem ele, o item não entra de jeito nenhum: não há o que configurar. */
  daNome: boolean;
  /** As opções da lista e as criadas ao incluir itens. */
  opcoesEmUso: string[];
  aoMudar: (m: MudancaCampo) => void;
  aoRemover: () => void;
}

/** `aoMudar` recebe só o que a pessoa mudou nesta folha. */
function MudarCampo({ campo, daNome, opcoesEmUso, aoMudar, aoRemover }: PropsMudarCampo) {
  const nome = useRascunho(campo.nome);
  const opcoes = useRascunho(opcoesEmUso.join('\n'));
  const padrao = useRascunho(campo.padrao ?? '');
  const obrigatorio = useRascunho(campo.obrigatorio ? 'sim' : '');
  const [pintadas, setPintadas] = useState<Record<string, number>>({});
  const [erro, setErro] = useState<{ onde: 'nome' | 'padrao'; texto: string } | null>(null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (erro) form.current!.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(); }, [erro]);

  const todas = opcoes.mudou ? separar(opcoes.texto) : opcoesEmUso;
  const cores = { ...(opcoes.mudou ? coresFirmes(campo, todas, opcoesEmUso) : campo.cores), ...pintadas };
  const corDe = (o: string) => corDaOpcao({ opcoes: opcoes.mudou ? todas : campo.opcoes ?? [], cores }, o);
  /** A opção que já vinha preenchida saiu da lista: deixar de vir, em vez de voltar em cada item novo. */
  const jaVem = campo.tipo === 'escolha' && opcoes.mudou && !todas.includes(padrao.texto) ? '' : padrao.texto;

  function pronto(e: FormEvent) {
    e.preventDefault();
    if (estaVazio(nome.texto)) return setErro({ onde: 'nome', texto: 'Digite o nome do campo.' });
    if (campo.tipo === 'numero' && !estaVazio(jaVem) && lerNumero(jaVem) === null) return setErro({ onde: 'padrao', texto: NUMERO_INVALIDO });
    const limpo = estaVazio(jaVem) ? null : jaVem.trim();
    aoMudar({
      ...(nome.mudou && { nome: nome.texto.trim() }), ...(opcoes.mudou && { opcoes: todas }),
      ...((opcoes.mudou || Object.keys(pintadas).length > 0) && !igual(cores, campo.cores ?? {}) && { cores }),
      ...((padrao.mudou || jaVem !== padrao.texto) && { padrao: limpo }), ...(obrigatorio.mudou && { obrigatorio: obrigatorio.texto !== '' }),
    });
  }

  const configura = !daNome && campo.tipo !== 'quantidade';
  const escolhas = campo.tipo === 'escolha' ? (jaVem && !todas.includes(jaVem) ? [...todas, jaVem] : todas).map((o) => ({ id: o, nome: o })) : campo.tipo === 'marcacao' ? PADROES_MARCACAO : null;
  return (
    <form ref={form} className={estilos.semBorda} onSubmit={pronto} noValidate>
      <Campo rotulo="Nome do campo" data-foco-inicial value={nome.texto} maxLength={NOME_MAXIMO} erro={erro?.onde === 'nome' ? erro.texto : null} onChange={(e) => { nome.escrever(e.target.value); setErro(null); }} />
      <p className={estilos.apoio}>Tipo: {NOMES_TIPOS[campo.tipo]}. O tipo não muda depois de criado: para outro tipo, crie um campo novo.</p>
      {campo.tipo === 'escolha' && (
        <>
          <Opcoes valor={opcoes.texto} aoMudar={opcoes.escrever} />
          <CoresDasOpcoes todas={todas} corDe={corDe} aoPintar={(o, cor) => setPintadas({ ...pintadas, [o]: cor })} />
        </>
      )}
      {configura && escolhas && (
        <Escolha rotulo="Já vem preenchido com" valor={jaVem} opcoes={[{ id: '', nome: 'Nada' }, ...escolhas]} aoEscolher={padrao.escrever} />
      )}
      {configura && (campo.tipo === 'texto' || campo.tipo === 'numero') && (
        <Campo rotulo="Já vem preenchido com" inputMode={campo.tipo === 'numero' ? 'decimal' : 'text'} value={padrao.texto} erro={erro?.onde === 'padrao' ? erro.texto : null}
          onChange={(e) => { padrao.escrever(e.target.value); setErro(null); }} />
      )}
      {configura && (
        <label className={pessoas.marcar}>
          <input type="checkbox" checked={obrigatorio.texto !== ''} onChange={(e) => obrigatorio.escrever(e.target.checked ? 'sim' : '')} />
          <span>Obrigatório<small>O item só entra na lista com este campo preenchido.</small></span>
        </label>
      )}
      <Botao type="submit" principal>Pronto</Botao>
      <Botao onClick={aoRemover}>Remover campo</Botao>
      <p className={estilos.apoio}>O campo removido vai para "Campos removidos". O que já foi preenchido nele não se perde.</p>
    </form>
  );
}

/** A folha de um campo de escolha busca os itens, para mostrar também as opções criadas ao incluir um item. */
function MudarEscolha({ lista, ...resto }: Omit<PropsMudarCampo, 'opcoesEmUso'> & { lista: Lista }) {
  const { abertos, concluidos } = useItens({ empresaId: useEmpresa()!.empresa.id, listaId: lista.id });
  return <MudarCampo {...resto} opcoesEmUso={opcoesDe(resto.campo, { agrupamento: [] }, [...abertos, ...concluidos], {})} />;
}

function NovoCampo({ e, origens, aoIncluir }: { e: Estrutura; origens: Lista[]; aoIncluir: (c: CampoLista) => void }) {
  const [nome, setNome] = useState('');
  const [tipo, setTipo] = useState<TipoCampo>('texto');
  const [opcoes, setOpcoes] = useState('');
  const [origemId, setOrigemId] = useState(origens[0]?.id ?? '');
  const [erro, setErro] = useState<{ onde: 'nome' | 'tipo'; texto: string } | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const origem = origens.find((l) => l.id === origemId) ?? origens[0];

  function incluir(ev: FormEvent) {
    ev.preventDefault();
    if (estaVazio(nome)) {
      setErro({ onde: 'nome', texto: 'Digite o nome do campo.' });
      entrada.current?.focus();
      return;
    }
    if (tipo === 'referencia' && !origem) return setErro({ onde: 'tipo', texto: 'Ainda não há outra lista com um campo de texto para puxar os itens.' });
    const novo: CampoLista = {
      id: novoId(), nome: nome.trim(), tipo, ...(tipo === 'escolha' && { opcoes: separar(opcoes) }),
      ...(tipo === 'referencia' && { listaRef: origem!.id, listaRefNome: origem!.nome }),
    };
    try {
      conferirEstrutura(e.campos, [...e.campos, novo]);
      aoIncluir(novo);
    } catch (falha) {
      setErro({ onde: 'tipo', texto: mensagem(falha) });
    }
  }

  return (
    <form className={estilos.semBorda} onSubmit={incluir} noValidate>
      <Campo rotulo="Nome do campo" ref={entrada} data-foco-inicial value={nome} maxLength={NOME_MAXIMO} erro={erro?.onde === 'nome' ? erro.texto : null}
        onChange={(ev) => { setNome(ev.target.value); setErro(null); }} />
      <Escolha rotulo="Tipo" valor={tipo} opcoes={Object.entries(NOMES_TIPOS).map(([id, n]) => ({ id, nome: n }))}
        aoEscolher={(t) => { setTipo(t as TipoCampo); setErro(null); }} />
      <p role="alert">{erro?.onde === 'tipo' && erro.texto}</p>
      {tipo === 'escolha' && <Opcoes valor={opcoes} aoMudar={setOpcoes} />}
      {tipo === 'referencia' && origem && <Escolha rotulo="Lista de onde vêm os itens" valor={origem.id} opcoes={origens} aoEscolher={setOrigemId} />}
      <Botao type="submit" principal>Incluir campo</Botao>
    </form>
  );
}

/** `aoMudar` recebe `null` se a pessoa não mudou nada. */
function MudarUnidades({ unidades, aoMudar }: { unidades: string[]; aoMudar: (u: string[] | null) => void }) {
  const { texto, mudou, escrever } = useRascunho(unidades.join('\n'));
  return (
    <form className={estilos.semBorda} onSubmit={(ev) => { ev.preventDefault(); aoMudar(mudou ? separar(texto) : null); }}>
      <CampoLongo rotulo="Unidades, uma em cada linha" data-foco-inicial value={texto} onChange={(ev) => escrever(ev.target.value)} />
      <Botao type="submit" principal>Pronto</Botao>
    </form>
  );
}

/** Uma escolha por toque: cada linha faz e fecha. */
function EscolherLinha({ itens, vazio }: { itens: { chave: string; nome: string; aoTocar: () => void }[]; vazio: string }) {
  if (itens.length === 0) return <p>{vazio}</p>;
  return (
    <ul className={`${linhas.linhas} ${meus.naFolha}`}>
      {itens.map((i) => <li key={i.chave}><button type="button" className={linhas.linha} onClick={i.aoTocar}><span>{i.nome}</span></button></li>)}
    </ul>
  );
}

function Secao({ titulo, nota, children }: { titulo: string; nota?: ReactNode; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <section>
      <h2 id={id} tabIndex={-1} className={linhas.titulo}>{titulo}</h2>
      {nota && <p className={linhas.nota}>{nota}</p>}
      <Bloco>{children(id)}</Bloco>
    </section>
  );
}

type Aberta = { qual: 'campo'; id: string } | { qual: 'novo' | 'grupo' | 'unidades' | 'puxar' | 'sair' };

/** O que a pessoa já mudou e a versão da lista de onde partiu. */
interface Rascunho { base: Lista; e: Estrutura }
const porSalvar = ({ base, e }: Rascunho) => !mesma(e, estruturaDe(base));

const PERDE = 'O que você mudou nos campos será perdido.';

function Editor({ lista, refs, origens, guardado }: { lista: Lista; refs: ListasRef; origens: Lista[]; guardado: RefObject<Rascunho | null> }) {
  // `base` é o que o banco tinha quando `e` partiu dele. Se outra pessoa muda a lista, `e` recebe a mudança e segue.
  const [{ base, e }, setEstado] = useState<Rascunho>(() => guardado.current ?? { base: lista, e: estruturaDe(lista) });
  if (lista !== base) {
    const mudou = !mesma(estruturaDe(lista), estruturaDe(base));
    setEstado({ base: lista, e: mudou ? juntarEstrutura(estruturaDe(base), e, estruturaDe(lista)) : e });
  }
  useEffect(() => { guardado.current = { base, e }; }, [guardado, base, e]);
  const [aberta, setAberta] = useState<Aberta | null>(null);
  const [recado, setRecado] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const suja = porSalvar({ base, e });
  const mostrar = ativos(e.campos);
  const cabe = cabeOutroCampo(e, repetidosNoBanco(lista.id));
  const removidos = e.campos.filter((c) => c.removido);
  const daNome = mostrar.find((c) => c.tipo === 'texto' || c.tipo === 'referencia');
  const suspensos = mostrar.filter((c) => referenciaSuspensa(c, base) && base.campos.some((b) => b.id === c.id));
  const nomeNivel = (n: NivelGrupo) => nomeDoNivel(n, e, refs.listas);
  const chaveNivel = (n: NivelGrupo) => `${n.campoId}/${n.campoRefId ?? ''}`;

  function mudar(nova: Estrutura, dizer = '') {
    setEstado((s) => ({ ...s, e: nova }));
    setErro(null);
    setRecado(dizer);
    setAberta(null);
  }

  /** Quando o botão tocado some da tela, sozinho ou com a linha dele: o foco vai para o título da tela. */
  const focarTitulo = () => requestAnimationFrame(() => { if (document.activeElement === document.body) document.getElementById('titulo')?.focus(); });

  function devolver(c: CampoLista) {
    try {
      mudar(trazerDeVolta(e, c.id), `${c.nome} voltou para os campos.`);
      focarTitulo();
    } catch (falha) {
      setErro(mensagem(falha));
    }
  }

  function moverNivel(i: number, passo: -1 | 1) {
    const agrupamento = [...e.agrupamento];
    [agrupamento[i], agrupamento[i + passo]] = [agrupamento[i + passo]!, agrupamento[i]!];
    mudar({ ...e, agrupamento }, `${nomeNivel(e.agrupamento[i]!)}: lugar ${i + passo + 1} de ${agrupamento.length}`);
  }

  const [saindo, setSaindo] = useState(false);
  useEffect(() => { if (saindo) voltar(`/lista/${lista.id}`); }, [saindo, lista.id]);
  /** Só volta depois de a guarda ser solta, no efeito acima. */
  function sair() { setEstado({ base, e: estruturaDe(base) }); setAberta(null); setSaindo(true); }

  function salvar() {
    try {
      salvarEstrutura(base, e);
      sair();
    } catch (falha) {
      setErro(mensagem(falha));
    }
  }

  const campoAberto = aberta?.qual === 'campo' ? mostrar.find((c) => c.id === aberta.id) : undefined;
  const doCampo = (campo: CampoLista) => ({
    campo, daNome: campo === daNome,
    aoMudar: (m: MudancaCampo) => mudar(mudarCampos(e, (c) => (c.id === campo.id ? configurarCampo(c, m) : c))),
    aoRemover: () => { mudar(removerCampo(e, campo.id), `${campo.nome} foi para "Campos removidos".`); focarTitulo(); },
  });
  const fechar = () => setAberta(null);
  return (
    <>
      <Topo titulo={`Campos de ${lista.nome}`} aoVoltar={() => (suja ? setAberta({ qual: 'sair' }) : voltar(`/lista/${lista.id}`))} />
      <p role="status" className={linhas.nota}>{recado}</p>

      <Secao titulo="Campos" nota={!daNome && 'Sem um campo de texto, os itens ficam sem nome.'}>
        {(id) => (
          <>
            <ul className={linhas.linhas} aria-labelledby={id}>
              {mostrar.map((c, i) => (
                <li key={c.id} className={linhas.linha}>
                  <span>{c.nome}<small>{descreverCampo(c, suspensos.includes(c) ? base : { referencias: c.listaRef ? [c.listaRef] : [] }, refs)}</small>{c === daNome ? <small>Dá nome aos itens</small> : c.obrigatorio && <small>Obrigatório</small>}{c.padrao && <small>Já vem com {c.tipo === 'marcacao' ? PADROES_MARCACAO.find((p) => p.id === c.padrao)?.nome : c.padrao}</small>}</span>
                  <div className={meus.acoes}>
                    <SubirDescer nome={c.nome} primeiro={i === 0} ultimo={i === mostrar.length - 1}
                      aoMover={(passo) => mudar(moverCampo(e, c.id, passo), `${c.nome}: lugar ${i + passo + 1} de ${mostrar.length}`)} />
                    <Botao aria-label={`Alterar ${c.nome}`} onClick={() => setAberta({ qual: 'campo', id: c.id })}>Alterar</Botao>
                  </div>
                </li>
              ))}
            </ul>
            {cabe
              ? <button type="button" className={`${linhas.linha} ${linhas.acao}`} onClick={() => setAberta({ qual: 'novo' })}><span>Novo campo</span></button>
              : <div className={linhas.linha}><span>{LISTA_CHEIA}</span></div>}
            {cabe && podePuxarProdutos(e) && (
              <button type="button" className={`${linhas.linha} ${linhas.acao}`} onClick={() => setAberta({ qual: 'puxar' })}><span>Puxar produtos de outra lista</span></button>
            )}
          </>
        )}
      </Secao>
      {suspensos.length > 0 && (
        <p className={`${linhas.nota} ${meus.explica}`}>
          Quem ligou {suspensos.length === 1 ? 'esse campo à outra lista' : 'esses campos às outras listas'} perdeu o acesso a ela. Os dados voltam sozinhos quando o acesso voltar. Se preferir, crie um campo novo.
        </p>
      )}

      <Secao titulo="Grupos" nota={e.agrupamento.length === 0 ? 'Os itens aparecem numa lista só, sem grupos.' : 'O primeiro é o grupo de fora.'}>
        {(id) => (
          <>
            {e.agrupamento.length > 0 && (
              <ol className={linhas.linhas} aria-labelledby={id}>
                {e.agrupamento.map((n, i) => (
                  <li key={chaveNivel(n)} className={linhas.linha}>
                    <span>{nomeNivel(n)}</span>
                    <div className={meus.acoes}>
                      <SubirDescer nome={`grupo ${nomeNivel(n)}`} primeiro={i === 0} ultimo={i === e.agrupamento.length - 1} aoMover={(passo) => moverNivel(i, passo)} />
                      <Botao aria-label={`Tirar grupo ${nomeNivel(n)}`} onClick={() => { mudar({ ...e, agrupamento: e.agrupamento.filter((x) => x !== n) }, `Grupo ${nomeNivel(n)} tirado.`); focarTitulo(); }}>Tirar</Botao>
                    </div>
                  </li>
                ))}
              </ol>
            )}
            <button type="button" className={`${linhas.linha} ${linhas.acao}`} onClick={() => setAberta({ qual: 'grupo' })}><span>Novo grupo</span></button>
          </>
        )}
      </Secao>

      {mostrar.some((c) => c.tipo === 'quantidade') && (
        <Secao titulo="Unidades">
          {() => (
            <div className={linhas.linha}>
              <span>{e.unidades.length > 0 ? emPalavras(e.unidades) : 'Nenhuma'}</span>
              <Botao aria-label="Alterar unidades" onClick={() => setAberta({ qual: 'unidades' })}>Alterar</Botao>
            </div>
          )}
        </Secao>
      )}

      {removidos.length > 0 && (
        <Secao titulo="Campos removidos" nota="O que foi preenchido neles continua guardado.">
          {(id) => (
            <ul className={linhas.linhas} aria-labelledby={id}>
              {removidos.map((c) => (
                <li key={c.id} className={linhas.linha}>
                  <span>
                    {c.nome}
                    <small>{NOMES_TIPOS[c.tipo]}</small>
                    {c.tipo === 'referencia' && !c.listaRef && <small>{c.listaRefNome ? `A ligação com a lista ${c.listaRefNome} foi desfeita` : 'A ligação com a outra lista foi desfeita'}. Para puxar de novo, crie um campo novo.</small>}
                  </span>
                  {(c.tipo !== 'referencia' || c.listaRef) && <Botao aria-label={`Trazer ${c.nome} de volta`} onClick={() => devolver(c)}>Trazer de volta</Botao>}
                </li>
              ))}
            </ul>
          )}
        </Secao>
      )}

      <div className={meus.salvar}>
        <p role="alert">{erro}</p>
        <Botao principal onClick={salvar}>Salvar campos</Botao>
      </div>

      <Folha aberta={!!campoAberto} titulo={`Alterar ${campoAberto?.nome ?? 'campo'}`} aoFechar={fechar}>
        {campoAberto && (
          campoAberto.tipo === 'escolha' ? <MudarEscolha key={campoAberto.id} lista={lista} {...doCampo(campoAberto)} /> : <MudarCampo key={campoAberto.id} opcoesEmUso={[]} {...doCampo(campoAberto)} />
        )}
      </Folha>
      <Folha aberta={aberta?.qual === 'novo'} titulo="Novo campo" aoFechar={fechar}>
        <NovoCampo e={e} origens={origens} aoIncluir={(c) => { mudar(incluirCampo(e, c), `${c.nome} incluído no fim dos campos.`); focarTitulo(); }} />
      </Folha>
      <Folha aberta={aberta?.qual === 'grupo'} titulo="Novo grupo" aoFechar={fechar}>
        <EscolherLinha vazio="Todos os campos que servem já são grupos." itens={niveisPossiveis(e, refs.listas).map(({ nivel, nome }) => ({
          chave: chaveNivel(nivel), nome, aoTocar: () => mudar({ ...e, agrupamento: [...e.agrupamento, nivel] }, `Grupo ${nome} incluído.`),
        }))} />
      </Folha>
      <Folha aberta={aberta?.qual === 'unidades'} titulo="Unidades" aoFechar={fechar}>
        <MudarUnidades unidades={e.unidades} aoMudar={(unidades) => mudar(unidades ? { ...e, unidades } : e)} />
      </Folha>
      <Folha aberta={aberta?.qual === 'puxar'} titulo="Puxar produtos de outra lista" aoFechar={fechar}>
        <div className={estilos.semBorda}>
          {origens.length > 0 && <p>O campo Produto passa a usar os itens da lista escolhida, com os grupos Tipo e Subtipo de lá, se houver. Os campos Produto, Tipo e Subtipo de agora vão para "Campos removidos".</p>}
          <EscolherLinha vazio="Ainda não há outra lista. Crie antes uma com os produtos e os campos Tipo e Subtipo." itens={origens.map((o) => ({
            chave: o.id, nome: o.nome, aoTocar: () => { mudar(puxarProdutos(e, o, novoId()), `Produto agora vem da lista ${o.nome}.`); focarTitulo(); },
          }))} />
        </div>
      </Folha>
      <SairSemSalvar suja={suja} aberta={aberta?.qual === 'sair'} texto={PERDE} ficar="Continuar editando"
        aoPerguntar={() => setAberta({ qual: 'sair' })} aoFechar={fechar} aoSair={sair} />
    </>
  );
}

/** Campos, grupos e unidades de uma lista. As regras do banco só deixam o organizador mudar. */
export function EditorLista({ id, eu }: { id: string; eu: EmpresaAtual['eu'] }) {
  const { lista, jaViu } = useLista(id);
  // Fica aqui, e não no Editor, para não se perder se a busca falhar: a lista sai da tela até o servidor responder.
  const guardado = useRef<Rascunho | null>(null);
  const listas = useListas(); // organizador lê todas, e quem não organiza não passa daqui
  if (!lista) {
    return (
      <EsperarLista id={id} jaViu={jaViu} texto={PERDE} porSalvar={() => !!guardado.current && porSalvar(guardado.current)}
        aoDescartar={() => { guardado.current = null; }} />
    );
  }
  if (!eu.organizador) {
    return (
      <>
        <Topo titulo={lista.nome} aoVoltar={() => voltar(`/lista/${id}`)} />
        <Bloco className={estilos.pilha}><p role="status">Só quem organiza a empresa muda os campos.</p></Bloco>
      </>
    );
  }
  if (lista.arquivada) {
    const perdeu = guardado.current && porSalvar(guardado.current);
    return (
      <>
        <Topo titulo={lista.nome} aoVoltar={() => voltar(`/lista/${id}`)} />
        <Bloco className={estilos.pilha}>
          <p role="status">Esta lista está arquivada: só para leitura. Para mudar os campos, desarquive a lista.{perdeu && ' O que você mudou aqui não foi salvo.'}</p>
        </Bloco>
      </>
    );
  }
  return <Editor lista={lista} refs={{ listas: new Map(listas.map((l) => [l.id, l])), negadas: new Set() }} origens={servemDeOrigem(listas, id)} guardado={guardado} />;
}
