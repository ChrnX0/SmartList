import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { EmpresaAtual } from '../../dados/empresa';
import { gruposFechados, lembrarGrupo } from '../../dados/grupos';
import {
  baixarTudo, criarItem, darBaixa, desfazerBaixa, editarItem, excluirItem, recuperarItem, restaurar, somarPedido, type Baixa, type Ref,
} from '../../dados/itens';
import { arquivarLista, salvarEstrutura, useEspacos } from '../../dados/listas';
import { apagarVisao, criarVisao, mudarVisao, useVisoes } from '../../dados/visoes';
import { useItens, type Itens } from '../../dados/useItens';
import { agrupar, type Grupo as GrupoDeItens } from '../../dominio/agrupamento';
import { corDaOpcao } from '../../dominio/opcoes';
import { ativos, mudarCampos, nomeDoNivel, referenciaSuspensa, textoSemAcesso } from '../../dominio/estrutura';
import { concluidoPeloServidor, situacao, tituloItem } from '../../dominio/item';
import { papelNaLista, podeArquivar, podeMudarVisao, podeApagarVisao } from '../../dominio/permissao';
import { lerQuantidade, mostrarQuantidade } from '../../dominio/quantidade';
import type { Campo, Item, Lista, NivelGrupo, Valor, Visao } from '../../dominio/tipos';
import { comparador, mudado, niveisDe, passa, resumo } from '../../dominio/ver';
import { Aviso } from '../../ui/Aviso';
import { Bloco } from '../../ui/Bloco';
import { Botao } from '../../ui/Botao';
import { Folha } from '../../ui/Folha';
import { Icone } from '../../ui/Icone';
import { ignorarSegundoToque, pontoDe, segurarToque, type Ponto } from '../../ui/toqueDuplo';
import { Topo } from '../../ui/Topo';
import { useConectado } from '../../ui/useConectado';
import { useFocoDeVolta } from '../../ui/useFocoDeVolta';
import { useHoje } from '../../ui/useHoje';
import { useSaida } from '../../ui/useSaida';
import linhas from '../../ui/Linhas.module.css';
import opcoes from '../../ui/Opcoes.module.css';
import simples from '../inicio/Inicio.module.css';
import { AcoesDaLista, temAcoes } from './AcoesDaLista';
import { BotaoAvisos, useTemAvisos } from './BotaoAvisos';
import { Concluidos } from './Concluidos';
import { comecarCom, DATA, EditorItem, lerCampos, lerValor, mudou, PEDIDA, proximo, semVazios, UNIDADE, type DadosItem, type RascunhoItem } from './EditorItem';
import { Excluidos } from './Excluidos';
import { FolhaBaixa } from './FolhaBaixa';
import { FolhaHistorico } from './FolhaHistorico';
import { FaixaVer, filtraveis, FolhaVer, nomeSugerido } from './FolhaVer';
import { Grupo } from './Grupo';
import { LinhaNova, novaCom, novaMexida, textoDaNova, type Nova } from './LinhaNova';
import { LinhaItem, podeBaixar, podeEditar, type Acoes, type EmColunas, type PropsLinha } from './LinhaItem';
import estilos from './Lista.module.css';
import { EsperarLista, useLista } from './SemLista';
import { Cabecalho, colunasDe, MudarCelula, useQuantasCabem } from './Tabela';
import { detalhes, emPalavras, mostrarQuando, NUMERO_INVALIDO, SEM_PESSOA, type Nomes } from './textos';
import { useFocoNaLista } from './useFocoNaLista';
import { useListaParada } from './useListaParada';
import { usePedidos } from './usePedidos';
import { useVer } from './useVer';
import { FaixaVisoes, FolhaVisao } from './Visoes';

const PERDE = 'O que você preencheu no item será perdido.';
const CONCLUIDA = 'Tudo concluído.';
const focar = (b: HTMLElement | null) => b?.focus();
const DESCONHECIDA = { nome: SEM_PESSOA, fotoUrl: '' };
const ordem = new Intl.Collator('pt-BR', { numeric: true });

/** O que o "Desfazer" do aviso faz. Sempre o contrário do que foi feito, nunca a volta do item inteiro. */
type Volta = { tipo: 'baixa'; baixa: Baixa } | { tipo: 'pedido'; soma: number } | { tipo: 'exclusao' };
interface Recado { texto: string; vez: number; volta?: Volta; item?: Item }
type Aberta = { qual: 'baixa' | 'historico'; id: string } | null;

/** Para a lista vazia: o primeiro passo, e que as opções não precisam ser criadas antes. */
function comoComecar(lista: Lista): string {
  const criaNaHora = ativos(lista.campos).filter((c) => c.tipo === 'escolha' && lista.agrupamento.some((n) => n.campoId === c.id)).map((c) => c.nome);
  return ` Toque em Novo item para incluir o primeiro.${criaNaHora.length > 0 ? ` ${emPalavras(criaNaHora)} você cria ali mesmo, escrevendo.` : ''}`;
}

/** Os grupos em que um item está, para incluir outro igual. Nulo se algum não dá para preencher daqui, como o Tipo que vem de outra lista. */
function valoresDoGrupo(chave: string, lista: Lista): Record<string, string> | null {
  const valores: Record<string, string> = {};
  for (const [campoId, campoRefId, valor] of JSON.parse(chave) as [string, string, string | null][]) {
    const tipo = lista.campos.find((c) => c.id === campoId)?.tipo;
    if (valor === null) continue; // "Sem Subtipo": o de cima ainda ajuda
    if (campoRefId || (tipo !== 'escolha' && tipo !== 'texto')) return null;
    valores[campoId] = valor;
  }
  return Object.keys(valores).length > 0 ? valores : null;
}

/** A cor do título de um grupo, se ele é uma opção de um campo de escolha: a mesma da opção no formulário. */
function corDoGrupo(titulo: string, nivel: NivelGrupo, semValor: boolean, lista: Lista, listasRef: Itens['listasRef']): number | undefined {
  const daqui = lista.campos.find((c) => c.id === nivel.campoId);
  const campo = nivel.campoRefId ? listasRef.get(daqui?.listaRef ?? '')?.campos.find((c) => c.id === nivel.campoRefId) : daqui;
  return campo?.tipo === 'escolha' && !semValor ? corDaOpcao(campo, titulo) : undefined;
}

/** O que dizer no lugar dos itens, ou acima deles. Nulo: nada a dizer. */
function recadoDaBusca(lista: Lista, { abertos, concluidos, situacao: s, esperandoNomes }: Itens, conectado: boolean, edita: boolean): string | null {
  const vazia = abertos.length + concluidos.length === 0;
  if (s === 'negada') return 'Você não tem acesso aos itens desta lista.';
  if (s === 'falhou') return `Não foi possível ${vazia ? 'carregar' : 'atualizar'} os itens. O app continua tentando.`;
  if (esperandoNomes) return 'Carregando os itens…';
  if (s === 'carregando' || (s === 'copia' && abertos.length === 0)) {
    if (conectado) return abertos.length === 0 ? 'Carregando os itens…' : null;
    if (vazia) return 'Os itens desta lista ainda não estão neste aparelho. Eles aparecem quando a internet voltar.';
    if (s === 'carregando') return null;
  }
  if (vazia) return `Esta lista ainda não tem itens.${edita ? comoComecar(lista) : ''}`;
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
  // ---- O jeito de ver, de cada pessoa ----
  const visoes = useVisoes(base);
  const { ver, visao, mexida, solto, mudar: mudarVer, abrir: abrirVisao, guardada } = useVer(lista, visoes);
  const [organizando, setOrganizando] = useState(false);
  const [naVisao, setNaVisao] = useState<'nova' | 'opcoes' | null>(null);
  /** A lista com os grupos que esta pessoa escolheu. Só para mostrar: o que se grava é sempre a `lista`. */
  const vista = useMemo(() => ({ ...lista, agrupamento: niveisDe(ver, lista) }), [lista, ver]);
  const vistos = useMemo(() => abertos.filter((i) => passa(ver, i)), [abertos, ver]);
  const feitos = useMemo(() => concluidos.filter((i) => passa(ver, i)), [concluidos, ver]);
  const cabem = useQuantasCabem();
  const tabela = useMemo<EmColunas | undefined>(() => { const colunas = colunasDe(lista, ver, cabem); return colunas.length > 0 ? { colunas, nomes } : undefined; }, [lista, ver, cabem, nomes]);
  const textos = useMemo(
    () => {
      const emColuna = [...ver.esconde, ...(tabela?.colunas.map((c) => c.id) ?? [])];
      const texto = (i: Item, esconde: string[]) => [i.id, { nome: tituloItem(i, lista, refs, listasRef), detalhes: detalhes(i, { ...nomes, lista: vista }, esconde) }] as const;
      return new Map([...abertos.map((i) => texto(i, emColuna)), ...concluidos.map((i) => texto(i, ver.esconde))]);
    }, [abertos, concluidos, lista, refs, listasRef, nomes, vista, ver, tabela],
  );
  const grupos = useMemo(() => {
    const pelaOrdem = comparador(ver, lista);
    const emOrdem = [...vistos].sort((a, b) => pelaOrdem(a, b) || ordem.compare(textos.get(a.id)!.nome, textos.get(b.id)!.nome) || (a.id < b.id ? -1 : 1));
    return agrupar(emOrdem, vista, refs, listasRef, nomes.pessoas);
  }, [vistos, textos, lista, vista, ver, refs, listasRef, nomes]);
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

  // ---- Visões guardadas ----
  const mudaVisao = !!visao && !arquivada && podeMudarVisao(visao, eu, edita);
  function guardarVisao({ nome, equipe }: Pick<Visao, 'nome' | 'equipe'>) {
    if (naVisao === 'nova') {
      guardada(criarVisao(base, { nome, equipe, ver }), true);
      avisar(`Visão ${nome.trim()} guardada${equipe ? ' para todos que veem a lista' : ''}.`);
    } else if (visao) {
      const mudou = { ...(nome.trim() !== visao.nome && { nome }), ...(equipe !== visao.equipe && { equipe }) };
      if (Object.keys(mudou).length > 0) mudarVisao(base, visao, mudou);
    }
    setNaVisao(null);
  }

  // ---- Editor ----
  const [rascunho, setRascunho] = useState<RascunhoItem | null>(guardado.current);
  const [perguntando, setPerguntando] = useState<'fechar' | 'excluir' | null>(null);
  const mudarRascunho = (r: RascunhoItem | null) => { guardado.current = r; setRascunho(r); setPerguntando(null); };
  const editando = rascunho?.id ? porId.get(rascunho.id) ?? null : null;
  const suja = !!rascunho && mudou(rascunho);
  /** O que está sendo escrito nas linhas de incluir da tabela, pela chave do grupo. */
  const [novas, setNovas] = useState<Record<string, Nova>>({});
  const porSalvar = Object.keys(novas).find((k) => novaMexida(novas[k]));
  /** O que se escreveu na linha passa para a folha, inteiro. */
  function levarParaFolha(chave: string, erros?: Record<string, string>) {
    const { rascunho: r } = novas[chave]!;
    setNovas(({ [chave]: _, ...resto }) => resto);
    mudarRascunho({ ...r, erros });
  }
  useSaida(suja || !!porSalvar, () => { if (!rascunho && porSalvar) levarParaFolha(porSalvar); setPerguntando('fechar'); });
  /** Mostrando só Picolé, o item novo já é um: se não fosse, seria incluído e não apareceria. */
  const doFiltro = () => Object.fromEntries(filtraveis(lista, [...porId.values()]).flatMap(({ campo, opcoes }) => {
    const so = ver.so[campo.id];
    return so?.length === 1 ? opcoes.filter((o) => resumo(o) === so[0]).map((o) => [campo.id, o]) : [];
  }));
  const avisarSeSumiu = (valores: Item['valores']) => { if (!passa(ver, { valores })) avisar(`${titulo({ valores })} foi salvo, mas o filtro não deixa aparecer.`); };
  function abrirEditor(id: string | null, comeca: Record<string, string> = {}) {
    if (id) pedidos.gravar(id);
    setAberta(null);
    mudarRascunho({ ...comecarCom(id ? {} : { ...doFiltro(), ...comeca }), id });
  }
  /**
   * A opção criada no item entra também no campo, para aparecer em "Editar campos" e continuar aqui quando nenhum item a
   * usar mais. As regras só deixam quem organiza mudar os campos; para os outros, vale o que está nos itens.
   */
  function guardarOpcoes(valores: Record<string, Valor>) {
    if (!eu.organizador) return;
    const falta = (id: string, opcoes: string[] = []) => typeof valores[id] === 'string' && !opcoes.includes(valores[id]);
    if (!lista.campos.some((c) => c.tipo === 'escolha' && falta(c.id, c.opcoes))) return;
    try {
      salvarEstrutura(lista, mudarCampos(lista, (c) => (c.tipo === 'escolha' && falta(c.id, c.opcoes) ? { ...c, opcoes: [...(c.opcoes ?? []), valores[c.id] as string] } : c)));
    } catch (erro) { console.error(erro); } // o item vale do mesmo jeito
  }
  function salvar(mudancas: Partial<DadosItem>) {
    if (mudancas.valores) guardarOpcoes(mudancas.valores);
    if (!editando) {
      criarItem(ref, mudancas as DadosItem);
      avisarSeSumiu(mudancas.valores!);
      return mudarRascunho(proximo(rascunho!, lista, titulo({ valores: mudancas.valores! })));
    }
    mudarRascunho(null);
    editarItem(ref, editando, mudancas);
    if (mudancas.valores) avisarSeSumiu({ ...editando.valores, ...mudancas.valores });
    const { pedida } = mudancas;
    if (pedida === undefined || situacao(editando).concluido || !situacao({ ...editando, pedida }).concluido) return;
    aoConcluirPedido(editando, pedida - editando.pedida);
  }
  // ---- Incluir na própria tabela ----
  function escreverNova(chave: string, inicio: Record<string, string>, id: string, texto: string) {
    setNovas((todas) => {
      const n = todas[chave] ?? novaCom(inicio);
      const { [id]: _, ...erros } = n.erros;
      return { ...todas, [chave]: { ...n, erros, rascunho: { ...n.rascunho, campos: { ...n.rascunho.campos, [id]: { visto: n.rascunho.campos[id]?.visto ?? textoDaNova(lista, n.rascunho)(id), texto } } } } };
    });
  }
  function incluirNova(chave: string, inicio: Record<string, string>) {
    const n = novas[chave];
    if (!n) return;
    const texto = textoDaNova(lista, n.rascunho);
    const { valores: lidos, erros } = lerCampos(lista, texto);
    const pedida = lista.temQuantidade ? lerQuantidade(texto(PEDIDA)) : 1000;
    if (pedida === null) erros[PEDIDA] = NUMERO_INVALIDO;
    // Falta um campo que não tem coluna nesta tela: a folha tem todos.
    const naLinha = [PEDIDA, ativos(lista.campos).find((c) => c.tipo === 'texto')?.id, ...tabela!.colunas.filter((c) => c.tipo !== 'referencia').map((c) => c.id)];
    if (Object.keys(erros).some((id) => !naLinha.includes(id))) return levarParaFolha(chave, erros);
    if (Object.keys(erros).length > 0) return setNovas({ ...novas, [chave]: { ...n, erros } });
    const valores = semVazios(lidos);
    guardarOpcoes(valores);
    criarItem(ref, { valores, pedida: pedida!, unidade: lista.temQuantidade ? texto(UNIDADE) : '', dataPedido: texto(DATA) });
    avisarSeSumiu(valores);
    setNovas({ ...novas, [chave]: { ...novaCom({ ...inicio, [UNIDADE]: texto(UNIDADE) }), incluidos: [titulo({ valores }), ...n.incluidos] } });
  }
  // A janela diminuiu e a tabela saiu da tela: o que estava escrito continua na folha.
  const semLinha = !tabela && !rascunho && !!porSalvar;
  useEffect(() => { if (semLinha) levarParaFolha(porSalvar!); }, [semLinha]);

  // ---- Mudar um valor na própria linha ----
  const [celula, setCelula] = useState<{ item: Item; campo: Campo; ancora: HTMLElement; nova?: (texto: string) => void } | null>(null);
  /** Só o valor deste campo é gravado: o que outra pessoa mudar no item enquanto isso continua valendo. */
  function salvarCelula(texto: string): string | null {
    const { item, campo, nova } = celula!;
    if (nova) {
      try { lerValor(campo, texto); } catch (erro) { return (erro as Error).message; }
      nova(texto.trim());
      return null;
    }
    const i = porId.get(item.id);
    if (!i || i.excluidoEm) return 'Este item não está mais na lista.';
    let valor: Valor;
    try { valor = lerValor(campo, texto); } catch (erro) { return (erro as Error).message; }
    if (campo.obrigatorio && valor === null) return `${campo.nome} é obrigatório.`;
    const valores = { [campo.id]: valor };
    guardarOpcoes(valores);
    editarItem(ref, i, { valores });
    avisarSeSumiu({ ...i.valores, ...valores });
    return null;
  }
  // Perdeu a permissão, a lista foi arquivada ou a janela diminuiu com a caixa aberta.
  const semCelula = !!celula && (!edita || !tabela?.colunas.some((c) => c.id === celula.campo.id));
  useEffect(() => { if (semCelula) setCelula(null); }, [semCelula]);

  function excluir() {
    const i = editando!;
    mudarRascunho(null);
    excluirItem(ref, i);
    avisar(`${titulo(i)} excluído`, i, { tipo: 'exclusao' });
  }

  // ---- Opções da lista ----
  const [menu, setMenu] = useState(false);
  const pontos = useRef<HTMLButtonElement>(null);
  const temMenu = [temAcoes(lista, atual, useEspacos()), useTemAvisos(lista)].some(Boolean);
  useEffect(() => { if (!temMenu) setMenu(false); }, [temMenu]);

  // ---- Arquivar ----
  const sumindo = useFocoDeVolta(() => document.getElementById('titulo'));
  // Outra pessoa arquivou: o que estava aberto no menu já não vale, e o próprio ⋯ pode sair com o foco.
  useEffect(() => { if (menu) { sumindo.current ??= pontos.current; setMenu(false); } }, [lista.arquivada]);
  function arquivar(valor: boolean, botao: Element) {
    sumindo.current = botao;
    arquivarLista(lista, valor);
  }
  // Pode ser outra pessoa que arquivou, com o editor aberto aqui. Os toques em [−] e [+] ainda são gravados, por `usePedidos`.
  useLayoutEffect(() => {
    if (!arquivada || (!guardado.current && !porSalvar)) return;
    const perdeu = !!porSalvar || mudou(guardado.current!);
    mudarRascunho(null);
    setNovas({});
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
      mudarCelula(i, campo, ancora) {
        if (campo.tipo === 'referencia') return abrirEditor(i.id); // a lista de produtos é comprida: tem lugar próprio na folha
        pedidos.gravar(i.id);
        setCelula({ item: i, campo, ancora });
      },
    };
  });
  const acoes = useMemo<Acoes>(() => ({
    baixarTudo: (i) => agora.current.baixarTudo(i), abrirBaixa: (i) => agora.current.abrirBaixa(i), pedir: (i, p) => agora.current.pedir(i, p),
    restaurar: (i) => agora.current.restaurar(i), abrirHistorico: (i) => agora.current.abrirHistorico(i), editar: (i) => agora.current.editar(i),
    mudarCelula: (i, c, onde) => agora.current.mudarCelula(i, c, onde),
  }), []);

  const quem = (uid: string) => membros.get(uid) ?? DESCONHECIDA;
  const props = (i: Item): PropsLinha => ({
    item: i, ...textos.get(i.id)!, quem: quem(i.ultimo.uid), papel, comQuantidade: lista.temQuantidade, desligada: pedidas.has(i.id), acoes,
  });
  const campoNome = ativos(lista.campos).find((c) => c.tipo === 'texto' || c.tipo === 'referencia');
  /** O fim de cada grupo. Na tabela, uma linha para escrever ali mesmo; nas outras telas, ou se o nome vem de outra lista, o botão que abre a folha. */
  const incluirNo = (chave: string, doGrupo: Record<string, string> | null) => {
    const semGrupo = vista.agrupamento.length === 0;
    if (!edita || (!doGrupo && !semGrupo)) return null;
    const rotulo = doGrupo ? `Incluir em ${Object.values(doGrupo).reverse().join(', de ')}` : 'Incluir item';
    const convite = doGrupo ? `Incluir em ${Object.values(doGrupo).at(-1)}` : 'Incluir item';
    if (tabela && campoNome?.tipo === 'texto') {
      const inicio = { ...doFiltro(), ...doGrupo };
      const escrever = (id: string, texto: string) => escreverNova(chave, inicio, id, texto);
      return (
        <LinhaNova chave={chave} nova={novas[chave] ?? novaCom(inicio)} convite={convite} rotulo={rotulo} campoNome={campoNome} colunas={tabela.colunas} nomes={nomes} aoEscrever={escrever} aoIncluir={() => incluirNova(chave, inicio)}
          aoDesistir={() => setNovas(({ [chave]: _, ...resto }) => resto)}
          aoMudarCelula={(item, campo, ancora) => (campo.tipo === 'referencia' ? levarParaFolha(chave) : setCelula({ item, campo, ancora, nova: (texto) => escrever(campo.id, texto) }))} />
      );
    }
    return doGrupo && <button type="button" className={`${linhas.linha} ${linhas.acao} ${estilos.incluir}`} aria-label={rotulo} onClick={() => abrirEditor(null, doGrupo)}><Icone nome="mais" /><span>{convite}</span></button>;
  };
  const desenhar = (g: GrupoDeItens, nivel: number) => {
    const itens = g.itens.length > 0 && <Bloco><ul>{g.itens.map((i) => <LinhaItem key={i.id} {...props(i)} tabela={tabela} parada={paradas.get(i.id)} item={paradas.has(i.id) ? i : pedidos.comAjuste(i)} />)}</ul>
      {incluirNo(g.chave, vista.agrupamento.length > 0 ? valoresDoGrupo(g.chave, lista) : null)}
    </Bloco>;
    // Lista sem grupos: um só, sem título.
    if (vista.agrupamento.length === 0) return <div key={g.chave}>{itens}</div>;
    return (
      <Grupo key={g.chave} nome={g.titulo} total={g.total} nivel={nivel} cor={nivel === 1 ? corDoGrupo(g.titulo, vista.agrupamento[0]!, JSON.parse(g.chave)[0][2] === null, lista, listasRef) : undefined} abertoNoInicio={!fechado(g.chave)} aoMudar={(a) => lembrarGrupo(lista.id, g.chave, a)}>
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
  const folha = rascunho ? `editor ${rascunho.id} ${perguntando} ${rascunho.incluidos?.length}` : naBaixa ? 'baixa' : aberta?.qual === 'historico' ? 'historico' : menu ? 'menu' : organizando ? 'ver' : naVisao ? 'visao' : celula ? `celula ${celula.item.id} ${celula.campo.id}` : '';
  useLayoutEffect(() => {
    // A folha também muda sem toque: pelo Esc, pelo Voltar do aparelho ou por outra pessoa. Aí não há segundo toque, e o de antes já não importa.
    if (!dedo.current || !tocando.current) return;
    tocando.current = false; // um toque, uma troca
    return ignorarSegundoToque(dedo.current);
  }, [folha]);
  const texto = recadoDaBusca(lista, { ...dados, abertos, concluidos }, conectado, edita);
  // Só com todos os itens da tela já datados pelo servidor: antes disso, a data da lista pode ser a de uma conclusão anterior.
  const concluiu = texto === CONCLUIDA && concluidos.every(concluidoPeloServidor) ? lista.concluidaEm?.toDate() : undefined;
  const hoje = useHoje();
  const faltas = porQueFaltam(dados, lista);
  const negada = dados.situacao === 'negada';
  const sumiu = rascunho?.id && !editando;
  const temItens = abertos.length + concluidos.length > 0 && !negada && !dados.esperandoNomes;
  return (
    <div ref={raiz} className={`${estilos.tela} ${tabela ? estilos.emColunas : ''}`} data-largo={tabela ? 'todo' : ''} onFocus={foco.aoFocar} onPointerDownCapture={parada.aoEncostar} onKeyDownCapture={() => { tocando.current = false; }}
      onClickCapture={(e) => {
        dedo.current = pontoDe(e);
        tocando.current = true;
        setTimeout(() => { tocando.current = false; }); // o React já terá desenhado a resposta
        parada.aoTocar(e);
      }}>
      <Topo titulo={lista.nome}>
        {edita && !negada && <button type="button" className={estilos.novo} onClick={() => abrirEditor(null)}><Icone nome="mais" />Novo item</button>}
        {temItens && <button type="button" aria-label="Filtrar e organizar" onClick={() => setOrganizando(true)}><Icone nome="filtro" /></button>}
        {temMenu && <button ref={pontos} type="button" aria-label="Opções da lista" onClick={() => setMenu(true)}><Icone nome="pontos" /></button>}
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
          {temItens && visoes.visoes.length > 0 && (
            <FaixaVisoes visoes={visoes.visoes} aberta={visao} mexida={mexida} tudo={!visao && !mudado(ver)} aoAbrir={abrirVisao}
              aoConfigurar={visao && !arquivada && (mudaVisao || podeApagarVisao(visao, eu)) ? () => setNaVisao('opcoes') : undefined} />
          )}
          {temItens && solto && (
            <FaixaVer lista={lista} itens={[...porId.values()]} ver={ver} aoMudar={mudarVer}>
              {mexida && mudaVisao && (
                <button type="button" className={`${opcoes.opcao} ${opcoes.nova}`} onClick={() => { mudarVisao(base, visao, { ver }); guardada(visao.id, false); avisar(`Visão ${visao.nome} atualizada${visao.equipe ? ' para todos' : ''}.`); }}>Salvar em {visao.nome}</button>
              )}
              {mexida && <button type="button" className={`${opcoes.opcao} ${opcoes.nova}`} onClick={() => abrirVisao(visao)}>Desfazer</button>}
              {!arquivada && <button type="button" className={`${opcoes.opcao} ${opcoes.nova}`} onClick={() => setNaVisao('nova')}>{mexida ? 'Guardar como nova' : 'Guardar visão'}</button>}
              {!mexida && <button type="button" className={`${opcoes.opcao} ${opcoes.nova}`} onClick={() => abrirVisao(null)}>Ver tudo como antes</button>}
            </FaixaVer>
          )}
          {abertos.length > 0 && vistos.length === 0 && <Bloco className={simples.pilha}><p role="status">Nenhum item aberto com este filtro.</p></Bloco>}
          {tabela && temItens && <Cabecalho lista={lista} ver={ver} colunas={tabela.colunas} organiza={eu.organizador && !arquivada} aoMudar={mudarVer} aoFiltrar={() => setOrganizando(true)} />}
          {vistos.length > 0 && grupos.map((g) => desenhar(g, 1))}
          <Concluidos itens={feitos} haMais={parada.haMais} buscarMais={dados.buscarMais} linhaDe={props} />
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
      <AcoesDaLista lista={lista} atual={atual} aberta={menu && temMenu} aoFechar={() => setMenu(false)} botao={pontos} aoArquivar={(botao) => { setMenu(false); arquivar(true, botao); }}>
        <BotaoAvisos lista={lista} eu={eu} />
      </AcoesDaLista>

      <FolhaVer lista={lista} itens={[...porId.values()]} ver={ver} aberta={organizando} mostrando={vistos.length} nomeNivel={(n) => nomeDoNivel(n, lista, listasRef)} aoMudar={mudarVer} aoFechar={() => setOrganizando(false)} />
      <Folha aberta={naVisao === 'nova' || (naVisao === 'opcoes' && !!visao)} titulo={naVisao === 'nova' ? 'Guardar visão' : 'Opções da visão'} aoFechar={() => setNaVisao(null)}>
        <FolhaVisao visao={naVisao === 'nova' ? null : visao} visoes={visoes.visoes} sugestao={nomeSugerido(lista, [...porId.values()], ver)} eu={eu} edita={edita}
          nomeDoDono={membros.get(visao?.dono ?? '')?.nome || 'quem já saiu da empresa'} aoGuardar={guardarVisao}
          aoApagar={() => { if (visao) { apagarVisao(base, visao); avisar(`Visão ${visao.nome} apagada.`); } abrirVisao(null); setNaVisao(null); }} />
      </Folha>
      {celula && !semCelula && (
        <MudarCelula key={`${celula.item.id}/${celula.campo.id}`} {...celula} lista={vista} itens={[...porId.values()]} membros={[...membros.values()]} aoSalvar={salvarCelula}
          aoFechar={(erro) => { setCelula(null); if (erro) avisar(`Não foi salvo. ${erro}`); }} />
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
          <EditorItem item={editando} rascunho={rascunho} nomes={nomes} itens={[...porId.values()]} membros={[...membros.values()]} semAcesso={dados.semAcesso} faltando={dados.faltando}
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
