import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type RefObject } from 'react';
import type { EmpresaAtual } from '../../dados/empresa';
import { gruposFechados, lembrarGrupo } from '../../dados/grupos';
import {
  baixarTudo, criarItem, darBaixa, desfazerBaixa, editarItem, excluirItem, recuperarItem, restaurar, somarPedido, type Baixa, type Ref,
} from '../../dados/itens';
import { useItens, type Itens } from '../../dados/useItens';
import { agrupar, type Grupo as GrupoDeItens } from '../../dominio/agrupamento';
import { ativos, referenciaSuspensa, textoSemAcesso } from '../../dominio/estrutura';
import { situacao, tituloItem } from '../../dominio/item';
import { papelNaLista } from '../../dominio/permissao';
import { mostrarQuantidade } from '../../dominio/quantidade';
import type { Item, Lista } from '../../dominio/tipos';
import { Aviso } from '../../ui/Aviso';
import { Bloco } from '../../ui/Bloco';
import { Botao } from '../../ui/Botao';
import { Elo } from '../../ui/Elo';
import { Folha } from '../../ui/Folha';
import { Icone } from '../../ui/Icone';
import linhas from '../../ui/Linhas.module.css';
import { Topo } from '../../ui/Topo';
import { useConectado } from '../../ui/useConectado';
import { useSaida } from '../../ui/useSaida';
import simples from '../inicio/Inicio.module.css';
import { Concluidos } from './Concluidos';
import { EditorItem, mudou, type DadosItem, type RascunhoItem } from './EditorItem';
import { Excluidos } from './Excluidos';
import { FolhaBaixa } from './FolhaBaixa';
import { FolhaHistorico } from './FolhaHistorico';
import { Grupo } from './Grupo';
import { LinhaItem, podeEditar, type Acoes, type PropsLinha } from './LinhaItem';
import estilos from './Lista.module.css';
import { EsperarLista, useLista } from './SemLista';
import { detalhes, SEM_PESSOA, type Nomes } from './textos';
import { useFocoNaLista } from './useFocoNaLista';
import { usePedidos } from './usePedidos';

const PERDE = 'O que você preencheu no item será perdido.';
/** Quando um item sai do lugar, outro sobe para debaixo do dedo: por este tempo, a tela ignora outro toque no mesmo ponto. */
const TRAVA = 500;
/** Até quantos pixels ainda é o mesmo ponto: meia linha (62 px). Mais que isso pegaria o toque de propósito na linha vizinha. */
const PERTO = 31;
interface Ponto { x: number; y: number }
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
  return abertos.length === 0 ? 'Tudo concluído.' : null;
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

function Conteudo({ lista, atual, guardado }: { lista: Lista; atual: EmpresaAtual; guardado: RefObject<RascunhoItem | null> }) {
  const { eu, membros } = atual;
  // Sem papel, a lista está saindo da tela: até lá, só leitura.
  const papel = papelNaLista(lista, eu) ?? 'leitor';
  const edita = podeEditar(papel);
  const conectado = useConectado();
  const [verExcluidos, setVerExcluidos] = useState(false);
  const base: Ref = { empresaId: atual.empresa.id, listaId: lista.id };
  const dados = useItens(base, { verExcluidos: verExcluidos && edita });
  const { abertos, concluidos, excluidos, refs, listasRef } = dados;

  const nomes = useMemo<Nomes>(
    () => ({ lista, pessoas: new Map([...membros].map(([uid, m]) => [uid, m.nome])), refs, listasRef }), [lista, membros, refs, listasRef],
  );
  const titulo = (i: Pick<Item, 'valores'>) => tituloItem(i, lista, refs, listasRef);
  const ref: Ref = { ...base, titulo };
  const porId = useMemo(() => new Map([...excluidos, ...concluidos, ...abertos].map((i) => [i.id, i])), [excluidos, concluidos, abertos]);
  const textos = useMemo(
    () => new Map([...abertos, ...concluidos].map((i) => [i.id, { nome: tituloItem(i, lista, refs, listasRef), detalhes: detalhes(i, nomes) }])),
    [abertos, concluidos, lista, refs, listasRef, nomes],
  );
  const grupos = useMemo(() => {
    const emOrdem = [...abertos].sort((a, b) => ordem.compare(textos.get(a.id)!.nome, textos.get(b.id)!.nome) || (a.id < b.id ? -1 : 1));
    return agrupar(emOrdem, lista, refs, listasRef, nomes.pessoas);
  }, [abertos, textos, lista, refs, listasRef, nomes]);
  const fechado = gruposFechados(lista.id); // lido de novo a cada desenho: um grupo pode sair da tela e voltar

  const raiz = useRef<HTMLDivElement>(null);
  const foco = useFocoNaLista(raiz);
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
  /** Em que parte da tela o item está. */
  const lugar = (id: string) => { const i = porId.get(id); return !i || i.excluidoEm ? 'fora' : situacao(i).concluido ? 'concluído' : 'aberto'; };
  const dedo = useRef<Ponto | null>(null); // o último toque na tela; nulo se foi pelo teclado
  const toques = useRef(new Map<string, Ponto | null>()); // o último em cada item: [−] só grava 800 ms depois
  /** Pontos da tela em que o que estava debaixo do dedo sai, por item. `ate` 0: ainda não saiu. */
  const travas = useRef(new Map<string, { ponto: Ponto; lugar: string; saiu: boolean; ate: number }>());
  /** O item vai sair de onde foi tocado. `ja`: outra coisa, como uma folha, sai agora. */
  function travar(id: string, ponto = dedo.current, ja = false) {
    if (ponto) travas.current.set(id, { ponto, lugar: lugar(id), saiu: false, ate: ja ? Date.now() + TRAVA : 0 });
  }
  useLayoutEffect(() => {
    travas.current.forEach((t, id) => {
      const fora = lugar(id) !== t.lugar;
      if (fora && !t.saiu) travas.current.set(id, { ...t, saiu: true, ate: Date.now() + TRAVA });
      if (!fora && t.saiu) travas.current.delete(id); // voltou, como em "Desfazer": o que está debaixo do dedo é ele de novo
    });
  }, [porId]);
  /** Segura o segundo toque do dedo no mesmo ponto, quando o que estava ali já é outra coisa. Pelo teclado (`detail` 0) vale sempre. */
  function segurarEngano(e: MouseEvent) {
    const alvo = e.target as Element;
    if (!raiz.current!.contains(alvo)) return; // avisos ficam fora da raiz
    const ponto = e.detail === 0 ? null : { x: e.clientX, y: e.clientY };
    if (ponto && !alvo.closest('dialog')) {
      travas.current.forEach((t, id) => { if (t.ate && Date.now() >= t.ate) travas.current.delete(id); });
      if ([...travas.current.values()].some((t) => t.ate && Math.hypot(ponto.x - t.ponto.x, ponto.y - t.ponto.y) <= PERTO)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
    }
    dedo.current = ponto;
    const id = alvo.closest<HTMLElement>('[data-item]')?.dataset.item;
    if (id) toques.current.set(id, ponto);
  }

  // ---- Mudanças ----
  function aoConcluirPedido(antes: Item, soma: number) {
    avisar(`${titulo(antes)} concluído`, antes, { tipo: 'pedido', soma: -soma });
  }
  const pedidos = usePedidos(ref, (id) => porId.get(id), (antes, soma) => {
    travar(antes.id, toques.current.get(antes.id));
    aoConcluirPedido(antes, soma);
  });

  function baixar(id: string, milesimos: number | 'tudo') {
    const naTela = porId.get(id);
    const i = pedidos.gravar(id); // o que ele tocou em [−] e [+] vale antes da baixa
    if (!i || !naTela || (milesimos === 'tudo' && situacao(i).concluido)) return;
    const baixa = milesimos === 'tudo' ? baixarTudo(ref, i) : darBaixa(ref, i, milesimos);
    if (!baixa) return;
    const concluiu = situacao({ ...i, baixada: i.baixada + baixa.quantidade }).concluido;
    const daFolha = milesimos !== 'tudo'; // a folha fecha, e a lista aparece debaixo do dedo
    if (concluiu || daFolha) travar(id, dedo.current, daFolha);
    desligar(id, naTela.ultimo.id, i.ultimo.id);
    avisar(concluiu ? `${titulo(i)} concluído` : `Baixa de ${mostrarQuantidade(baixa.quantidade)} em ${titulo(i)}`, naTela, { tipo: 'baixa', baixa });
  }

  function desfazer() {
    const { item, volta } = recado!;
    setRecado(null);
    if (!item || !volta) return document.getElementById('titulo')?.focus();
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
    travar(editando.id, dedo.current, true);
    aoConcluirPedido(editando, pedida - editando.pedida);
  }
  function excluir() {
    const i = editando!;
    mudarRascunho(null);
    excluirItem(ref, i);
    avisar(`${titulo(i)} excluído`, i, { tipo: 'exclusao' });
  }

  // As linhas guardam estas funções entre um desenho e outro: elas são sempre as mesmas e chamam as de agora.
  const agora = useRef<Acoes>(null!);
  useEffect(() => {
    agora.current = {
      baixarTudo: (i) => baixar(i.id, 'tudo'),
      abrirBaixa: (i) => { pedidos.gravar(i.id); setAberta({ qual: 'baixa', id: i.id }); },
      pedir: (i, passo) => pedidos.tocar(i.id, passo),
      restaurar(i) {
        travar(i.id);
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
    const itens = g.itens.length > 0 && <Bloco><ul>{g.itens.map((i) => <LinhaItem key={i.id} {...props(i)} item={pedidos.comAjuste(i)} />)}</ul></Bloco>;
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
  const naBaixa = aberta?.qual === 'baixa' && naFolha && !naFolha.excluidoEm ? naFolha : null;
  const fechar = () => setAberta(null);
  const texto = recadoDaBusca(dados, conectado, edita);
  const faltas = porQueFaltam(dados, lista);
  const negada = dados.situacao === 'negada';
  const sumiu = rascunho?.id && !editando;
  return (
    <div ref={raiz} className={estilos.tela} onFocus={foco.aoFocar} onClickCapture={segurarEngano}>
      <Topo titulo={lista.nome}>
        {edita && !negada && <button type="button" aria-label="Novo item" onClick={() => abrirEditor(null)}><Icone nome="mais" /></button>}
      </Topo>
      {(texto || faltas.length > 0) && (
        <Bloco className={simples.pilha}>
          <p role="status">{texto}</p>
          {faltas.map((f) => <p key={f} className={simples.apoio}>{f}</p>)}
        </Bloco>
      )}
      {!negada && !dados.esperandoNomes && (
        <>
          {abertos.length > 0 && grupos.map((g) => desenhar(g, 1))}
          <Concluidos itens={concluidos} haMais={dados.haMais} buscarMais={dados.buscarMais} linhaDe={props} />
          {edita && (
            <Excluidos itens={excluidos} aberto={verExcluidos} situacao={dados.situacaoExcluidos} conectado={conectado} nome={titulo} quem={quem} aoAbrir={setVerExcluidos}
              aoRecuperar={(i) => {
                travar(i.id);
                calar(i.id);
                foco.seguir(i.id);
                recuperarItem(ref, i);
              }} aoVerHistorico={acoes.abrirHistorico} />
          )}
        </>
      )}
      {eu.organizador && (
        <Bloco className={simples.criarEspaco}><Elo para={`/lista/${lista.id}/campos`} className={`${linhas.linha} ${linhas.acao}`}><span>Editar campos</span></Elo></Bloco>
      )}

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
      <Aviso texto={passou ? null : recado?.texto ?? null} vez={recado?.vez} acao={{ rotulo: recado?.volta ? 'Desfazer' : 'Fechar', aoTocar: desfazer }} />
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
