// Tela de exemplo, com dados de mentira, para aprovar o visual. Só entra na versão do emulador (ver src/main.tsx).
// As contas são as de verdade, de src/dominio. A Tarefa 10 parte destas peças para montar a tela real.
import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent, type ReactNode, type TouchEvent } from 'react';
import { agrupar, type Grupo as GrupoDeItens } from '../../dominio/agrupamento';
import { item, lista as listaFalsa, membro } from '../../dominio/exemplos';
import { situacao, tituloItem } from '../../dominio/item';
import { MODELOS } from '../../dominio/modelos';
import { lerQuantidade, mostrarFalta, mostrarQuantidade } from '../../dominio/quantidade';
import type { Item, Lista, Membro } from '../../dominio/tipos';
import { Aviso } from '../../ui/Aviso';
import { Bloco } from '../../ui/Bloco';
import { Botao } from '../../ui/Botao';
import { Folha } from '../../ui/Folha';
import { Foto } from '../../ui/Foto';
import { Icone } from '../../ui/Icone';
import estilos from './Exemplo.module.css';

// ---- Dados de mentira ----

const opcoes: Record<string, string[]> = {
  tipo: ['Picolé', 'Sorvete de massa', 'Casquinhas'],
  subtipo: ['Tradicionais', 'Skimos', 'Pote de 2 litros', 'Balde de 10 litros', 'Pacotes'],
};
const modelo = structuredClone(MODELOS.pedidoLoja) as Pick<Lista, 'campos' | 'agrupamento' | 'temQuantidade' | 'unidades'>;
const LISTA = listaFalsa({
  ...modelo,
  nome: 'Pedido Loja A',
  campos: modelo.campos.map((c) => (opcoes[c.id] ? { ...c, opcoes: opcoes[c.id] } : c)),
});

const PESSOAS = new Map<string, Membro>(
  ['Bia Nogueira', 'Caio Prado', 'Duda Reis'].map((nome) => [nome[0]!, membro({ id: nome[0]!, uid: nome[0]!, nome })]),
);

// Uma linha por item: quem mexeu por último, produto, pedido, baixado e unidade.
type Linha = [quem: string, produto: string, pedida: number, baixada: number, unidade: string];
const PRODUTOS: [tipo: string, subtipo: string, linhas: Linha[]][] = [
  ['Picolé', 'Tradicionais', [
    ['B', 'Chocolate', 6, 2, 'caixa A'],
    ['C', 'Morango', 2, 0, 'caixa B'],
    ['D', 'Coco queimado com castanha', 1250, 0, 'unidade'],
    ['B', 'Limão', 8, 5, 'caixa A'],
    ['C', 'Uva', 3, 0, 'caixa B'],
    ['C', 'Maracujá', 10, 12, 'caixa A'],
    ['B', 'Abacaxi', 4, 4, 'caixa B'],
  ]],
  ['Picolé', 'Skimos', [
    ['D', 'Brigadeiro', 4, 0, 'caixa A'],
    ['B', 'Leite em pó', 10, 6, 'caixa A'],
    ['C', 'Paçoca', 2, 0, 'caixa B'],
  ]],
  ['Sorvete de massa', 'Pote de 2 litros', [
    ['C', 'Flocos', 24, 0, 'unidade'],
    ['B', 'Napolitano', 36, 12, 'unidade'],
  ]],
  ['Sorvete de massa', 'Balde de 10 litros', [
    ['D', 'Creme', 2.5, 0, 'balde'],
  ]],
  ['Casquinhas', 'Pacotes', [
    ['B', 'Casquinha crocante', 12500, 2000, 'unidade'],
  ]],
];

// O nome mais comprido e os maiores números que o app aceita, para os testes de medida. Ficam fora da tela mostrada ao dono.
const GRANDES: typeof PRODUTOS = [
  ['Casquinhas', 'Pacotes', [
    ['C', 'Colherinha', 1e9, 0, 'unidade'],
    ['D', 'Guardanapo', 999_999_999.999, 0.001, 'unidade'],
    ['D', 'Coco queimado com cobertura de chocolate branco e castanha', 1250, 0, 'unidade'],
    ['B', 'Canudo', 999_999_999.999, 1e9, 'unidade'],
  ]],
];

const montar = (produtos: typeof PRODUTOS): Item[] => produtos.flatMap(([tipo, subtipo, linhas]) => linhas.map(([quem, produto, pedida, baixada, unidade]) => {
  const base = item();
  return {
    ...base,
    id: produto,
    valores: { produto, tipo, subtipo },
    pedida: Math.round(pedida * 1000), // as quantidades são guardadas em milésimos
    baixada: Math.round(baixada * 1000),
    unidade,
    ultimo: { ...base.ultimo, uid: quem },
  };
}));

const titulo = (i: Item) => tituloItem(i, LISTA, new Map(), new Map());
/** A linha pequena: "faltam 4 de 6, caixa A". Antes da primeira baixa, só a unidade: o número já está ao lado. */
const apoio = (i: Item) => (i.baixada > 0 ? `${faltaDe(i)}, ${i.unidade}` : i.unidade);
const faltaDe = (i: Item) => mostrarFalta(situacao(i).restante) + (i.baixada > 0 ? ` de ${mostrarQuantidade(i.pedida)}` : '');
const maiuscula = (texto: string) => texto[0]!.toLocaleUpperCase('pt-BR') + texto.slice(1);
/** Diz ao CSS o comprimento do número, para a letra diminuir em vez de esconder algarismos. */
const caber = (numero: string) => ({ '--letras': Math.max(numero.length, 1) }) as CSSProperties;
const contar = (n: number) => (n === 1 ? '1 item' : `${n} itens`);

// ---- Peças ----

interface PropsGrupo { nome: string; total: number; nivel: 1 | 2; abertoNoInicio?: boolean; children: ReactNode }

/** Título que abre e fecha o que está embaixo, e fica preso no alto enquanto o grupo rola. */
function Grupo({ nome, total, nivel, abertoNoInicio = true, children }: PropsGrupo) {
  const [aberto, setAberto] = useState(abertoNoInicio);
  const id = useId();
  const Titulo = nivel === 1 ? 'h2' : 'h3';
  return (
    <section className={estilos.grupo}>
      <Titulo className={nivel === 1 ? estilos.tipo : estilos.subtipo}>
        <button type="button" aria-expanded={aberto} aria-controls={id} onClick={() => setAberto(!aberto)}>
          <span>
            {nome} {(nivel === 1 || !aberto) && <small>{contar(total)}</small>}
          </span>
          {/* Só aparece com o grupo recolhido, para dizer que há algo ali. */}
          <Icone nome="seta" className={estilos.seta} />
        </button>
      </Titulo>
      {/* `inert` tira o que está recolhido do teclado e do leitor de tela. */}
      <div id={id} className={estilos.recolhe} inert={!aberto}>
        <div>{children}</div>
      </div>
    </section>
  );
}

interface Acoes {
  baixar: (i: Item, milesimos: number) => void;
  pedir: (i: Item, milesimos: number) => void;
  restaurar: (i: Item) => void;
  abrirBaixa: (i: Item) => void;
}

function Quem({ item: i }: { item: Item }) {
  const pessoa = PESSOAS.get(i.ultimo.uid)!;
  return (
    <button type="button" className={estilos.quem} aria-label={`${pessoa.nome} mexeu por último em ${titulo(i)}. Ver histórico`}>
      <Foto membro={pessoa} />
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
          strokeDasharray={`${(100 * i.baixada) / i.pedida} 100`} />
      )}
    </svg>
  );
}

/**
 * Entre o [+] e a baixa há um vão que não faz nada. Só deixar vazio não basta: o navegador do celular leva o toque
 * até o botão mais perto. A posição do dedo continua a verdadeira, então é ela que diz se o toque foi no vão.
 */
function ignorarToqueNoVao(e: TouchEvent<HTMLElement>) {
  const vao = e.currentTarget.querySelector('[data-vao]')!.getBoundingClientRect();
  const x = e.changedTouches[0]!.clientX;
  // Cancelar o fim do toque impede o clique que viria depois. No fim de uma rolagem não há o que cancelar.
  if (x > vao.left && x < vao.right && e.cancelable) e.preventDefault();
}

/** Item em aberto. Tocar no nome abre a baixa de uma parte; o ✓ dá baixa de tudo. */
function LinhaAberta({ item: i, editor, acoes }: { item: Item; editor: boolean; acoes: Acoes }) {
  const nome = titulo(i);
  const { restante } = situacao(i);
  const pedida = mostrarQuantidade(i.pedida);
  const minimo = i.pedida <= 1000;
  return (
    <li className={estilos.item} data-item={i.id} aria-label={nome}>
      <Quem item={i} />
      <button type="button" data-foco className={`${estilos.nome} ${nome.length > 32 ? estilos.nomeLongo : ''}`} aria-label={`${nome}: ${faltaDe(i)}, ${i.unidade}. Dar baixa em parte`}
        onClick={() => acoes.abrirBaixa(i)}>
        {nome}
        <small>{apoio(i)}</small>
      </button>
      <div className={estilos.controles} onTouchEnd={ignorarToqueNoVao}>
        {editor ? (
          <div role="group" aria-label={`Pedido de ${nome}`} className={estilos.pedido}>
            {/* `aria-disabled` e não `disabled`: um botão desligado perde o foco do teclado. */}
            <button type="button" aria-label={`Diminuir o pedido de ${nome}`} aria-disabled={minimo}
              onClick={() => { if (!minimo) acoes.pedir(i, i.pedida - 1000); }}>
              <Icone nome="menos" className={estilos.sinal} />
            </button>
            <span className={estilos.quantidade} style={caber(pedida)}>{pedida}</span>
            <button type="button" aria-label={`Aumentar o pedido de ${nome}`} onClick={() => acoes.pedir(i, i.pedida + 1000)}>
              <Icone nome="mais" className={estilos.sinal} />
            </button>
          </div>
        ) : (
          // O leitor de tela já ouve a quantidade no botão do nome.
          <span aria-hidden="true" className={`${estilos.quantidade} ${estilos.soLeitura}`} style={caber(pedida)}>{pedida}</span>
        )}
        <span data-vao className={estilos.vao} />
        <button type="button" className={estilos.baixa} aria-label={`Baixa de tudo: ${nome}, ${mostrarQuantidade(restante)} ${i.unidade}`}
          onClick={() => acoes.baixar(i, restante)}>
          <Anel item={i} />
          <Icone nome="check" className={estilos.check} />
        </button>
      </div>
    </li>
  );
}

function LinhaConcluida({ item: i, acoes }: { item: Item; acoes: Acoes }) {
  const nome = titulo(i);
  const { excedente } = situacao(i);
  return (
    <li className={estilos.item} aria-label={nome}>
      <Quem item={i} />
      <span className={estilos.nome}>
        {nome}
        <small>{mostrarQuantidade(i.baixada)} de {mostrarQuantidade(i.pedida)}, {i.unidade}</small>
        {excedente > 0 && <small><strong>+{mostrarQuantidade(excedente)} a mais</strong></small>}
      </span>
      <Botao className={estilos.restaurar} aria-label={`Restaurar ${nome}`} onClick={() => acoes.restaurar(i)}>Restaurar</Botao>
    </li>
  );
}

/** O que acontece se a baixa for confirmada, com a mesma conta que a lista usa. */
function previsao(i: Item, milesimos: number): string {
  const depois = situacao({ ...i, baixada: i.baixada + milesimos });
  if (depois.excedente > 0) return `Conclui, com ${mostrarQuantidade(depois.excedente)} a mais que o pedido`;
  return depois.concluido ? 'Conclui o item' : `${depois.restante < 2000 ? 'Vai' : 'Vão'} faltar ${mostrarQuantidade(depois.restante)}`;
}

function BaixaParcial({ item: i, aoConfirmar }: { item: Item; aoConfirmar: (milesimos: number) => void }) {
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState(false);
  const id = useId();
  const milesimos = lerQuantidade(texto);

  function confirmar(e: FormEvent) {
    e.preventDefault();
    if (milesimos === null) setErro(true);
    else aoConfirmar(milesimos);
  }

  return (
    <form className={estilos.parcial} onSubmit={confirmar}>
      <p className={estilos.resumo}>{maiuscula(faltaDe(i))}, {i.unidade}</p>
      <label htmlFor={id}>Quanto está saindo agora?</label>
      <input id={id} data-foco-inicial inputMode="decimal" autoComplete="off" value={texto} style={caber(texto)}
        aria-invalid={erro} aria-describedby={`${id}-ajuda`}
        onChange={(e) => { setTexto(e.target.value); setErro(false); }} />
      <div id={`${id}-ajuda`} className={estilos.ajuda}>
        <p role="alert">{erro && 'Digite um número, como 2 ou 2,5.'}</p>
        {!erro && <p aria-live="polite">{milesimos === null ? 'O que faltar continua na lista.' : previsao(i, milesimos)}</p>}
      </div>
      <Botao principal type="submit" className={estilos.confirmar} style={caber(texto)}>
        {milesimos === null ? 'Dar baixa' : `Dar baixa de ${mostrarQuantidade(milesimos)}`}
      </Botao>
    </form>
  );
}

// ---- Tela ----

/** Linhas de itens em aberto, na ordem em que aparecem, sem as de grupos recolhidos. */
const linhasNaTela = () => [...document.querySelectorAll<HTMLElement>('[data-item]')].filter((l) => !l.closest('[inert]'));

interface PropsExemplo { papel?: 'editor' | 'baixa'; numerosGrandes?: boolean }

export function Exemplo({ papel = 'editor', numerosGrandes = false }: PropsExemplo) {
  const [itens, setItens] = useState(() => montar(numerosGrandes ? [...PRODUTOS, ...GRANDES] : PRODUTOS));
  const [naFolha, setNaFolha] = useState<Item | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; antes: Item; vez: number } | null>(null);
  const cabecalho = useRef<HTMLHeadingElement>(null);

  // Para onde levar o foco quando o botão tocado sai da tela, em ordem de preferência.
  // Sem isto, quem usa teclado ou leitor de tela voltaria ao começo da página a cada baixa.
  const destinos = useRef<string[]>([]);
  const vez = useRef(0);

  useEffect(() => {
    const ids = destinos.current;
    destinos.current = [];
    // Se o foco está em algum lugar, ele não se perdeu: não mexe.
    if (ids.length === 0 || document.activeElement !== document.body) return;
    for (const id of ids) {
      const linha = linhasNaTela().find((l) => l.dataset.item === id);
      // O número, e não o ✓: apertar Enter de novo por engano só abre a folha.
      if (linha) return linha.querySelector<HTMLElement>('[data-foco]')!.focus();
    }
    cabecalho.current?.focus();
  });

  const trocar = (novo: Item) => setItens((atuais) => atuais.map((i) => (i.id === novo.id ? novo : i)));

  /** Grava a mudança que pode concluir o item e, se concluir, avisa e leva o foco ao vizinho. */
  function mudar(antes: Item, novo: Item, textoSeAberto: string | null) {
    trocar(novo);
    const concluiu = situacao(novo).concluido;
    if (concluiu) {
      const ids = linhasNaTela().map((l) => l.dataset.item!);
      const aqui = ids.indexOf(antes.id);
      destinos.current = [...ids.slice(aqui + 1), ...ids.slice(0, aqui).reverse()];
      // Sem nenhum vizinho, sobra o título da lista.
      if (destinos.current.length === 0) destinos.current = [antes.id];
    }
    const texto = concluiu ? `${titulo(antes)} concluído` : textoSeAberto;
    if (texto) setAviso({ texto, antes, vez: ++vez.current });
  }

  function desfazer() {
    if (!aviso) return;
    destinos.current = [aviso.antes.id];
    trocar(aviso.antes);
    setAviso(null);
  }

  const acoes: Acoes = {
    baixar(i, milesimos) {
      setNaFolha(null);
      mudar(i, { ...i, baixada: i.baixada + milesimos }, `Baixa de ${mostrarQuantidade(milesimos)} em ${titulo(i)}`);
    },
    // Diminuir o pedido até o que já saiu também conclui o item.
    pedir: (i, pedida) => mudar(i, { ...i, pedida }, null),
    restaurar(i) {
      destinos.current = [i.id];
      trocar({ ...i, baixada: 0 });
      setAviso(null);
    },
    abrirBaixa: setNaFolha,
  };

  const abertos = itens.filter((i) => !situacao(i).concluido);
  const concluidos = itens.filter((i) => situacao(i).concluido);
  const desenhar = (g: GrupoDeItens, nivel: 1 | 2) => (
    <Grupo key={g.chave} nome={g.titulo} total={g.total} nivel={nivel}>
      {g.grupos.map((sub) => desenhar(sub, 2))}
      {g.itens.length > 0 && (
        <Bloco><ul>{g.itens.map((i) => <LinhaAberta key={i.id} item={i} editor={papel === 'editor'} acoes={acoes} />)}</ul></Bloco>
      )}
    </Grupo>
  );

  return (
    <main className={estilos.tela}>
      {/* No exemplo, voltar e buscar são só desenho: as telas a que levam ainda não existem. */}
      <header className={estilos.topo}>
        <button type="button" aria-label="Voltar"><Icone nome="voltar" /></button>
        <h1 ref={cabecalho} tabIndex={-1}>{LISTA.nome}</h1>
        <button type="button" aria-label="Buscar" className={estilos.buscar}><Icone nome="buscar" /></button>
      </header>
      {agrupar(abertos, LISTA, new Map(), new Map()).map((g) => desenhar(g, 1))}
      <Grupo nome="Concluídos" total={concluidos.length} nivel={1} abertoNoInicio={false}>
        {concluidos.length > 0 && <Bloco><ul>{concluidos.map((i) => <LinhaConcluida key={i.id} item={i} acoes={acoes} />)}</ul></Bloco>}
      </Grupo>
      <Folha aberta={naFolha !== null} titulo={naFolha ? `Baixa de ${titulo(naFolha)}` : ''} aoFechar={() => setNaFolha(null)}>
        {naFolha && <BaixaParcial item={naFolha} aoConfirmar={(milesimos) => acoes.baixar(naFolha, milesimos)} />}
      </Folha>
      <Aviso
        texto={aviso?.texto ?? null}
        vez={aviso?.vez}
        acao={{ rotulo: 'Desfazer', aoTocar: desfazer }}
      />
    </main>
  );
}
