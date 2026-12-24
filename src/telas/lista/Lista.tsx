import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { EmpresaAtual } from '../../dados/empresa';
import { gruposFechados, lembrarGrupo } from '../../dados/grupos';
import {
  baixarTudo, criarItem, darBaixa, desfazerBaixa, editarItem, excluirItem, recuperarItem, restaurar, somarPedido, type Baixa, type Ref,
} from '../../dados/itens';
import { arquivarLista, useEspacos } from '../../dados/listas';
import { useItens, type Itens } from '../../dados/useItens';
import { agrupar, type Grupo as GrupoDeItens } from '../../dominio/agrupamento';
import { ativos, referenciaSuspensa, textoSemAcesso } from '../../dominio/estrutura';
import { concluidoPeloServidor, situacao, tituloItem } from '../../dominio/item';
import { papelNaLista, podeArquivar, podeDuplicar } from '../../dominio/permissao';
import { mostrarQuantidade } from '../../dominio/quantidade';
import type { Item, Lista } from '../../dominio/tipos';
import { Aviso } from '../../ui/Aviso';
import { Bloco } from '../../ui/Bloco';
import { Botao } from '../../ui/Botao';
import { Elo } from '../../ui/Elo';
import { Folha } from '../../ui/Folha';
import { Icone } from '../../ui/Icone';
import linhas from '../../ui/Linhas.module.css';
import { ignorarSegundoToque, pontoDe, segurarToque, type Ponto } from '../../ui/toqueDuplo';
import { Topo } from '../../ui/Topo';
import { useConectado } from '../../ui/useConectado';
import { useFocoDeVolta } from '../../ui/useFocoDeVolta';
import { useHoje } from '../../ui/useHoje';
import { useSaida } from '../../ui/useSaida';
import simples from '../inicio/Inicio.module.css';
import { BotaoAvisos } from './BotaoAvisos';
import { Concluidos } from './Concluidos';
import { EditorItem, mudou, type DadosItem, type RascunhoItem } from './EditorItem';
import { Excluidos } from './Excluidos';
import { FolhaBaixa } from './FolhaBaixa';
import { FolhaHistorico } from './FolhaHistorico';
import { Grupo } from './Grupo';
import { LinhaItem, podeBaixar, podeEditar, type Acoes, type PropsLinha } from './LinhaItem';
import estilos from './Lista.module.css';
import { EsperarLista, useLista } from './SemLista';
import { detalhes, mostrarQuando, SEM_PESSOA, type Nomes } from './textos';
import { useFocoNaLista } from './useFocoNaLista';
import { useListaParada } from './useListaParada';
import { usePedidos } from './usePedidos';

const PERDE = 'O que você preencheu no item será perdido.';
const CONCLUIDA = 'Tudo concluído.';
const focar = (b: HTMLElement | null) => b?.focus();
const DESCONHECIDA = { nome: SEM_PESSOA, fotoUrl: '' };
const ordem = new Intl.Collator('pt-BR', { numeric: true });

/** O que o "Desfazer" do aviso faz. Sempre o contrário do que foi feito, nunca a volta do item inteiro. */
type Volta = { tipo: 'baixa'; baixa: Baixa } | { tipo: 'pedido'; soma: number } | { tipo: 'exclusao' };
interface Recado { texto: string; vez: number; volta?: Volta; item?: Item }
type Aberta = { qual: 'baixa' | 'historico'; id: string } | null;

/** O que dizer no lugar dos itens, ou acima deles. Nulo: nada a dizer. */
function recadoDaBusca({ abertos, concluidos, situacao: s, esperandoNomes }: Itens, conectado: boolean, edita: boolean): string | null {
  const vazia = abertos.length + concluidos.length === 0;
  if (s === 'negada') return 'Você não tem acesso aos itens desta lista.';
  if (s === 'falhou') return `Não foi possível ${vazia ? 'carregar' : 'atualizar'} os itens. O app continua tentando.`;
  if (esperandoNomes) return 'Carregando os itens…';
  if (s === 'carregando' || (s === 'copia' && abertos.length === 0)) {
    if (conectado) return abertos.length === 0 ? 'Carregando os itens…' : null;
    if (vazia) return 'Os itens desta lista ainda não estão neste aparelho. Eles aparecem quando a internet voltar.';
    if (s === 'carregando') return null;
  }
  if (vazia) return `Esta lista ainda não tem itens.${edita ? ' Toque em + no alto da tela para incluir o primeiro.' : ''}`;
  return abertos.length === 0 ? CONCLUIDA : null;
}

/** Por que alguns nomes não aparecem: uma frase por campo que puxa de uma lista que não dá para ler agora. */
function porQueFaltam({ semAcesso, faltando, listasRef, situacao: s, esperandoNomes }: Itens, lista: Lista): string[] {
  if (s === 'carregando' || s === 'negada' || esperandoNomes) return [];
  return ativos(lista.campos).flatMap((c) => {
    const id = c.listaRef ?? '';
    const nome = listasRef.get(id)?.nome ?? c.listaRefNome;
    if (semAcesso.has(id)) {
      return [`${textoSemAcesso(c, nome)}. ${referenciaSuspensa(c, lista) ? 'Quem ligou este campo a ela perdeu o acesso.' : 'Quem organiza a empresa pode liberar.'} Enquanto isso, ${c.nome} não aparece nos itens.`];
    }
    return faltando.has(id) ? [`Os itens ${nome ? `da lista ${nome}` : 'da outra lista'} ainda não chegaram a este aparelho. Enquanto isso, ${c.nome} não aparece.`] : [];
  });
}

/** O que dá para fazer com a lista inteira. Só entra o que esta pessoa pode. No editor de campos nada vale antes de "Salvar": ali o toque duplo não precisa de proteção. */
function AcoesDaLista({ lista, eu, aoArquivar }: { lista: Lista; eu: EmpresaAtual['eu']; aoArquivar: (botao: Element) => void }) {
  const espaco = useEspacos().find((e) => e.id === lista.espacoId);
  const muda = eu.organizador && !lista.arquivada;
  const elos = [
    ...(muda ? [['compartilhar', 'Compartilhar']] : []), ...(podeDuplicar(espaco, eu) ? [['duplicar', 'Duplicar lista']] : []), ...(muda ? [['campos', 'Editar campos']] : []),
  ];
  const arquiva = !lista.arquivada && podeArquivar(lista, eu);
  if (elos.length === 0 && !arquiva) return null;
  const classe = `${linhas.linha} ${linhas.acao}`;
  return (
    <Bloco className={simples.criarEspaco}>
      <ul className={linhas.linhas} aria-label="Ações da lista">
        {elos.map(([parte, nome]) => <li key={parte}><Elo para={`/lista/${lista.id}/${parte}`} onClickCapture={parte === 'campos' ? undefined : segurarToque} className={classe}><span>{nome}</span></Elo></li>)}
        {arquiva && <li><button type="button" className={classe} onClick={(e) => { segurarToque(e); aoArquivar(e.currentTarget); }}><span>Arquivar lista</span></button></li>}
      </ul>
    </Bloco>
  );
}

function Conteudo({ lista, atual, guardado }: { lista: Lista; atual: EmpresaAtual; guardado: RefObject<RascunhoItem | null> }) {
  const { eu, membros } = atual;
  const { arquivada } = lista;
  // Arquivada é só leitura para todos. Sem papel, a lista está saindo da tela: até lá, também.
  const papel = (!arquivada && papelNaLista(lista, eu)) || 'leitor';
  const edita = podeEditar(papel);
  const conectado = useConectado();
  const [verExcluidos, setVerExcluidos] = useState(false);
  const base: Ref = { empresaId: atual.empresa.id, listaId: lista.id };
  const dados = useItens(base, { verExcluidos: verExcluidos && edita });
  const { excluidos, refs, listasRef } = dados;

  const nomes = useMemo<Nomes>(
    () => ({ lista, pessoas: new Map([...membros].map(([uid, m]) => [uid, m.nome])), refs, listasRef }), [lista, membros, refs, listasRef],
  );
  const titulo = (i: Pick<Item, 'valores'>) => tituloItem(i, lista, refs, listasRef);
  const ref: Ref = { ...base, titulo };
  const porId = useMemo(() => new Map([...excluidos, ...dados.concluidos, ...dados.abertos].map((i) => [i.id, i])), [excluidos, dados.concluidos, dados.abertos]);
  const raiz = useRef<HTMLDivElement>(null);
  const parada = useListaParada(raiz, porId, dados);
  const { paradas, concluidos } = parada;
  /** O que a tela mostra em aberto: também o que esta pessoa acabou de concluir e ainda não saiu do lugar. */
  const abertos = useMemo(
    () => (paradas.size === 0 ? dados.abertos : [...dados.abertos.filter((i) => !paradas.has(i.id)), ...[...paradas.values()].map((p) => p.item)]), [dados.abertos, paradas],
  );
  const textos = useMemo(
    () => new Map([...abertos, ...concluidos].map((i) => [i.id, { nome: tituloItem(i, lista, refs, listasRef), detalhes: detalhes(i, nomes) }])),
    [abertos, concluidos, lista, refs, listasRef, nomes],
  );
  const grupos = useMemo(() => {
    const emOrdem = [...abertos].sort((a, b) => ordem.compare(textos.get(a.id)!.nome, textos.get(b.id)!.nome) || (a.id < b.id ? -1 : 1));
    return agrupar(emOrdem, lista, refs, listasRef, nomes.pessoas);
  }, [abertos, textos, lista, refs, listasRef, nomes]);
  const fechado = gruposFechados(lista.id); // lido de novo a cada desenho: um grupo pode sair da tela e voltar

  const dedo = useRef<Ponto | null>(null); // o último toque na tela; nulo se foi pelo teclado
  const tocando = useRef(false); // o que muda agora é resposta a esse toque
  const foco = useFocoNaLista(raiz, () => !dedo.current);
  const [aberta, setAberta] = useState<Aberta>(null);
  const [recado, setRecado] = useState<Recado | null>(null);
  const vez = useRef(0);
  const avisar = (texto: string, item?: Item, volta?: Volta) => setRecado({ texto, item, volta, vez: ++vez.current });
  /** O aviso sobre este item não serve mais: o que ele desfaria já foi desfeito por outro caminho. */
  const calar = (id: string) => setRecado((r) => (r?.item?.id === id ? null : r));

  // Outra pessoa restaurou o item depois da baixa: não há mais o que desfazer, nem se vier outra baixa.
  const agoraNele = recado?.volta?.tipo === 'baixa' ? porId.get(recado.item!.id)?.ultimo : undefined;
  const passou = agoraNele?.tipo === 'restauracao' && agoraNele.id !== recado!.item!.ultimo.id;
  useEffect(() => { if (passou) calar(recado!.item!.id); }, [passou, recado]);

  // ---- Toque duplo ----
  /** Baixa ou volta já pedida, com o `ultimo.id` de antes: o botão do item só volta a valer quando a tela mostrar a mudança. */
  const [pedidas, setPedidas] = useState<ReadonlyMap<string, string[]>>(new Map());
  const desligar = (id: string, ...antes: string[]) => setPedidas((m) => new Map(m).set(id, antes));
  useEffect(() => {
    const faltam = [...pedidas].filter(([id, antes]) => antes.includes(porId.get(id)?.ultimo.id ?? ''));
    if (faltam.length < pedidas.size) setPedidas(new Map(faltam));
  }, [pedidas, porId]);

  // ---- Mudanças ----
  function aoConcluirPedido(antes: Item, soma: number) {
    parada.parar(antes, { ...antes, pedida: antes.pedida + soma }, porId.get(antes.id)!.ultimo.id);
    avisar(`${titulo(antes)} concluído`, antes, { tipo: 'pedido', soma: -soma });
  }
  const pedidos = usePedidos(ref, (id) => porId.get(id), aoConcluirPedido);

  function baixar(id: string, milesimos: number | 'tudo') {
    const naTela = porId.get(id);
    const i = pedidos.gravar(id); // o que ele tocou em [−] e [+] vale antes da baixa
    if (!i || !naTela || (milesimos === 'tudo' && situacao(i).concluido)) return;
    const baixa = milesimos === 'tudo' ? baixarTudo(ref, i) : darBaixa(ref, i, milesimos);
    if (!baixa) return;
    const concluiu = situacao({ ...i, baixada: i.baixada + baixa.quantidade }).concluido;
    if (concluiu) parada.parar(i, { ...i, baixada: i.baixada + baixa.quantidade }, naTela.ultimo.id);
    if (dedo.current) ignorarSegundoToque(dedo.current, '#avisos'); // o aviso pode aparecer debaixo do dedo, com "Desfazer"
    desligar(id, naTela.ultimo.id, i.ultimo.id);
    avisar(concluiu ? `${titulo(i)} concluído` : `Baixa de ${mostrarQuantidade(baixa.quantidade)} em ${titulo(i)}`, naTela, { tipo: 'baixa', baixa });
  }

  function desfazer() {
    const { item, volta } = recado!;
    setRecado(null);
    if (!item || !volta || arquivada) return document.getElementById('titulo')?.focus();
    const i = porId.get(item.id) ?? item;
    foco.seguir(i.id);
    if (volta.tipo === 'baixa') return desfazerBaixa(ref, i, volta.baixa);
    if (volta.tipo === 'exclusao') return recuperarItem(ref, i);
    try { somarPedido(ref, i, volta.soma); } catch { avisar('Não deu para desfazer: o pedido passaria do limite.'); }
  }

  // ---- Editor ----
  const [rascunho, setRascunho] = useState<RascunhoItem | null>(guardado.current);
  const [perguntando, setPerguntando] = useState<'fechar' | 'excluir' | null>(null);
  const mudarRascunho = (r: RascunhoItem | null) => { guardado.current = r; setRascunho(r); setPerguntando(null); };
  const editando = rascunho?.id ? porId.get(rascunho.id) ?? null : null;
  const suja = !!rascunho && mudou(rascunho);
  useSaida(suja, () => setPerguntando('fechar'));
  function abrirEditor(id: string | null) {
    if (id) pedidos.gravar(id);
    setAberta(null);
    mudarRascunho({ id, campos: {} });
  }
  function salvar(mudancas: Partial<DadosItem>) {
    mudarRascunho(null);
    if (!editando) {
      criarItem(ref, mudancas as DadosItem);
      return avisar(`${titulo({ valores: mudancas.valores! })} incluído`);
    }
    editarItem(ref, editando, mudancas);
    const { pedida } = mudancas;
    if (pedida === undefined || situacao(editando).concluido || !situacao({ ...editando, pedida }).concluido) return;
    aoConcluirPedido(editando, pedida - editando.pedida);
  }
  function excluir() {
    const i = editando!;
    mudarRascunho(null);
    excluirItem(ref, i);
    avisar(`${titulo(i)} excluído`, i, { tipo: 'exclusao' });
  }

  // ---- Arquivar ----
  const sumindo = useFocoDeVolta(() => document.getElementById('titulo'));
  function arquivar(valor: boolean, botao: Element) {
    sumindo.current = botao;
    arquivarLista(lista, valor);
  }
  // Pode ser outra pessoa que arquivou, com o editor aberto aqui. Os toques em [−] e [+] ainda são gravados, por `usePedidos`.
  useLayoutEffect(() => {
    if (!arquivada || !guardado.current) return;
    const perdeu = mudou(guardado.current);
    mudarRascunho(null);
    if (perdeu) avisar('A lista foi arquivada. O que você preencheu no item não foi salvo.');
  }, [arquivada]);

  // As linhas guardam estas funções entre um desenho e outro: elas são sempre as mesmas e chamam as de agora.
  const agora = useRef<Acoes>(null!);
  useEffect(() => {
    agora.current = {
      baixarTudo: (i) => baixar(i.id, 'tudo'),
      abrirBaixa: (i) => { pedidos.gravar(i.id); setAberta({ qual: 'baixa', id: i.id }); },
      pedir: (i, passo) => pedidos.tocar(i.id, passo),
      restaurar(i) {
        parada.vaiAndar(i.id);
        desligar(i.id, i.ultimo.id);
        calar(i.id);
        foco.seguir(i.id);
        restaurar(ref, i);
      },
      abrirHistorico: (i) => { pedidos.gravar(i.id); setAberta({ qual: 'historico', id: i.id }); },
      editar: (i) => abrirEditor(i.id),
    };
  });
  const acoes = useMemo<Acoes>(() => ({
    baixarTudo: (i) => agora.current.baixarTudo(i), abrirBaixa: (i) => agora.current.abrirBaixa(i), pedir: (i, p) => agora.current.pedir(i, p),
    restaurar: (i) => agora.current.restaurar(i), abrirHistorico: (i) => agora.current.abrirHistorico(i), editar: (i) => agora.current.editar(i),
  }), []);

  const quem = (uid: string) => membros.get(uid) ?? DESCONHECIDA;
  const props = (i: Item): PropsLinha => ({
    item: i, ...textos.get(i.id)!, quem: quem(i.ultimo.uid), papel, comQuantidade: lista.temQuantidade, desligada: pedidas.has(i.id), acoes,
  });
  const desenhar = (g: GrupoDeItens, nivel: number) => {
    const itens = g.itens.length > 0 && <Bloco><ul>{g.itens.map((i) => <LinhaItem key={i.id} {...props(i)} parada={paradas.get(i.id)} item={paradas.has(i.id) ? i : pedidos.comAjuste(i)} />)}</ul></Bloco>;
    // Lista sem grupos: um só, sem título.
    if (lista.agrupamento.length === 0) return <div key={g.chave}>{itens}</div>;
    return (
      <Grupo key={g.chave} nome={g.titulo} total={g.total} nivel={nivel} abertoNoInicio={!fechado(g.chave)} aoMudar={(a) => lembrarGrupo(lista.id, g.chave, a)}>
        {g.grupos.map((sub) => desenhar(sub, nivel + 1))}
        {itens}
      </Grupo>
    );
  };

  const naFolha = aberta ? porId.get(aberta.id) ?? null : null;
  const naBaixa = aberta?.qual === 'baixa' && naFolha && !naFolha.excluidoEm && podeBaixar(papel) ? naFolha : null;
  const fechar = () => setAberta(null);
  // Sem isto, a folha voltaria sozinha quando a lista fosse desarquivada. O instante de espera é para o item que passa de
  // aberto a concluído: ele pode sumir por um desenho da tela, e a folha dele continua valendo.
  const semFolha = aberta?.qual === 'baixa' && !naBaixa;
  useEffect(() => {
    if (!semFolha) return;
    const marcado = setTimeout(() => setAberta(null), 500);
    return () => clearTimeout(marcado);
  }, [semFolha]);
  // Um toque abriu, trocou ou fechou uma folha: o segundo, de um toque duplo, cairia no que apareceu ali, como "Excluir item".
  const folha = rascunho ? `editor ${rascunho.id} ${perguntando}` : naBaixa ? 'baixa' : aberta?.qual === 'historico' ? 'historico' : '';
  useLayoutEffect(() => {
    // A folha também muda sem toque: pelo Esc, pelo Voltar do aparelho ou por outra pessoa. Aí não há segundo toque, e o de antes já não importa.
    if (!dedo.current || !tocando.current) return;
    tocando.current = false; // um toque, uma troca
    return ignorarSegundoToque(dedo.current);
  }, [folha]);
  const texto = recadoDaBusca({ ...dados, abertos, concluidos }, conectado, edita);
  // Só com todos os itens da tela já datados pelo servidor: antes disso, a data da lista pode ser a de uma conclusão anterior.
  const concluiu = texto === CONCLUIDA && concluidos.every(concluidoPeloServidor) ? lista.concluidaEm?.toDate() : undefined;
  const hoje = useHoje();
  const faltas = porQueFaltam(dados, lista);
  const negada = dados.situacao === 'negada';
  const sumiu = rascunho?.id && !editando;
  return (
    <div ref={raiz} className={estilos.tela} onFocus={foco.aoFocar} onPointerDownCapture={parada.aoEncostar} onKeyDownCapture={() => { tocando.current = false; }}
      onClickCapture={(e) => {
        dedo.current = pontoDe(e);
        tocando.current = true;
        setTimeout(() => { tocando.current = false; }); // o React já terá desenhado a resposta
        parada.aoTocar(e);
      }}>
      <Topo titulo={lista.nome}>
        {edita && !negada && <button type="button" aria-label="Novo item" onClick={() => abrirEditor(null)}><Icone nome="mais" /></button>}
      </Topo>
      {arquivada && (
        <Bloco className={simples.pilha}>
          <p role="status">Lista arquivada: só para leitura.</p>
          {podeArquivar(lista, eu) && <Botao onClick={(e) => { segurarToque(e); arquivar(false, e.currentTarget); }}>Desarquivar</Botao>}
        </Bloco>
      )}
      {(texto || faltas.length > 0) && (
        <Bloco className={simples.pilha}>
          <p role="status">{texto}</p>
          {concluiu && <p className={simples.apoio}>Lista concluída {mostrarQuando(concluiu, hoje)}.</p>}
          {faltas.map((f) => <p key={f} className={simples.apoio}>{f}</p>)}
        </Bloco>
      )}
      {!negada && !dados.esperandoNomes && (
        <>
          {abertos.length > 0 && grupos.map((g) => desenhar(g, 1))}
          <Concluidos itens={concluidos} haMais={parada.haMais} buscarMais={dados.buscarMais} linhaDe={props} />
          {edita && (
            <Excluidos itens={excluidos.filter((i) => !paradas.has(i.id))} aberto={verExcluidos} situacao={dados.situacaoExcluidos} conectado={conectado} nome={titulo} quem={quem} aoAbrir={setVerExcluidos}
              aoRecuperar={(i) => {
                parada.vaiAndar(i.id);
                calar(i.id);
                foco.seguir(i.id);
                recuperarItem(ref, i);
              }} aoVerHistorico={acoes.abrirHistorico} />
          )}
        </>
      )}
      <AcoesDaLista lista={lista} eu={eu} aoArquivar={(botao) => arquivar(true, botao)} />
      <BotaoAvisos lista={lista} eu={eu} />

      <Folha aberta={!!naBaixa} titulo={naBaixa ? `Baixa de ${titulo(naBaixa)}` : ''} aoFechar={fechar}>
        {naBaixa && (
          <FolhaBaixa item={pedidos.comAjuste(naBaixa)} aoEditar={edita ? () => abrirEditor(naBaixa.id) : undefined}
            aoConfirmar={(milesimos) => { fechar(); baixar(naBaixa.id, milesimos); }} />
        )}
      </Folha>
      <Folha aberta={aberta?.qual === 'historico'} titulo={naFolha ? `Histórico de ${titulo(naFolha)}` : 'Histórico'} aoFechar={fechar}>
        {aberta?.qual === 'historico' && (
          <FolhaHistorico key={aberta.id} refLista={base} itemId={aberta.id} item={naFolha} papel={papel} eu={eu.uid} nomes={nomes} quem={quem}
            aoDesfazer={(i, h) => { calar(i.id); desfazerBaixa(ref, i, h); }} />
        )}
      </Folha>
      <Folha aberta={!!rascunho} segura={suja} aoFechar={() => (suja ? setPerguntando('fechar') : mudarRascunho(null))}
        titulo={perguntando ? 'Descartar o que você mudou?' : rascunho?.id ? 'Editar item' : 'Novo item'}>
        {perguntando ? (
          <div className={simples.semBorda}>
            <p>{PERDE}</p>
            <Botao ref={focar} onClick={() => setPerguntando(null)}>Continuar editando</Botao>
            <Botao principal onClick={perguntando === 'excluir' ? excluir : () => mudarRascunho(null)}>{perguntando === 'excluir' ? 'Descartar e excluir' : 'Descartar'}</Botao>
          </div>
        ) : sumiu ? <p role="status">{dados.situacao === 'carregando' ? 'Carregando o item…' : 'Este item não está mais na lista. Outra pessoa pode ter excluído.'}</p>
        : rascunho && (
          <EditorItem item={editando} rascunho={rascunho} nomes={nomes} membros={[...membros.values()]} semAcesso={dados.semAcesso} faltando={dados.faltando}
            aoMudar={mudarRascunho} aoSalvar={salvar} aoExcluir={() => (suja ? setPerguntando('excluir') : excluir())} />
        )}
      </Folha>
      <Aviso texto={passou ? null : recado?.texto ?? null} vez={recado?.vez} acao={{ rotulo: recado?.volta && !arquivada ? 'Desfazer' : 'Fechar', aoTocar: desfazer }} />
    </div>
  );
}

/** A tela de uma lista. */
export function TelaLista({ id, atual }: { id: string; atual: EmpresaAtual }) {
  const { lista, jaViu } = useLista(id);
  // Fica aqui, e não no Conteudo, para não se perder se a busca falhar: a lista sai da tela até o servidor responder.
  const guardado = useRef<RascunhoItem | null>(null);
  if (!lista) {
    return (
      <EsperarLista id={id} jaViu={jaViu} texto={PERDE} porSalvar={() => !!guardado.current && mudou(guardado.current)} aoDescartar={() => { guardado.current = null; }} />
    );
  }
  return <Conteudo lista={lista} atual={atual} guardado={guardado} />;
}
