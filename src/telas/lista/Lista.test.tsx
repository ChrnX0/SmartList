// @vitest-environment jsdom
// A tela da lista com um banco de mentira que, como o de verdade, mostra cada gravação um instante depois.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { StrictMode, useSyncExternalStore } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { EmpresaAtual } from '../../dados/empresa';
import { arrumarLista } from '../../dominio/estrutura';
import { historico, hora, item, lista, membro } from '../../dominio/exemplos';
import { situacao } from '../../dominio/item';
import { MODELOS } from '../../dominio/modelos';
import { resumo, TUDO as INTEIRA } from '../../dominio/ver';
import type { Campo, Historico, Item, Lista, Visao } from '../../dominio/tipos';

const banco = vi.hoisted(() => ({
  situacaoListas: { confirmado: true, falhou: false }, itens: [] as unknown[], excluidos: [] as unknown[], visoes: { visoes: [] as unknown[], situacao: 'pronta' }, extra: {} as object, historico: {} as object, listas: [] as unknown[], espacos: [] as unknown[], avisar: new Set<() => void>(), versao: 0,
  gravou: [] as [string, ...unknown[]][], recebeu: [] as unknown[], fechados: new Set<string>(), ver: null as unknown, pediuExcluidos: [] as boolean[], pediuHistorico: [] as (string | null)[], refs: { listas: new Map(), negadas: new Set() } as unknown,
}));
const ATRASO = 20;
const publicar = () => { banco.versao++; banco.avisar.forEach((f) => f()); };
const porVisoes = (visoes: Visao[]) => { banco.visoes = { visoes, situacao: 'pronta' }; publicar(); };
const mudarItem = (id: string, novo: (i: Item) => Partial<Item>) => {
  banco.itens = (banco.itens as Item[]).map((i) => (i.id === id ? { ...i, ...novo(i) } : i));
};
let registros = 0;
/** Grava já, e a tela fica sabendo depois. */
function gravar(nome: string, i: Item, novo: (i: Item) => Partial<Item>, ...resto: unknown[]): string {
  const id = `r${++registros}`;
  banco.gravou.push([nome, i.id, ...resto]);
  banco.recebeu.push(i);
  setTimeout(() => {
    mudarItem(i.id, (x) => ({ ...novo(x), ultimo: { ...x.ultimo, id, tipo: nome as Historico['tipo'] } }));
    publicar();
  }, ATRASO);
  return id;
}
vi.mock('../../dados/itens', () => {
  const darBaixa = (_: unknown, i: Item, q: number) => ({ id: gravar('baixa', i, (x) => ({ baixada: x.baixada + q }), q), quantidade: q });
  return {
    darBaixa,
    baixarTudo: (r: unknown, i: Item) => darBaixa(r, i, situacao(i).restante),
    desfazerBaixa: (_: unknown, i: Item, b: { id: string; quantidade: number }) => void gravar('estorno', i, (x) => ({ baixada: x.baixada - b.quantidade }), b.id),
    somarPedido: (_: unknown, i: Item, d: number) => gravar('edicao', i, (x) => ({ pedida: x.pedida + d }), d),
    restaurar: (_: unknown, i: Item) => void gravar('restauracao', i, () => ({ baixada: 0 })),
    editarItem: (_: unknown, i: Item, m: Partial<Item>) => void gravar('edicao', i, (x) => ({ ...m, valores: { ...x.valores, ...m.valores } }), m),
    criarItem: (_: unknown, d: Partial<Item>) => { banco.gravou.push(['criacao', d]); return 'novo'; },
    excluirItem: (_: unknown, i: Item) => void gravar('exclusao', i, () => ({ excluidoEm: hora('2026-12-22T12:00:00Z') })),
    recuperarItem: (_: unknown, i: Item) => void gravar('recuperacao', i, () => ({ excluidoEm: null })),
    hoje: () => '2026-12-23',
  };
});
vi.mock('../../dados/useItens', () => ({
  useItens: (_: unknown, { verExcluidos = false } = {}) => {
    useSyncExternalStore((f) => { banco.avisar.add(f); return () => banco.avisar.delete(f); }, () => banco.versao);
    banco.pediuExcluidos.push(verExcluidos);
    const itens = (banco.itens as Item[]).filter((i) => !i.excluidoEm);
    return {
      abertos: itens.filter((i) => !situacao(i).concluido), concluidos: itens.filter((i) => situacao(i).concluido), haMais: false, buscarMais: vi.fn(),
      excluidos: verExcluidos ? (banco.itens as Item[]).filter((i) => i.excluidoEm) : [], refs: new Map(), listasRef: new Map(), semAcesso: new Set(), faltando: new Set(),
      situacao: 'pronta', situacaoExcluidos: verExcluidos ? 'pronta' : 'carregando', ...banco.extra,
    };
  },
  useHistorico: (_: unknown, id: string | null) => { banco.pediuHistorico.push(id); return { registros: [], haMais: false, buscarMais: vi.fn(), situacao: 'pronta', ...banco.historico }; },
}));
vi.mock('../../dados/listas', () => ({
  useListas: () => { useSyncExternalStore((f) => { banco.avisar.add(f); return () => banco.avisar.delete(f); }, () => banco.versao); return banco.listas; },
  useListasRef: () => banco.refs, useSituacaoListas: () => banco.situacaoListas, useEspacos: () => banco.espacos,
  salvarEstrutura: (l: Lista, novo: Pick<Lista, 'campos'>) => banco.gravou.push(['campos', l.id, novo.campos.filter((c) => c.opcoes?.length).map((c) => [c.id, c.opcoes])]),
  mudarDeEspaco: (l: Lista, e: { id: string }) => banco.gravou.push(['espaco', l.id, e.id]),
  renomearLista: (l: Lista, nome: string) => banco.gravou.push(['nome', l.id, nome]),
  arquivarLista: (l: Lista, valor: boolean) => {
    banco.gravou.push(['arquivar', l.id, valor]);
    banco.listas = (banco.listas as Lista[]).map((x) => ({ ...x, arquivada: valor }));
    publicar();
  },
}));
vi.mock('../../dados/visoes', () => ({
  useVisoes: () => { useSyncExternalStore((f) => { banco.avisar.add(f); return () => banco.avisar.delete(f); }, () => banco.versao); return banco.visoes; },
  criarVisao: (_: unknown, v: object) => { banco.gravou.push(['visao nova', v]); setTimeout(() => porVisoes([{ ...v, id: 'nova', dono: 'A' } as Visao, ...banco.visoes.visoes as Visao[]]), ATRASO); return 'nova'; },
  mudarVisao: (_: unknown, v: Visao, m: object) => { banco.gravou.push(['visao', v.id, m]); porVisoes((banco.visoes.visoes as Visao[]).map((x) => (x.id === v.id ? { ...x, ...m } : x))); },
  apagarVisao: (_: unknown, v: Visao) => { banco.gravou.push(['visao apagada', v.id]); porVisoes((banco.visoes.visoes as Visao[]).filter((x) => x.id !== v.id)); },
}));
vi.mock('../../dados/empresa', () => ({ useSituacao: () => ({ daCopia: false }) }));
vi.mock('../../dados/pendentes', () => ({ useRecusas: () => [] }));
vi.mock('../../dados/grupos', () => ({
  gruposFechados: () => { const eram = new Set(banco.fechados); return (chave: string) => eram.has(chave); },
  lembrarGrupo: (_: string, chave: string, aberto: boolean) => { if (aberto) banco.fechados.delete(chave); else banco.fechados.add(chave); },
}));
vi.mock('../../dados/ver', async () => {
  const { TUDO } = await import('../../dominio/ver');
  return { lerVer: () => banco.ver ?? { ver: TUDO, visao: null, mexida: false }, lembrarVer: (_: string, v: unknown) => { banco.ver = v; } };
});
const { TelaLista } = await import('./Lista');

const PEDIDO = arrumarLista(lista({ ...(structuredClone(MODELOS.pedidoLoja) as unknown as Lista), id: 'l1', nome: 'Pedido Loja A' }));
const pessoas = ['Ana', 'Bia Nogueira', 'Caio Prado'].map((nome) => membro({ id: nome[0]!, uid: nome[0]!, nome }));
type Papel = 'editor' | 'baixa' | 'leitor' | 'organizador';
function atual(papel: Papel): EmpresaAtual {
  const eu = { ...pessoas[0]!, organizador: papel === 'organizador' };
  return { empresa: { id: 'e1', nome: 'Sorvetes', criadoPor: 'A', criadoEm: null }, eu, membros: new Map([eu, ...pessoas.slice(1)].map((m) => [m.uid, m])) } as EmpresaAtual;
}
const linhaDe = (tipo: string, produto: string, pedida: number, baixada = 0, unidade = 'caixa A') =>
  item({ id: produto, valores: { produto, tipo }, pedida: pedida * 1000, baixada: baixada * 1000, unidade, ultimo: { ...item().ultimo, uid: 'B' } });
const comPapel = (l: Lista, papel: Papel): Lista => ({ ...l, papeis: papel === 'organizador' ? {} : { A: papel } });

function abrir({ papel = 'editor' as Papel, l = PEDIDO } = {}) {
  banco.listas = [comPapel(l, papel)];
  return render(<StrictMode><TelaLista id="l1" atual={atual(papel)} /></StrictMode>);
}
const passar = (ms = ATRASO) => act(() => { vi.advanceTimersByTime(ms); });
const grupo = (nome: RegExp) => screen.getByRole('button', { name: nome });
const linha = (nome: string) => within(screen.getByRole('listitem', { name: nome }));
const falta = (nome: string) => linha(nome).getByRole('button', { name: /falta/ });
const baixar = (nome: string) => linha(nome).getByRole('button', { name: /^Baixa de tudo/ });
const menos = (nome: string) => linha(nome).getByRole('button', { name: /^Diminuir/ });
const mais = (nome: string) => linha(nome).getByRole('button', { name: /^Aumentar/ });
const numero = (nome: string) => linha(nome).getByRole('group').textContent;
const aviso = () => document.querySelector('#avisos')!.textContent;
const desfazer = () => screen.getByRole('button', { name: 'Desfazer' });
const LINHA = 62;
/** O jsdom não mede nada: aqui, linhas e títulos à vista ficam um embaixo do outro, todos com a mesma altura. */
function medir(this: Element) {
  const todos = [...document.querySelectorAll('li, h2, h3')].filter((e) => !e.closest('dialog, div[inert]'));
  const y = todos.indexOf(this) * LINHA;
  return { top: y, bottom: y + LINHA, height: LINHA, left: 0, right: 390, width: 390, x: 0, y } as DOMRect;
}
const meio = (nome: string) => screen.getByRole('listitem', { name: nome }).getBoundingClientRect().top + LINHA / 2;
let naFolha = 0; // cada toque dentro de uma folha é em um ponto diferente; o toque duplo diz o ponto
const altura = (b: HTMLElement) => (b.closest('#avisos') ? 3000 : b.closest('dialog') ? 4000 + 100 * ++naFolha : (b.closest('li, h2, h3')?.getBoundingClientRect().top ?? 1000) + LINHA / 2);
/** Um toque com o dedo, na altura `y` da tela; o do teclado vem sem contagem (`detail` 0). O foco está no botão na hora do toque. */
function tocar(botao: HTMLElement, detail = 1, y = altura(botao)) { botao.focus(); fireEvent.click(botao, { detail, clientX: detail && 340, clientY: detail && y }); }
/** Toca no ✓ de quem estiver agora nesta altura. */
function tocarEm(y: number) {
  const alvo = [...document.querySelectorAll('li')].find((l) => !l.closest('dialog, div[inert]') && Math.abs(l.getBoundingClientRect().top + LINHA / 2 - y) < LINHA / 2)!;
  tocar(within(alvo).getByRole('button', { name: /^Baixa de tudo/ }), 1, y);
}
/** O tempo sem toque até as linhas concluídas saírem. */
const assentar = () => { passar(); passar(1000); };
/** Depois que a lista anda, os itens que mudaram de lugar ainda não valem por um instante. */
const passarTudo = () => { assentar(); passar(300); };
const nomes = () => screen.getAllByRole('listitem').filter((l) => !l.closest('div[inert]')).map((l) => l.getAttribute('aria-label'));
const gravou = () => banco.gravou.map((g) => g.slice(0, 2).join(' '));

let agora = Date.now();
beforeEach(() => {
  banco.ver = null;
  vi.useFakeTimers({ now: agora += 3_600_000 }); // cada teste começa depois do fim do anterior
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(medir);
  HTMLDialogElement.prototype.showModal = function abre() { this.open = true; };
  HTMLDialogElement.prototype.close = function fecha() { this.open = false; };
  Object.assign(banco, { visoes: { visoes: [], situacao: 'pronta' }, espacos: [], situacaoListas: { confirmado: true, falhou: false }, extra: {}, historico: {}, gravou: [], recebeu: [], fechados: new Set(), pediuExcluidos: [], pediuHistorico: [], refs: { listas: new Map(), negadas: new Set() } });
  // Dentro do grupo, os itens ficam em ordem alfabética.
  banco.itens = [
    linhaDe('Picolé', 'Limão', 8, 5), linhaDe('Picolé', 'Chocolate', 6, 2), linhaDe('Picolé', 'Morango', 2, 0, 'caixa B'), linhaDe('Picolé', 'Coco', 1250),
    linhaDe('Picolé', 'Maracujá', 10, 12), linhaDe('Picolé', 'Abacaxi', 4, 4), linhaDe('Sorvete', 'Creme', 2.5), linhaDe('Sorvete', 'Flocos', 24),
  ];
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

// ---------- O que a tela de exemplo já garantia ----------

test('o grupo recolhe e abre, e o conteúdo recolhido sai do alcance do teclado', () => {
  abrir();
  const botao = grupo(/^Picolé/);
  const conteudo = document.getElementById(botao.getAttribute('aria-controls')!)!;
  expect([botao.getAttribute('aria-expanded'), conteudo.hasAttribute('inert')]).toEqual(['true', false]);
  fireEvent.click(botao);
  expect([botao.getAttribute('aria-expanded'), conteudo.hasAttribute('inert')]).toEqual(['false', true]);
  fireEvent.click(botao);
  expect([botao.getAttribute('aria-expanded'), conteudo.hasAttribute('inert')]).toEqual(['true', false]);
});

test('o anel da baixa mostra quanto já saiu, e fica vazio antes da primeira baixa', () => {
  abrir();
  expect(baixar('Limão').querySelector('[data-progresso]')!.getAttribute('stroke-dasharray')).toBe('62.5 100'); // 5 de 8
  expect(baixar('Morango').querySelector('[data-progresso]')).toBeNull();
});

test('quem só dá baixa vê a quantidade, mesmo sem [−] e [+]', () => {
  abrir({ papel: 'baixa' });
  expect(linha('Coco').getByText('1.250')).toBeTruthy();
  expect(screen.queryByRole('group', { name: /^Pedido de/ })).toBeNull();
  expect(baixar('Coco')).toBeTruthy();
});

test('dar baixa conclui o item, e desfazer estorna só aquela baixa', () => {
  abrir();
  tocar(baixar('Chocolate'));
  assentar();
  expect(aviso()).toContain('Chocolate concluído');
  expect(linha('Chocolate').queryByRole('button', { name: /^Baixa de tudo/ })).toBeNull();
  // Outra pessoa mexe no pedido antes do "Desfazer": o que ela fez fica.
  act(() => { mudarItem('Chocolate', () => ({ pedida: 9000 })); publicar(); });
  tocar(desfazer());
  passar();
  expect(banco.gravou).toEqual([['baixa', 'Chocolate', 4000], ['estorno', 'Chocolate', 'r' + (registros - 1)]]);
  expect(falta('Chocolate').getAttribute('aria-label')).toContain('faltam 7 de 9, caixa A');
});

test('[−] e [+] mudam o pedido, e [−] para em 1', () => {
  abrir();
  tocar(menos('Morango'));
  expect(numero('Morango')).toBe('1');
  expect(menos('Morango').getAttribute('aria-disabled')).toBe('true');
  tocar(menos('Morango'));
  expect(numero('Morango')).toBe('1');
});

test('o excedente aparece no item concluído, e os concluídos começam recolhidos', () => {
  abrir();
  expect(grupo(/^Concluídos/).getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(grupo(/^Concluídos/));
  expect(linha('Maracujá').getByText('+2 a mais')).toBeTruthy();
});

test('depois de concluir, o foco vai para o próximo item; desfazer leva ao item que voltou', () => {
  abrir();
  tocar(baixar('Chocolate'), 0);
  passar();
  expect(document.activeElement).toBe(falta('Coco'));
  tocar(desfazer(), 0);
  passar();
  expect(document.activeElement).toBe(falta('Chocolate'));
});

test('concluir o último item leva o foco ao anterior; sem nenhum outro, ao título', () => {
  banco.itens = [linhaDe('Picolé', 'Uva', 1), linhaDe('Picolé', 'Limão', 1)];
  abrir();
  tocar(baixar('Uva'), 0);
  passar();
  expect(document.activeElement).toBe(falta('Limão'));
  tocar(baixar('Limão'), 0);
  passar();
  expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
});

test('restaurar leva o foco ao item de volta na lista; com o grupo recolhido, ao título', () => {
  abrir();
  fireEvent.click(grupo(/^Concluídos/));
  tocar(screen.getByRole('button', { name: 'Restaurar Abacaxi' }), 0);
  passar();
  expect(document.activeElement).toBe(falta('Abacaxi'));
  fireEvent.click(grupo(/^Picolé/));
  tocar(screen.getByRole('button', { name: 'Restaurar Maracujá' }), 0);
  passar();
  expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
});

test('[−] que conclui o item avisa, não perde o foco, e desfazer soma de volta só a diferença', () => {
  abrir();
  // Limão: pedido 8, baixado 5. Três toques em [−] deixam o pedido igual ao que já saiu.
  tocar(menos('Limão'));
  tocar(menos('Limão'));
  tocar(menos('Limão'));
  expect(aviso()).toBe('');
  passar(800);
  passar();
  expect(aviso()).toContain('Limão concluído');
  expect(document.activeElement).toBe(falta('Morango'));
  tocar(desfazer());
  passar();
  expect(banco.gravou).toEqual([['edicao', 'Limão', -3000], ['edicao', 'Limão', 3000]]);
  expect(falta('Limão').getAttribute('aria-label')).toMatch(/faltam 3 de 8, caixa A/);
});

test('"falta 1" e "faltam 2"', () => {
  abrir();
  expect(falta('Morango').getAttribute('aria-label')).toContain('faltam 2.');
  fireEvent.click(menos('Morango'));
  expect(falta('Morango').getAttribute('aria-label')).toContain('falta 1.');
});

// ---------- Toque duplo ----------

test('dois toques seguidos no mesmo ✓ dão uma baixa só', () => {
  abrir();
  tocar(baixar('Chocolate'));
  expect(baixar('Chocolate').getAttribute('aria-disabled')).toBe('true');
  tocar(baixar('Chocolate'));
  passar();
  expect(gravou()).toEqual(['baixa Chocolate']);
});

test('baixa recusada pelo servidor: o item volta como era, e o botão volta a valer', () => {
  abrir();
  tocar(baixar('Chocolate'));
  passar();
  act(() => { mudarItem('Chocolate', () => ({ baixada: 2000 })); publicar(); });
  expect(baixar('Chocolate').getAttribute('aria-disabled')).toBe('false');
});

test('quem usa teclado não espera', () => {
  abrir();
  tocar(baixar('Chocolate'), 0);
  passar();
  tocar(baixar('Coco'), 0);
  expect(gravou()).toEqual(['baixa Chocolate', 'baixa Coco']);
});

// ---------- A lista não anda debaixo do dedo ----------

test.each([150, 300, 450, 600, 900])('✓ em um item e, %i ms depois, onde estava o ✓ do seguinte: valem esses dois', (ms) => {
  abrir();
  const y = meio('Coco');
  tocar(baixar('Chocolate'));
  passar(ms);
  tocarEm(y);
  expect(gravou()).toEqual(['baixa Chocolate', 'baixa Coco']);
  assentar();
  expect(nomes()).toEqual(['Limão', 'Morango', 'Creme', 'Flocos']);
});

test('toque que chega logo depois de a lista andar não vale em quem mudou de lugar; em quem não se mexeu, sim', () => {
  abrir();
  const y = meio('Limão');
  tocar(baixar('Coco'));
  passar(1100);
  tocarEm(y); // agora é o Morango que está ali
  tocar(grupo(/^Sorvete/));
  expect(gravou()).toEqual(['baixa Coco']);
  expect(grupo(/^Sorvete/).getAttribute('aria-expanded')).toBe('true');
  tocar(baixar('Chocolate')); // acima do que saiu
  expect(gravou()).toEqual(['baixa Coco', 'baixa Chocolate']);
  passar(300);
  tocarEm(y);
  expect(gravou()).toEqual(['baixa Coco', 'baixa Chocolate', 'baixa Morango']);
});

test.each([300, 700])('quatro ✓ de cima para baixo, um a cada %i ms, concluem exatamente os quatro, e só então eles saem, juntos', (ms) => {
  abrir();
  const onde = ['Chocolate', 'Coco', 'Limão', 'Morango'].map(meio);
  for (const y of onde) {
    tocarEm(y);
    passar(ms);
    expect(nomes()).toHaveLength(6);
  }
  expect(gravou()).toEqual(['baixa Chocolate', 'baixa Coco', 'baixa Limão', 'baixa Morango']);
  expect(grupo(/^Picolé/)).toBeTruthy();
  passar(1000 - ms);
  expect(nomes()).toEqual(['Creme', 'Flocos']);
  expect(screen.queryByRole('button', { name: /^Picolé/ })).toBeNull(); // o título sai com o último item
});

test('toque duplo no mesmo ponto conclui um item só, também no último do grupo', () => {
  for (const nome of ['Chocolate', 'Flocos']) {
    banco.gravou = [];
    abrir();
    const y = meio(nome);
    tocarEm(y);
    passar(120);
    tocarEm(y);
    passarTudo();
    expect(gravou()).toEqual([`baixa ${nome}`]);
    cleanup();
  }
});

test('dois ✓ rápidos em grupos diferentes valem', () => {
  abrir();
  tocar(baixar('Chocolate'));
  passar();
  tocar(baixar('Flocos'));
  expect(gravou()).toEqual(['baixa Chocolate', 'baixa Flocos']);
});

test('a linha em espera mostra o que saiu e não faz mais nada; o leitor de tela e o teclado já não a encontram', () => {
  abrir();
  tocar(baixar('Chocolate'));
  passar();
  const li = screen.getByRole('listitem', { name: 'Chocolate' });
  expect(li.hasAttribute('inert')).toBe(true);
  expect(li.style.height).toBe(`${LINHA}px`);
  expect(li.textContent).toContain('6 de 6, caixa A');
  expect(li.textContent).not.toContain('falta');
  expect(li.querySelector('[data-progresso]')!.getAttribute('stroke-dasharray')).toBe('100 100');
  for (const b of within(li).getAllByRole('button')) fireEvent.click(b);
  passar(400);
  expect(gravou()).toEqual(['baixa Chocolate']);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(falta('Coco'));
});

test('enquanto a linha espera, nada aparece nem cresce acima do que se toca', () => {
  banco.itens = [linhaDe('Picolé', 'Uva', 1)];
  abrir();
  tocar(baixar('Uva'));
  passar();
  expect(screen.queryByText('Tudo concluído.')).toBeNull();
  expect(screen.queryByRole('button', { name: /^Concluídos/ })).toBeNull();
  passar(1000);
  expect(screen.getByText('Tudo concluído.')).toBeTruthy();
  expect(grupo(/^Concluídos/).textContent).toContain('1 item');
});

test('Concluídos cheio e aberto: o mais antigo só sai da página quando a lista assentar', () => {
  const [abacaxi, maracuja] = ['Abacaxi', 'Maracujá'].map((id) => (banco.itens as Item[]).find((i) => i.id === id)!);
  abrir();
  fireEvent.click(grupo(/^Concluídos/));
  tocar(baixar('Chocolate'));
  act(() => {
    vi.clearAllTimers();
    mudarItem('Chocolate', () => ({ baixada: 6000 }));
    banco.itens = (banco.itens as Item[]).filter((i) => i.id !== maracuja!.id);
    banco.extra = { haMais: true };
    publicar();
  });
  expect(nomes()).toEqual(expect.arrayContaining([abacaxi!.id, maracuja!.id]));
  expect(screen.queryByRole('button', { name: 'Ver mais antigos' })).toBeNull();
});

test('cada toque na lista recomeça a contagem, e com o dedo na tela ela não anda', () => {
  abrir();
  tocar(baixar('Chocolate'));
  passar(950);
  tocar(mais('Flocos'));
  passar(950);
  expect(nomes()).toContain('Chocolate');
  fireEvent.pointerDown(falta('Flocos'));
  passar(2000);
  expect(nomes()).toContain('Chocolate');
  fireEvent.pointerUp(falta('Flocos'));
  passar(999);
  expect(nomes()).toContain('Chocolate');
  passar(1);
  expect(nomes()).not.toContain('Chocolate');
});

test('o toque que vira rolagem da página termina sem `pointerup`, e a contagem segue', () => {
  abrir();
  tocar(baixar('Chocolate'));
  fireEvent.pointerDown(falta('Flocos'));
  passar(5000);
  expect(nomes()).toContain('Chocolate');
  fireEvent.pointerCancel(falta('Flocos'));
  passar(999);
  expect(nomes()).toContain('Chocolate');
  passar(1);
  expect(nomes()).not.toContain('Chocolate');
});

test('"Dar baixa" pela folha, [−] pelo relógio e "Salvar" também deixam a linha no lugar', () => {
  const ficou = (nome: string) => {
    passar();
    expect(aviso()).toContain(`${nome} concluído`);
    expect(screen.getByRole('listitem', { name: nome }).hasAttribute('inert')).toBe(true);
    passar(1000);
    expect(nomes()).not.toContain(nome);
    passar(300);
  };
  abrir();
  tocar(falta('Chocolate'));
  fireEvent.change(screen.getByRole('textbox', { name: /Quanto/ }), { target: { value: '4' } });
  tocar(screen.getByRole('button', { name: 'Dar baixa de 4' }));
  ficou('Chocolate');
  for (let i = 0; i < 3; i++) tocar(menos('Limão'));
  passar(800);
  expect(gravou()).toContain('edicao Limão');
  ficou('Limão');
  mudarItem('Coco', () => ({ baixada: 5000 }));
  act(publicar);
  tocar(falta('Coco'));
  tocar(screen.getByRole('button', { name: 'Editar item' }));
  fireEvent.change(screen.getByLabelText('Quantidade'), { target: { value: '5' } });
  tocar(screen.getByRole('button', { name: 'Salvar' }));
  ficou('Coco');
});

test('item que outra pessoa conclui sai na hora', () => {
  abrir();
  act(() => { mudarItem('Coco', (i) => ({ baixada: i.pedida })); publicar(); });
  expect(nomes()).not.toContain('Coco');
});

test('Desfazer durante a espera devolve a mesma linha, no mesmo lugar e na mesma hora', () => {
  abrir();
  const [li, y] = [screen.getByRole('listitem', { name: 'Chocolate' }), meio('Chocolate')];
  tocar(baixar('Chocolate'));
  passar(200);
  tocar(desfazer());
  expect(nomes()).toHaveLength(6); // o estorno ainda não apareceu, e nada andou
  passar();
  expect(screen.getByRole('listitem', { name: 'Chocolate' })).toBe(li);
  expect([li.hasAttribute('inert'), meio('Chocolate'), li.style.height]).toEqual([false, y, '']);
  expect(document.activeElement).toBe(falta('Chocolate'));
  tocar(baixar('Chocolate'));
  expect(gravou()).toEqual(['baixa Chocolate', 'estorno Chocolate', 'baixa Chocolate']);
});

test('na espera, vale o que outra pessoa fizer: restaurado volta ao normal; excluído sai e não vai para Concluídos', () => {
  abrir();
  tocar(baixar('Chocolate'));
  tocar(baixar('Coco'));
  passar();
  act(() => {
    mudarItem('Chocolate', (i) => ({ baixada: 0, ultimo: { ...i.ultimo, id: 'z', tipo: 'restauracao' } }));
    mudarItem('Coco', () => ({ excluidoEm: hora('2026-12-22T12:00:00Z') }));
    publicar();
  });
  expect(baixar('Chocolate').getAttribute('aria-disabled')).toBe('false');
  passar(1000);
  expect(nomes()).toEqual(['Chocolate', 'Limão', 'Morango', 'Creme', 'Flocos']);
  expect(grupo(/^Concluídos/).textContent).toContain('2 itens');
});

test('item em espera que outra pessoa exclui só aparece em Excluídos quando a linha sai', () => {
  abrir();
  fireEvent.click(grupo(/^Excluídos/));
  tocar(baixar('Coco'));
  passar();
  act(() => { mudarItem('Coco', () => ({ excluidoEm: hora('2026-12-22T12:00:00Z') })); publicar(); });
  expect(screen.getByRole('listitem', { name: 'Coco' }).hasAttribute('inert')).toBe(true); // só uma
  passar(1000);
  expect(linha('Coco').getByRole('button', { name: 'Recuperar Coco' })).toBeTruthy();
});

test('baixa recusada durante a espera: a linha volta ao normal', () => {
  abrir();
  tocar(baixar('Chocolate'));
  const antes = (banco.itens as Item[]).find((i) => i.id === 'Chocolate')!;
  passar();
  act(() => { mudarItem('Chocolate', () => antes); publicar(); });
  expect(screen.getByRole('listitem', { name: 'Chocolate' }).hasAttribute('inert')).toBe(false);
});

test('sair da tela durante a espera não perde a baixa nem deixa relógio solto', () => {
  const { unmount } = abrir();
  tocar(baixar('Chocolate'));
  passar();
  unmount();
  expect(gravou()).toEqual(['baixa Chocolate']);
  expect(vi.getTimerCount()).toBe(0);
});

test('com o dedo, o foco vai ao item seguinte sem rolar a página; pelo teclado, a página acompanha', () => {
  abrir();
  const focou = vi.spyOn(HTMLElement.prototype, 'focus');
  fireEvent.click(baixar('Chocolate'), { detail: 1, clientX: 340, clientY: 100 });
  // O jsdom não tira o foco de uma linha `inert`; aqui ele está nela por causa do toque.
  baixar('Coco').focus();
  focou.mockClear();
  fireEvent.click(baixar('Coco'), { detail: 1, clientX: 340, clientY: 162 });
  expect(focou.mock.calls).toEqual([[{ preventScroll: true }]]);
  baixar('Limão').focus();
  focou.mockClear();
  fireEvent.click(baixar('Limão'), { detail: 0 });
  expect(focou.mock.calls).toEqual([[{ preventScroll: false }]]);
});

// ---------- Segundo toque quando uma folha abre, troca ou fecha ----------

{
  const botao = (nome: string | RegExp) => screen.getByRole('button', { name: nome });
  const editor = () => { tocar(falta('Chocolate')); tocar(botao('Editar item')); };
  const mudar = () => fireEvent.change(screen.getByLabelText('Quantidade'), { target: { value: '7' } });
  const mudado = () => { editor(); mudar(); };
  const titulo = () => document.querySelector('dialog[open] h2')?.textContent;
  // Como chegar, o que se toca, o que aparece, e o que o segundo toque acertaria ali.
  const trocas: [string, () => void, () => HTMLElement, string, string][] = [
    ['nome → baixa', () => {}, () => falta('Chocolate'), 'Baixa de Chocolate', 'Editar item'],
    ['foto → histórico', () => {}, () => linha('Chocolate').getByRole('button', { name: /Ver histórico$/ }), 'Histórico de Chocolate', 'Fechar'],
    ['+ → novo item', () => {}, () => botao('Novo item'), 'Novo item', 'Fechar'],
    ['Editar item → editor', () => tocar(falta('Chocolate')), () => botao('Editar item'), 'Editar item', 'Excluir item'],
    ['Editar, em Concluídos → editor', () => fireEvent.click(grupo(/^Concluídos/)), () => linha('Abacaxi').getByRole('button', { name: /Editar$/ }), 'Editar item', 'Excluir item'],
    ['Fechar → pergunta', mudado, () => botao('Fechar'), 'Descartar o que você mudou?', 'Descartar'],
    ['Excluir item → pergunta', mudado, () => botao('Excluir item'), 'Descartar o que você mudou?', 'Descartar e excluir'],
    ['Continuar editando → editor', () => { mudado(); tocar(botao('Fechar')); }, () => botao('Continuar editando'), 'Editar item', 'Salvar'],
  ];
  // Um teste por troca: juntos, são 24 telas montadas e buscas por papel, e numa máquina ocupada passavam do limite de 5 s.
  test.each(trocas)('o segundo toque não faz nada na folha que acabou de aparecer; longe dali ou pelo teclado, faz: %s', (_, chegar, tocado, aparece, embaixo) => {
    const itens = banco.itens;
    for (const [como, detail, y] of [['longe', 1, 800], ['teclado', 0, 0], ['depois', 1, 700]] as const) {
      passar(); // o que a volta anterior gravou já chegou
      banco.itens = itens;
      abrir();
      chegar();
      passar(500);
      banco.gravou = [];
      tocar(tocado(), 1, 700);
      expect(titulo()).toBe(aparece);
      passar(180);
      tocar(botao(embaixo), 1, 710);
      expect([titulo(), gravou()]).toEqual([aparece, []]);
      if (como === 'depois') passar(320);
      tocar(botao(embaixo), detail, y);
      expect(titulo(), como).not.toBe(aparece);
      cleanup();
    }
  });
}

test('o segundo toque em qualquer botão que fecha a folha não faz nada no que estava atrás; em outro ponto, faz', () => {
  const editor = () => { tocar(falta('Chocolate')); tocar(screen.getByRole('button', { name: 'Editar item' })); };
  const mudado = () => { editor(); fireEvent.change(screen.getByLabelText('Quantidade'), { target: { value: '7' } }); };
  const jeitos: [string, () => void][] = [
    ['Dar baixa de 4', () => { tocar(falta('Chocolate')); fireEvent.change(screen.getByRole('textbox', { name: /Quanto/ }), { target: { value: '4' } }); }], ['Fechar', () => tocar(falta('Chocolate'))], ['Salvar', mudado], ['Excluir item', editor],
    ['Descartar', () => { mudado(); tocar(screen.getByRole('button', { name: 'Fechar' })); }],
    ['Incluir item', () => { tocar(screen.getByRole('button', { name: 'Novo item' })); fireEvent.change(screen.getByLabelText('Produto'), { target: { value: 'Uva' } }); }],
  ];
  const itens = banco.itens;
  for (const [nome, chegar] of jeitos) {
    passar(); // o que a volta anterior gravou já chegou
    banco.itens = itens;
    abrir();
    chegar();
    banco.gravou = [];
    tocar(screen.getByRole('button', { name: nome }), 1, 700);
    const depois = gravou().length;
    passar(300);
    tocar(baixar('Flocos'), 1, 710);
    expect(gravou(), nome).toHaveLength(depois);
    tocar(baixar('Creme'), 1, 500);
    expect(gravou(), nome).toHaveLength(depois + 1);
    passar(200);
    tocar(baixar('Flocos'), 1, 710);
    expect(gravou(), nome).toHaveLength(depois + 2);
    cleanup();
  }
});

test.each(['Esc', 'Voltar do aparelho'])('folha que muda pelo %s logo depois de um toque não impede o toque seguinte', (como) => {
  const sair = () => { // o Voltar chega sem tecla
    if (como === 'Esc') fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
  };
  abrir();
  tocar(screen.getByRole('button', { name: 'Novo item' }));
  passar(500);
  fireEvent.change(screen.getByLabelText('Produto'), { target: { value: 'Uva' } });
  tocar(screen.getByLabelText('Produto'), 1, 700); // não muda a folha
  if (como !== 'Esc') passar(50);
  sair();
  tocar(screen.getByRole('button', { name: 'Descartar' }), 1, 710);
  expect(screen.queryByRole('dialog')).toBeNull();
  passar(500);
  tocar(falta('Chocolate'), 1, 700); // abre a folha
  sair();
  tocar(falta('Flocos'), 1, 710);
  expect(screen.getByRole('dialog', { name: 'Baixa de Flocos' })).toBeTruthy();
});

test('tocar fora fecha a folha, e o segundo toque não chega à lista; pelo teclado, vale na hora', () => {
  abrir();
  tocar(falta('Chocolate'));
  const janela = screen.getByRole('dialog');
  fireEvent.pointerDown(janela);
  fireEvent.click(janela, { detail: 1, clientX: 340, clientY: 40 });
  fireEvent.pointerUp(janela);
  tocar(baixar('Flocos'), 1, 40);
  expect(gravou()).toEqual([]);
  tocar(baixar('Flocos'), 0);
  expect(gravou()).toEqual(['baixa Flocos']);
});

test('toque duplo em "Excluir item" não cai no "Desfazer" do aviso; nem o do ✓', () => {
  abrir();
  tocar(falta('Chocolate'));
  tocar(screen.getByRole('button', { name: 'Editar item' }));
  tocar(screen.getByRole('button', { name: 'Excluir item' }), 1, 700);
  passar(200);
  tocar(desfazer(), 1, 700);
  expect(gravou()).toEqual(['exclusao Chocolate']);
  passar(500);
  tocar(baixar('Flocos'), 1, 700);
  passar(200);
  tocar(desfazer(), 1, 700);
  expect(gravou()).toEqual(['exclusao Chocolate', 'baixa Flocos']);
  passar(300);
  tocar(desfazer(), 1, 700);
  expect(gravou()).toEqual(['exclusao Chocolate', 'baixa Flocos', 'estorno Flocos']);
});

// ---------- Voltas e botões desligados ----------

test('dois toques em Recuperar não recuperam o item de baixo', () => {
  for (const nome of ['Coco', 'Morango']) mudarItem(nome, () => ({ excluidoEm: hora('2026-12-22T12:00:00Z') }));
  abrir();
  fireEvent.click(grupo(/^Excluídos/));
  tocar(screen.getByRole('button', { name: 'Recuperar Coco' }));
  passar();
  tocar(screen.getByRole('button', { name: 'Recuperar Morango' }));
  expect(gravou()).toEqual(['recuperacao Coco']);
});

test('baixa e estorno que chegam no mesmo desenho: o ✓ volta a valer', () => {
  abrir();
  tocar(baixar('Chocolate'));
  act(() => {
    vi.clearAllTimers();
    mudarItem('Chocolate', (i) => ({ ultimo: { ...i.ultimo, id: 'estorno_r', tipo: 'estorno' } }));
    publicar();
  });
  expect(baixar('Chocolate').getAttribute('aria-disabled')).toBe('false');
});

test('com o [+] gravado junto, o ✓ só volta a valer quando a baixa aparece, não quando o pedido aparece', () => {
  abrir();
  tocar(mais('Chocolate'));
  tocar(baixar('Chocolate'));
  act(() => {
    vi.clearAllTimers();
    mudarItem('Chocolate', (i) => ({ pedida: 7000, ultimo: { ...i.ultimo, id: `r${registros - 1}`, tipo: 'edicao' } }));
    publicar();
  });
  expect(baixar('Chocolate').getAttribute('aria-disabled')).toBe('true');
});

test('dois toques em Restaurar não restauram o item de baixo', () => {
  abrir();
  fireEvent.click(grupo(/^Concluídos/));
  tocar(screen.getByRole('button', { name: 'Restaurar Abacaxi' }));
  passar();
  tocar(screen.getByRole('button', { name: 'Restaurar Maracujá' }));
  expect(gravou()).toEqual(['restauracao Abacaxi']);
});

// ---------- [−] e [+] ----------

test('toques seguidos viram uma gravação, 800 ms depois do último, e o número nunca volta para trás', () => {
  abrir();
  for (const [toques, visto] of [[1, '3'], [2, '4'], [3, '5']] as const) {
    tocar(mais('Morango'));
    expect(numero('Morango'), `toque ${toques}`).toBe(visto);
    passar(700);
  }
  expect(banco.gravou).toEqual([]);
  passar(100);
  expect(banco.gravou).toEqual([['edicao', 'Morango', 3000]]);
  expect(numero('Morango')).toBe('5'); // gravado, mas a tela ainda não recebeu
  tocar(mais('Morango')); // e a pessoa continua tocando
  expect(numero('Morango')).toBe('6');
  passar();
  expect(numero('Morango')).toBe('6');
  passar(800);
  passar();
  expect(banco.gravou).toEqual([['edicao', 'Morango', 3000], ['edicao', 'Morango', 1000]]);
  expect(numero('Morango')).toBe('6');
});

test('outra pessoa restaura o item: o aviso com Desfazer sai da tela', () => {
  abrir();
  tocar(baixar('Chocolate'));
  passar();
  act(() => { mudarItem('Chocolate', (i) => ({ baixada: 0, ultimo: { ...i.ultimo, id: 'z', tipo: 'restauracao' } })); publicar(); });
  expect(aviso()).toBe('');
});

test('restaurado por outra pessoa e baixado de novo por uma terceira: o aviso antigo não volta', () => {
  abrir();
  tocar(baixar('Chocolate'));
  passar();
  act(() => { mudarItem('Chocolate', (i) => ({ baixada: 0, ultimo: { ...i.ultimo, id: 'z', tipo: 'restauracao' } })); publicar(); });
  act(() => { mudarItem('Chocolate', (i) => ({ baixada: 6000, ultimo: { ...i.ultimo, id: 'c', tipo: 'baixa', uid: 'C' } })); publicar(); });
  expect(aviso()).toBe('');
});

test('baixa logo depois de restaurar: o aviso dela fica', () => {
  mudarItem('Chocolate', (i) => ({ baixada: 0, ultimo: { ...i.ultimo, id: 'z', tipo: 'restauracao' } }));
  abrir();
  tocar(mais('Chocolate'));
  tocar(baixar('Chocolate'));
  passar();
  expect(aviso()).toContain('Chocolate concluído');
});

test('Desfazer parte do item como está agora, não de como era no aviso', () => {
  abrir();
  for (let i = 0; i < 3; i++) tocar(menos('Limão'));
  passar(800);
  passar();
  act(() => { mudarItem('Limão', () => ({ pedida: 4000 })); publicar(); });
  tocar(desfazer());
  expect(banco.recebeu.at(-1)).toMatchObject({ id: 'Limão', pedida: 4000 });
});

test('desfazer a baixa pelo histórico tira o aviso dela', () => {
  abrir();
  tocar(baixar('Morango'));
  assentar();
  banco.historico = { registros: [historico({ id: `r${registros}`, uid: 'A', quantidade: 2000 })] };
  fireEvent.click(grupo(/^Concluídos/));
  fireEvent.click(linha('Morango').getByRole('button', { name: /Ver histórico$/ }));
  fireEvent.click(screen.getByRole('button', { name: /^Desfazer: / }));
  passar();
  expect(gravou()).toEqual(['baixa Morango', 'estorno Morango']);
  expect(aviso()).toBe('');
});

test('restaurar o item que [−] concluiu tira o aviso, que somaria de novo ao pedido', () => {
  abrir();
  for (let i = 0; i < 3; i++) tocar(menos('Limão'));
  passar(800);
  assentar();
  fireEvent.click(grupo(/^Concluídos/));
  tocar(screen.getByRole('button', { name: 'Restaurar Limão' }), 0);
  passar();
  expect(gravou()).toEqual(['edicao Limão', 'restauracao Limão']);
  expect(aviso()).toBe('');
});

test('fechar a página grava na hora', () => {
  abrir();
  tocar(mais('Morango'));
  act(() => { window.dispatchEvent(new Event('pagehide')); });
  expect(banco.gravou).toEqual([['edicao', 'Morango', 1000]]);
  passar();
  expect(vi.getTimerCount()).toBe(0); // o relógio dos 800 ms não fica para trás
});

test('gravar outra vez antes de a tela mostrar a primeira parte do pedido já gravado', () => {
  abrir();
  const esconder = () => act(() => { window.dispatchEvent(new Event('pagehide')); });
  tocar(mais('Morango'));
  esconder();
  tocar(mais('Morango'));
  esconder();
  expect((banco.recebeu as Item[]).map((i) => i.pedida)).toEqual([2000, 3000]);
});

test('abrir a folha de baixa, o histórico ou o editor grava antes o que foi tocado em [−] e [+]', () => {
  abrir();
  tocar(mais('Morango'));
  tocar(falta('Morango'));
  expect(banco.gravou).toEqual([['edicao', 'Morango', 1000]]);
  cleanup();
  banco.gravou = [];
  abrir();
  tocar(mais('Creme'));
  fireEvent.click(linha('Creme').getByRole('button', { name: /Ver histórico$/ }));
  expect(banco.gravou).toEqual([['edicao', 'Creme', 1000]]);
  cleanup();
  banco.gravou = [];
  abrir();
  tocar(mais('Coco'));
  act(() => { mudarItem('Coco', (i) => ({ baixada: i.pedida })); publicar(); }); // outra pessoa concluiu
  fireEvent.click(grupo(/^Concluídos/));
  fireEvent.click(linha('Coco').getByRole('button', { name: /Editar$/ }));
  expect(banco.gravou).toEqual([['edicao', 'Coco', 1000]]);
});

test('item que some por um instante com toques por gravar: grava quando ele volta', () => {
  abrir();
  tocar(mais('Morango'));
  const guardados = banco.itens;
  act(() => { banco.itens = []; publicar(); });
  passar(900);
  expect(banco.gravou).toEqual([]);
  act(() => { banco.itens = guardados; publicar(); });
  expect(numero('Morango')).toBe('3');
  passar(800);
  expect(banco.gravou).toEqual([['edicao', 'Morango', 1000]]);
});

test('item que some duas vezes: a espera da segunda conta do começo', () => {
  abrir();
  const guardados = banco.itens;
  for (let vez = 1; vez <= 2; vez++) {
    tocar(mais('Morango'));
    act(() => { banco.itens = []; publicar(); });
    for (let i = 0; i < 4; i++) passar(800);
    act(() => { banco.itens = guardados; publicar(); });
    passar(800);
    expect(banco.gravou).toHaveLength(vez);
  }
});

test('item que some de vez: o app desiste dos toques e não grava neles mais tarde', () => {
  abrir();
  tocar(mais('Morango'));
  const guardados = banco.itens;
  act(() => { banco.itens = []; publicar(); });
  for (let i = 0; i < 10; i++) passar(800);
  act(() => { banco.itens = guardados; publicar(); });
  passar(5000);
  expect(numero('Morango')).toBe('2');
  expect(banco.gravou).toEqual([]);
});

test('com Excluídos aberto, os toques por gravar em um item que outra pessoa excluiu se perdem', () => {
  abrir();
  fireEvent.click(grupo(/^Excluídos/));
  tocar(mais('Morango'));
  act(() => { mudarItem('Morango', () => ({ excluidoEm: hora('2026-12-22T12:00:00Z') })); publicar(); });
  expect(linha('Morango').getByRole('button', { name: 'Recuperar Morango' })).toBeTruthy();
  passar(5000);
  expect(banco.gravou).toEqual([]);
});

test('[+] e [−] que se anulam não gravam nada', () => {
  abrir();
  tocar(mais('Morango'));
  tocar(menos('Morango'));
  passar(1000);
  expect(banco.gravou).toEqual([]);
});

test('outra pessoa muda o pedido entre o toque e a gravação: os dois valem', () => {
  abrir();
  tocar(mais('Morango'));
  act(() => { mudarItem('Morango', () => ({ pedida: 10_000 })); publicar(); });
  expect(numero('Morango')).toBe('11');
  passar(800);
  passar();
  expect(banco.gravou).toEqual([['edicao', 'Morango', 1000]]);
  expect(numero('Morango')).toBe('11');
});

test('outra pessoa diminui o pedido: o que falta gravar não passa do mínimo', () => {
  abrir();
  tocar(menos('Chocolate'));
  tocar(menos('Chocolate'));
  act(() => { mudarItem('Chocolate', () => ({ pedida: 2000, baixada: 0 })); publicar(); });
  expect(numero('Chocolate')).toBe('1');
  passar(800);
  expect(banco.gravou).toEqual([['edicao', 'Chocolate', -1000]]);
});

test('esconder o app ou sair da tela grava na hora', () => {
  const { unmount } = abrir();
  tocar(mais('Morango'));
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(banco.gravou).toEqual([['edicao', 'Morango', 1000]]);
  passar();
  tocar(mais('Creme'));
  unmount();
  expect(banco.gravou.at(-1)).toEqual(['edicao', 'Creme', 1000]);
  vi.advanceTimersByTime(2000);
  expect(banco.gravou).toHaveLength(2);
});

test('baixa com toques por gravar: grava o pedido antes, dá baixa no total novo, e desfazer estorna só a baixa', () => {
  abrir();
  tocar(mais('Morango'));
  tocar(baixar('Morango'));
  passar();
  expect(banco.gravou.map((g) => g.slice(0, 3))).toEqual([['edicao', 'Morango', 1000], ['baixa', 'Morango', 3000]]);
  passar(1000);
  expect(banco.gravou).toHaveLength(2);
  tocar(desfazer());
  passar();
  expect(falta('Morango').getAttribute('aria-label')).toContain('faltam 3.');
});

test('item que some com toques por gravar: não grava nele', () => {
  abrir();
  tocar(mais('Morango'));
  act(() => { mudarItem('Morango', () => ({ excluidoEm: hora('2026-12-22T12:00:00Z') })); publicar(); });
  passar(1000);
  expect(banco.gravou).toEqual([]);
});

// ---------- Baixa em parte ----------

test('baixa em parte: avisa, e desfazer estorna aquela baixa', () => {
  abrir({ papel: 'baixa' });
  tocar(falta('Chocolate'));
  fireEvent.change(screen.getByRole('textbox', { name: /Quanto/ }), { target: { value: '3' } });
  expect(screen.getByText('Vai faltar 1')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Dar baixa de 3' }));
  passar();
  expect(aviso()).toContain('Baixa de 3 em Chocolate');
  tocar(desfazer());
  passar();
  expect(gravou()).toEqual(['baixa Chocolate', 'estorno Chocolate']);
  expect(aviso()).toBe('');
});

test('a folha acompanha a outra pessoa: a conta usa o que falta agora', () => {
  abrir();
  tocar(falta('Chocolate'));
  act(() => { mudarItem('Chocolate', () => ({ baixada: 5000 })); publicar(); });
  expect(screen.getByRole('dialog').textContent).toContain('Falta 1 de 6');
});

// ---------- Itens: criar, editar, excluir ----------

const campo = (nome: string) => screen.getByLabelText<HTMLInputElement>(nome);
const escrever = (nome: string, value: string) => fireEvent.change(campo(nome), { target: { value } });
const botao = (nome: string) => screen.getByRole('button', { name: nome });

test('incluir item: exige o nome, recusa quantidade inválida e grava o que foi preenchido', () => {
  abrir();
  fireEvent.click(botao('Novo item'));
  fireEvent.click(botao('Incluir item'));
  expect(screen.getByText('Preencha Produto: é o nome do item.')).toBeTruthy();
  escrever('Produto', ' \u200B'); // nada que se veja
  fireEvent.click(botao('Incluir item'));
  expect(screen.getByText('Preencha Produto: é o nome do item.')).toBeTruthy();
  expect(banco.gravou).toEqual([]);
  escrever('Produto', ' Uva ');
  escrever('Quantidade', 'abc');
  fireEvent.click(botao('Incluir item'));
  expect(screen.getByText('Digite um número, como 2 ou 2,5.')).toBeTruthy();
  expect(banco.gravou).toEqual([]);
  escrever('Quantidade', '2,5');
  fireEvent.click(botao('caixa B'));
  fireEvent.click(botao('Incluir item'));
  expect(banco.gravou).toEqual([['criacao', { valores: { produto: 'Uva' }, pedida: 2500, unidade: 'caixa B', dataPedido: '2026-12-23' }]]);
  // A folha continua aberta para o próximo, com a mesma unidade.
  expect(within(screen.getByRole('dialog')).getByRole('status').textContent).toBe('Uva entrou na lista');
  expect([campo('Produto').value, campo('Quantidade').value]).toEqual(['', '1']);
  expect(botao('caixa B').getAttribute('aria-pressed')).toBe('true');
  expect(document.activeElement).toBe(campo('Produto'));
  fireEvent.click(botao('Fechar')); // nada por salvar: fecha sem perguntar
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('tipo e subtipo são criados ali mesmo, por quem edita e sem opção nenhuma na lista, e ficam para o próximo item', () => {
  banco.itens = [];
  abrir();
  fireEvent.click(botao('Novo item'));
  expect(document.activeElement).toBe(campo('Novo em Tipo'));
  escrever('Novo em Tipo', ' Picolé ');
  fireEvent.keyDown(campo('Novo em Tipo'), { key: 'Enter' });
  expect(botao('Picolé').getAttribute('aria-pressed')).toBe('true');
  escrever('Novo em Subtipo', 'Skimos');
  fireEvent.blur(campo('Novo em Subtipo')); // foi direto para o nome, sem tocar em "Criar"
  escrever('Produto', 'Coco');
  fireEvent.click(botao('Incluir item'));
  escrever('Produto', 'Uva');
  passar(600);
  fireEvent.click(botao('Incluir item'));
  expect(banco.gravou.map((g) => (g[1] as Item).valores)).toEqual([{ tipo: 'Picolé', subtipo: 'Skimos', produto: 'Coco' }, { tipo: 'Picolé', subtipo: 'Skimos', produto: 'Uva' }]);
  expect(within(screen.getByRole('dialog')).getByRole('status').textContent).toBe('Uva entrou na lista (2 até agora)');
});

test('quem organiza guarda também na lista a opção que criou; a que já existe não se repete', () => {
  abrir({ papel: 'organizador' });
  fireEvent.click(botao('Novo item'));
  fireEvent.click(botao('Criar em Tipo'));
  escrever('Novo em Tipo', 'picole'); // já existe, escrito de outro jeito
  fireEvent.click(botao('Criar em Tipo'));
  expect(botao('Picolé').getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(botao('Criar em Tipo'));
  escrever('Novo em Tipo', 'Açaí');
  fireEvent.click(botao('Criar em Tipo'));
  escrever('Produto', 'Puro');
  fireEvent.click(botao('Incluir item'));
  expect(banco.gravou.map((g) => g[0])).toEqual(['campos', 'criacao']);
  expect(banco.gravou[0]).toEqual(['campos', 'l1', [['tipo', ['Açaí']]]]);
});

test('"Incluir em" no fim do grupo já começa com o tipo dele, e fechar sem escrever não pergunta nada', () => {
  abrir();
  fireEvent.click(screen.getAllByRole('button', { name: /^Incluir em/ })[0]!);
  expect(botao('Picolé').getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(botao('Fechar'));
  expect(screen.queryByRole('dialog')).toBeNull();
  cleanup();
  abrir({ papel: 'baixa' });
  expect(screen.queryByRole('button', { name: /^Incluir em/ })).toBeNull();
});

test('campo com valor que já vem e campo obrigatório: o item nasce preenchido, e sem o obrigatório não entra', () => {
  const l = { ...PEDIDO, campos: PEDIDO.campos.map((c) => (c.id === 'tipo' ? { ...c, padrao: 'Picolé' } : c.id === 'subtipo' ? { ...c, obrigatorio: true } : c)) };
  abrir({ l });
  fireEvent.click(botao('Novo item'));
  expect(botao('Picolé').getAttribute('aria-pressed')).toBe('true');
  fireEvent.change(screen.getByLabelText('Produto'), { target: { value: 'Uva' } });
  const gravou = banco.gravou.length;
  fireEvent.click(botao('Incluir item'));
  expect(banco.gravou.length).toBe(gravou);
  const falta = screen.getByRole('group', { name: 'Subtipo (obrigatório)' });
  expect(within(falta).getByRole('alert').textContent).toBe('Preencha Subtipo.');
  expect(falta.contains(document.activeElement)).toBe(true);
});

test('toque duplo em "Incluir item" inclui um só; [−] e [+] mudam a quantidade e não passam de 1', () => {
  abrir();
  fireEvent.click(botao('Novo item'));
  escrever('Produto', 'Uva');
  fireEvent.click(botao('Mais um'));
  fireEvent.click(botao('Mais um'));
  fireEvent.click(botao('Menos um'));
  expect(campo('Quantidade').value).toBe('2');
  passar(600);
  tocar(botao('Incluir item'), 1, 700);
  fireEvent.click(botao('Menos um'));
  expect(campo('Quantidade').value).toBe('1');
  tocar(botao('Incluir item'), 2, 700);
  expect(banco.gravou).toHaveLength(1);
  expect(screen.queryByText(/^Preencha Produto/)).toBeNull();
});

const abrirEditor = (nome: string) => { fireEvent.click(falta(nome)); fireEvent.click(botao('Editar item')); };

test('editar leva só o que a pessoa mudou, mesmo se outra mudar o resto com a folha aberta', () => {
  abrir();
  abrirEditor('Chocolate');
  act(() => { mudarItem('Chocolate', (i) => ({ unidade: 'caixa B', valores: { ...i.valores, produto: 'Chocolate branco' } })); publicar(); });
  expect(campo('Produto').value).toBe('Chocolate branco');
  escrever('Quantidade', '7');
  fireEvent.click(botao('Salvar'));
  expect(banco.gravou).toEqual([['edicao', 'Chocolate', { pedida: 7000 }]]);
});

test('fechar com mudança pergunta antes; sem mudança, só fecha', () => {
  abrir();
  abrirEditor('Chocolate');
  fireEvent.click(botao('Fechar'));
  expect(screen.queryByRole('dialog')).toBeNull();
  abrirEditor('Chocolate');
  escrever('Quantidade', '7');
  fireEvent.click(botao('Fechar'));
  fireEvent.click(botao('Continuar editando'));
  expect(campo('Quantidade').value).toBe('7');
  fireEvent.click(botao('Fechar'));
  fireEvent.click(botao('Descartar'));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(banco.gravou).toEqual([]);
});

test('a pergunta antes de descartar não puxa o foco de volta quando a lista muda', () => {
  abrir();
  abrirEditor('Chocolate');
  escrever('Quantidade', '7');
  fireEvent.click(botao('Fechar'));
  expect(document.activeElement).toBe(botao('Continuar editando'));
  botao('Descartar').focus();
  act(() => { mudarItem('Coco', () => ({ pedida: 9000 })); publicar(); });
  expect(document.activeElement).toBe(botao('Descartar'));
});

test('a lista some por uma falha e volta: o que a pessoa digitou continua lá', () => {
  abrir();
  abrirEditor('Chocolate');
  escrever('Quantidade', '7');
  const guardadas = banco.listas;
  act(() => { banco.listas = []; publicar(); });
  expect(screen.queryByRole('listitem')).toBeNull();
  act(() => { banco.listas = guardadas; publicar(); });
  expect(campo('Quantidade').value).toBe('7');
});

test('diminuir o pedido no editor até o que já saiu conclui o item, e desfazer devolve a diferença', () => {
  abrir();
  abrirEditor('Limão');
  escrever('Quantidade', '5');
  fireEvent.click(botao('Salvar'));
  passar();
  expect(aviso()).toContain('Limão concluído');
  tocar(desfazer());
  passar();
  expect(banco.gravou.at(-1)).toEqual(['edicao', 'Limão', 3000]);
});

test('excluir oferece desfazer, que recupera o item', () => {
  abrir();
  abrirEditor('Morango');
  fireEvent.click(botao('Excluir item'));
  passar();
  expect(aviso()).toContain('Morango excluído');
  expect(screen.queryByRole('listitem', { name: 'Morango' })).toBeNull();
  tocar(desfazer());
  passar();
  expect(gravou()).toEqual(['exclusao Morango', 'recuperacao Morango']);
  expect(falta('Morango')).toBeTruthy();
});

const TUDO: Campo[] = [
  { id: 'nome', nome: 'Serviço', tipo: 'texto' }, { id: 'n', nome: 'Código', tipo: 'numero' }, { id: 'e', nome: 'Local', tipo: 'escolha', opcoes: ['Loja'] },
  { id: 'd', nome: 'Entrega', tipo: 'data' }, { id: 'p', nome: 'Responsável', tipo: 'pessoa' }, { id: 'm', nome: 'Urgente', tipo: 'marcacao' },
];
test('cada tipo de campo grava o valor certo, e número inválido nunca vira zero', () => {
  banco.itens = [];
  abrir({ l: { ...PEDIDO, campos: TUDO, agrupamento: [], temQuantidade: false } });
  fireEvent.click(botao('Novo item'));
  expect(screen.queryByLabelText('Quantidade')).toBeNull();
  escrever('Serviço', 'Trocar lâmpada');
  escrever('Código', '1,2,3');
  fireEvent.click(botao('Incluir item'));
  expect(screen.getByText('Digite um número, como 2 ou 2,5.')).toBeTruthy();
  escrever('Código', '0');
  fireEvent.click(botao('Loja'));
  escrever('Entrega', '2027-01-12');
  escrever('Responsável', 'C');
  escrever('Urgente', 'nao');
  fireEvent.click(botao('Incluir item'));
  expect(banco.gravou).toEqual([['criacao', {
    valores: { nome: 'Trocar lâmpada', n: 0, e: 'Loja', d: '2027-01-12', p: 'C', m: false }, pedida: 1000, unidade: '', dataPedido: '2026-12-23',
  }]]);
});

const PUXA = { ...PEDIDO, campos: [{ id: 'r', nome: 'Produto', tipo: 'referencia' as const, listaRef: 'l2', listaRefNome: 'Produtos' }], agrupamento: [], referencias: ['l2'] };
const PRODUTOS = lista({ id: 'l2', nome: 'Produtos', campos: [{ id: 's', nome: 'Sabor', tipo: 'texto' }] });
const produto = (id: string, s: string, mais: Partial<Item> = {}) => item({ id, valores: { s }, ...mais });

test('produto excluído ainda dá nome ao pedido antigo, mas não é oferecido ao incluir', () => {
  banco.itens = [item({ id: 'a', valores: { r: 'p2' }, pedida: 2000 })];
  banco.extra = {
    listasRef: new Map([['l2', PRODUTOS]]),
    refs: new Map([['l2', new Map([['p1', produto('p1', 'Uva')], ['p2', produto('p2', 'Manga', { excluidoEm: hora('2026-12-22T12:00:00Z') })]])]]),
  };
  abrir({ l: PUXA });
  expect(falta('Manga')).toBeTruthy();
  fireEvent.click(botao('Novo item'));
  expect([...campo('Produto').querySelectorAll('option')].map((o) => o.textContent)).toEqual(['Escolha…', 'Uva']);
});

test('sem acesso à lista puxada: o item aparece sem nome, e a tela explica por quê', () => {
  banco.itens = [item({ id: 'a', valores: { r: 'p2' }, pedida: 2000 })];
  banco.extra = { semAcesso: new Set(['l2']) };
  abrir({ l: { ...PUXA, referencias: [] } });
  expect(falta('Sem nome')).toBeTruthy();
  expect(screen.getByText(/^Sem acesso à lista Produtos/)).toBeTruthy();
  expect(document.body.textContent).not.toContain('p2');
});

// ---------- Papéis, buscas e situações ----------

test('leitor só lê', () => {
  abrir({ papel: 'leitor' });
  fireEvent.click(grupo(/^Concluídos/));
  const nomes = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent!);
  expect(nomes.filter((n) => !/Ver histórico$|^(Voltar|Filtrar e organizar)$|^(Picolé|Sorvete|Sem Subtipo|Concluídos)/.test(n))).toEqual([]);
});

test('só quem organiza vê o caminho para os campos', () => {
  abrir({ papel: 'organizador' });
  abrirMenu();
  expect(screen.getByRole('link', { name: 'Editar campos' }).getAttribute('href')).toBe('/lista/l1/campos');
  cleanup();
  abrir();
  expect(screen.queryByRole('button', { name: 'Opções da lista' })).toBeNull();
});

test('excluídos e histórico só são buscados quando a pessoa abre', () => {
  mudarItem('Morango', () => ({ excluidoEm: hora('2026-12-22T12:00:00Z') }));
  abrir();
  expect(new Set(banco.pediuExcluidos)).toEqual(new Set([false]));
  expect(banco.pediuHistorico).toEqual([]);
  fireEvent.click(grupo(/^Excluídos/));
  expect(banco.pediuExcluidos.at(-1)).toBe(true);
  tocar(screen.getByRole('button', { name: 'Recuperar Morango' }));
  passar();
  expect(gravou()).toEqual(['recuperacao Morango']);
  fireEvent.click(linha('Chocolate').getByRole('button', { name: /Ver histórico$/ }));
  expect(banco.pediuHistorico.at(-1)).toBe('Chocolate');
});

test('histórico: conta quem fez o quê, e "baixa" desfaz só a própria', () => {
  banco.historico = { registros: [
    historico({ id: 'h4', tipo: 'edicao', uid: 'B', mudancas: { tipo: { de: 'Picolé', para: 'Massa' } } }),
    historico({ id: 'h3', uid: 'A', quantidade: 2000 }), historico({ id: 'h2', uid: 'B', quantidade: 1000 }), historico({ id: 'h1', tipo: 'criacao', uid: 'B' }),
  ] };
  abrir({ papel: 'baixa' });
  fireEvent.click(linha('Chocolate').getByRole('button', { name: /Ver histórico$/ }));
  const folha = within(screen.getByRole('dialog', { name: 'Histórico de Chocolate' }));
  const linhas = folha.getAllByRole('listitem').map((l) => l.textContent!);
  ['Bia Nogueira mudou Tipo de Picolé para Massa', 'Ana deu baixa de 2', 'Bia Nogueira deu baixa de 1', 'Bia Nogueira incluiu o item'].forEach((t, i) => expect(linhas[i]).toContain(t));
  expect(folha.getAllByRole('img').map((f) => f.getAttribute('aria-label'))).toEqual(['Bia Nogueira', 'Ana', 'Bia Nogueira', 'Bia Nogueira']);
  const botoes = folha.getAllByRole('button', { name: /^Desfazer/ });
  expect(botoes.map((b) => b.getAttribute('aria-label'))).toEqual(['Desfazer: Ana deu baixa de 2']);
  fireEvent.click(botoes[0]!);
  fireEvent.click(botoes[0]!);
  expect(banco.gravou).toEqual([['estorno', 'Chocolate', 'h3']]);
});

test('sem itens, explica como incluir o primeiro; quem não pode incluir não recebe essa instrução', () => {
  banco.itens = [];
  abrir();
  expect(screen.getByText(/Toque em Novo item/)).toBeTruthy();
  cleanup();
  abrir({ papel: 'baixa' });
  expect(screen.queryByText(/Toque em Novo item/)).toBeNull();
  expect(screen.getByText(/ainda não tem itens/)).toBeTruthy();
});

test('carregando, falha e falta de acesso são avisos diferentes de "sem itens"', () => {
  banco.itens = [];
  for (const [situacaoAgora, texto] of [['carregando', 'Carregando os itens…'], ['falhou', /Não foi possível carregar os itens/], ['negada', /não tem acesso aos itens/]] as const) {
    banco.extra = { situacao: situacaoAgora };
    abrir();
    expect(screen.getByText(texto)).toBeTruthy();
    expect(screen.queryByText(/ainda não tem itens/)).toBeNull();
    cleanup();
  }
});

test('enquanto os nomes não chegam, nada é desenhado sem nome; o "carregando" só dos concluídos não esconde os abertos', () => {
  banco.extra = { esperandoNomes: true, faltando: new Set(['l2']) };
  abrir();
  expect(screen.getByText('Carregando os itens…')).toBeTruthy();
  expect(screen.queryByRole('listitem')).toBeNull();
  expect(screen.queryByRole('button', { name: /^(Picolé|Sem|Concluídos|Excluídos)/ })).toBeNull();
  act(() => { banco.extra = { situacao: 'carregando' }; publicar(); });
  expect(falta('Chocolate')).toBeTruthy();
  expect(screen.queryByText('Carregando os itens…')).toBeNull();
});

test('"Tudo concluído." espera o servidor; sem internet, vale o que está no aparelho', () => {
  banco.itens = [linhaDe('Picolé', 'Uva', 1, 1)];
  banco.extra = { situacao: 'copia' };
  abrir();
  expect(screen.queryByText('Tudo concluído.')).toBeNull();
  expect(screen.getByText('Carregando os itens…')).toBeTruthy();
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  act(() => { window.dispatchEvent(new Event('offline')); });
  expect(screen.getByText('Tudo concluído.')).toBeTruthy();
});

test('tudo concluído: a tela diz quando a lista concluiu, só se o servidor já contou todos', () => {
  const data = hora('2026-12-20T15:00:00Z');
  const concluida = { ...PEDIDO, concluidaEm: data };
  const uva = { ...linhaDe('Picolé', 'Uva', 1, 1), concluidoEm: data };
  const diz = () => screen.queryByText(/^Lista concluída em 20\/12/);
  banco.itens = [uva];
  abrir({ l: concluida });
  expect(diz()).toBeTruthy();
  cleanup();
  abrir(); // o servidor ainda não gravou
  expect(screen.getByText('Tudo concluído.')).toBeTruthy();
  expect(screen.queryByText(/^Lista concluída/)).toBeNull();
  cleanup();
  // A data é de antes: há um item aberto, ou um concluído que o servidor ainda não contou.
  for (const novo of [linhaDe('Picolé', 'Coco', 1), linhaDe('Picolé', 'Coco', 1, 1), { ...uva, id: 'Coco', restauradoEm: hora('2026-12-21T15:00:00Z') }]) {
    banco.itens = [uva, novo];
    abrir({ l: concluida });
    expect(screen.queryByText(/^Lista concluída/)).toBeNull();
    cleanup();
  }
});

test('grupo fechado que fica vazio e volta continua fechado', () => {
  abrir();
  fireEvent.click(grupo(/^Sorvete/));
  const guardados = banco.itens as Item[];
  act(() => { banco.itens = guardados.filter((i) => i.valores.tipo !== 'Sorvete'); publicar(); });
  expect(screen.queryByRole('button', { name: /^Sorvete/ })).toBeNull();
  act(() => { banco.itens = guardados; publicar(); });
  expect(grupo(/^Sorvete/).getAttribute('aria-expanded')).toBe('false');
});

test('lista que some: "Carregando" até o servidor confirmar, e só então "não tem mais acesso"; nenhum item fica na tela', () => {
  const texto = () => screen.getAllByRole('status').map((s) => s.textContent).join('');
  const chega = (novo: Partial<typeof banco>) => act(() => { Object.assign(banco, novo); publicar(); });
  abrir();
  chega({ listas: [], situacaoListas: { confirmado: false, falhou: false } });
  expect(texto()).toBe('Carregando a lista…');
  expect(document.body.textContent).not.toMatch(/Chocolate|Pedido Loja A/);
  chega({ situacaoListas: { confirmado: true, falhou: false } });
  expect(texto()).toBe('Você não tem mais acesso a esta lista.');
  chega({ situacaoListas: { confirmado: false, falhou: true } });
  expect(texto()).toBe('Você não tem mais acesso a esta lista.');
});

test('lista sem agrupamento não tem cabeçalho vazio', () => {
  abrir({ l: { ...PEDIDO, agrupamento: [] } });
  expect(screen.getAllByRole('heading').map((h) => h.textContent).filter((t) => !t?.trim())).toEqual([]);
  expect(falta('Chocolate')).toBeTruthy();
});

test('histórico: o segundo toque de um toque duplo em "Desfazer" não cai no "Desfazer" que desceu para ali', () => {
  const baixa = (id: string, minuto: number, quantidade: number) =>
    historico({ id, itemId: 'Chocolate', tipo: 'baixa', quantidade, uid: 'A', em: hora(`2026-12-22T12:0${minuto}:00Z`) });
  const [nova, velha] = [baixa('h2', 2, 1000), baixa('h1', 1, 2000)];
  banco.historico = { registros: [nova, velha] };
  abrir();
  fireEvent.click(linha('Chocolate').getByRole('button', { name: /Ver histórico$/ }));
  const folha = within(screen.getByRole('dialog', { name: 'Histórico de Chocolate' }));
  const botoes = () => folha.queryAllByRole('button', { name: /^Desfazer:/ });
  expect(botoes()).toHaveLength(2);
  tocar(botoes()[1]!, 1, 500);
  // O estorno entra no alto e empurra os outros: no ponto tocado fica o botão da baixa mais nova.
  banco.historico = { registros: [historico({ id: 'h3', itemId: 'Chocolate', tipo: 'estorno', alvo: 'h1', quantidade: 2000, uid: 'A' }), nova, velha] };
  passar();
  expect(botoes()).toHaveLength(1);
  tocar(botoes()[0]!, 2, 500);
  passar();
  expect(banco.gravou).toEqual([['estorno', 'Chocolate', 'h1']]);
  // Quem espera, toca longe dali ou usa o teclado desfaz a outra.
  tocar(botoes()[0]!, 1, 700);
  passar();
  expect(banco.gravou).toHaveLength(2);
});

// ---------- Compartilhar, duplicar e arquivar ----------

/** As ações ficam atrás do ⋯, que só aparece para quem pode alguma. */
function abrirMenu() { const b = screen.queryByRole('button', { name: 'Opções da lista' }); if (b) fireEvent.click(b); }
const acoes = () => (abrirMenu(), screen.queryAllByRole('list', { name: 'Ações da lista' }).flatMap((l) => within(l).getAllByRole('listitem')).map((l) => l.textContent));
const arquivarPorFora = (valor = true) => act(() => { banco.listas = (banco.listas as Lista[]).map((l) => ({ ...l, arquivada: valor })); publicar(); });
const MUDAM = /^(Baixa de tudo|Diminuir|Aumentar|Restaurar|Novo item|Incluir em|Desfazer|Excluídos|Recuperar)|Dar baixa em parte|Editar$/;
const queMudam = () => screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent!).filter((n) => MUDAM.test(n));

test('as ações da lista: cada um vê só o que pode', () => {
  const fabrica = { id: 's9', nome: 'Fábrica', ordem: 1, papeis: {}, criadores: ['A'], arquivado: false };
  const l = { ...PEDIDO, espacoId: 's9' };
  abrir({ papel: 'organizador', l });
  expect(acoes()).toEqual(['Compartilhar', 'Duplicar lista', 'Editar campos', 'Mudar nome da lista', 'Mudar de espaço', 'Arquivar lista']);
  cleanup();
  abrir({ l });
  expect(acoes()).toEqual([]);
  cleanup();
  banco.espacos = [fabrica];
  abrir({ papel: 'leitor', l });
  expect(acoes()).toEqual(['Duplicar lista']);
  cleanup();
  banco.espacos = [{ ...fabrica, arquivado: true }];
  abrir({ l: { ...l, criadoPor: 'A', leitores: ['A'] } });
  expect(acoes()).toEqual(['Mudar nome da lista', 'Arquivar lista']);
  cleanup();
  // Criou, mas quem organiza tirou o acesso direto: as regras não aceitariam.
  abrir({ l: { ...l, criadoPor: 'A', leitores: [] } });
  expect(acoes()).toEqual([]);
});

test('mudar o nome da lista: grava uma vez, o segundo toque não abre de novo, e arquivada por outra pessoa a folha fecha', () => {
  abrir({ papel: 'organizador' });
  const botao = () => { abrirMenu(); return screen.getByRole('button', { name: 'Mudar nome da lista' }); };
  const campo = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Nome da lista' });
  tocar(botao(), 1, 60);
  expect(campo().value).toBe('Pedido Loja A');
  fireEvent.change(campo(), { target: { value: '' } });
  fireEvent.submit(campo());
  expect(screen.getByText('Digite o nome da lista.')).toBeTruthy();
  fireEvent.change(campo(), { target: { value: 'Pedido Loja B' } });
  passar(600);
  tocar(screen.getByRole('button', { name: 'Salvar' }), 1, 60);
  tocar(screen.getByRole('button', { name: 'Opções da lista' }), 2, 60);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(banco.gravou).toEqual([['nome', 'l1', 'Pedido Loja B']]);

  passar(600);
  tocar(botao(), 1, 60);
  arquivarPorFora();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement!.id).toBe('titulo');
  arquivarPorFora(false);
  expect(screen.queryByRole('dialog')).toBeNull(); // não reabre sozinha
});

test('mudar de espaço: diz quem ganha e quem perde antes de gravar, e o segundo toque não faz nada', () => {
  const espaco = (id: string, nome: string, papeis: object, arquivado = false) => ({ id, nome, ordem: 1, papeis, criadores: [], arquivado });
  banco.espacos = [espaco('s1', 'Loja A', { B: 'editor' }), espaco('s2', 'Fábrica', { C: 'leitor' }), espaco('s3', 'Antigo', {}, true), espaco('s4', 'Vazio', { B: 'leitor' })];
  abrir({ papel: 'organizador', l: { ...PEDIDO, espacoId: 's1', papeisEspaco: { B: 'editor' } } });
  const botao = () => { abrirMenu(); return screen.getByRole('button', { name: 'Mudar de espaço' }); };
  const folha = () => within(screen.getByRole('dialog', { name: 'Mudar de espaço' }));
  tocar(botao(), 1, 60);
  expect(folha().getAllByRole('radio').map((r) => [r.closest('label')!.textContent, (r as HTMLInputElement).checked])).toEqual([['Loja AEspaço atual', true], ['Fábrica', false], ['Vazio', false]]);
  passar(600);
  fireEvent.click(folha().getByRole('radio', { name: 'Fábrica' }));
  expect(folha().getByText('Passa a ver a lista: Caio Prado (Leitor).')).toBeTruthy();
  expect(folha().getByText('Deixa de ver a lista: Bia Nogueira.')).toBeTruthy();
  fireEvent.click(folha().getByRole('radio', { name: 'Vazio' }));
  expect(folha().getByText('Continua vendo, com outro acesso: Bia Nogueira (de Editor para Leitor).')).toBeTruthy();
  expect(folha().queryByText(/^Deixa de ver/)).toBeNull();
  fireEvent.click(folha().getByRole('radio', { name: 'Fábrica' }));
  tocar(folha().getByRole('button', { name: 'Salvar' }), 1, 60);
  tocar(screen.getByRole('button', { name: 'Opções da lista' }), 2, 60);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(banco.gravou).toEqual([['espaco', 'l1', 's2']]);

  // Sem escolher outro, salvar só fecha.
  passar(600);
  tocar(botao(), 1, 60);
  passar(600);
  tocar(folha().getByRole('button', { name: 'Salvar' }), 1, 60);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(banco.gravou).toHaveLength(1);
});

test('sem outro espaço para onde ir, a folha diz o que fazer', () => {
  banco.espacos = [{ id: 's1', nome: 'Loja A', ordem: 1, papeis: {}, criadores: [], arquivado: false }];
  abrir({ papel: 'organizador', l: { ...PEDIDO, espacoId: 's1' } });
  abrirMenu();
  fireEvent.click(screen.getByRole('button', { name: 'Mudar de espaço' }));
  expect(screen.getByText('Não há outro espaço em uso. Crie um no início e volte aqui.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull();
});

test.each(['organizador', 'editor', 'baixa', 'leitor'] as const)('arquivada só se lê, também para %s', (papel) => {
  abrir({ papel, l: { ...PEDIDO, arquivada: true } });
  fireEvent.click(grupo(/^Concluídos/));
  expect(screen.getByText('Lista arquivada: só para leitura.')).toBeTruthy();
  expect(queMudam()).toEqual([]);
  expect(linha('Coco').getByText('1.250')).toBeTruthy();
  expect(!!screen.queryByRole('button', { name: 'Desarquivar' })).toBe(papel === 'organizador');
  expect(acoes()).toEqual(papel === 'organizador' ? ['Duplicar lista'] : []);
});

test('arquivar e desarquivar: a tela muda na hora, o foco vai para o título e o toque duplo não desfaz', () => {
  abrir({ papel: 'organizador' });
  abrirMenu();
  tocar(screen.getByRole('button', { name: 'Arquivar lista' }), 1, 60);
  expect(queMudam()).toEqual([]);
  expect(document.activeElement!.id).toBe('titulo');
  tocar(screen.getByRole('button', { name: 'Desarquivar' }), 2, 60);
  expect(banco.gravou).toEqual([['arquivar', 'l1', true]]);
  passar(600);
  tocar(screen.getByRole('button', { name: 'Desarquivar' }), 1, 60);
  expect(banco.gravou.at(-1)).toEqual(['arquivar', 'l1', false]);
  expect(baixar('Coco')).toBeTruthy();
});

test('arquivada por outra pessoa com [+] ainda por gravar: nada se perde, e o aviso não oferece desfazer', () => {
  mudarItem('Creme', () => ({ pedida: 3000, baixada: 2000 }));
  abrir();
  tocar(mais('Chocolate'));
  tocar(mais('Chocolate'));
  tocar(menos('Creme')); // vai concluir, e o aviso só vem depois de gravar
  arquivarPorFora();
  expect(linha('Chocolate').getByText('8')).toBeTruthy();
  passar(800);
  expect(banco.gravou).toEqual([['edicao', 'Chocolate', 2000], ['edicao', 'Creme', -1000]]);
  passar();
  expect(aviso()).toContain('Creme concluído');
  expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull();
  expect(linha('Chocolate').getByText('8')).toBeTruthy();
});

test('arquivada com uma folha aberta: a baixa fecha, o editor avisa que não salvou, e o histórico fica sem desfazer', () => {
  abrir();
  fireEvent.click(falta('Chocolate'));
  expect(screen.getByRole('dialog', { name: 'Baixa de Chocolate' })).toBeTruthy();
  arquivarPorFora();
  expect(screen.queryByRole('dialog', { name: /Baixa/ })).toBeNull();

  passar(500);
  arquivarPorFora(false);
  expect(screen.queryByRole('dialog', { name: /Baixa/ })).toBeNull(); // não reabre sozinha
  fireEvent.click(screen.getByRole('button', { name: 'Novo item' }));
  fireEvent.change(screen.getByLabelText('Produto'), { target: { value: 'Uva' } });
  arquivarPorFora();
  expect(screen.queryByRole('dialog', { name: 'Novo item' })).toBeNull();
  expect(aviso()).toContain('não foi salvo');
  arquivarPorFora(false);
  expect(screen.queryByRole('dialog', { name: 'Novo item' })).toBeNull();

  banco.historico = { registros: [historico({ id: 'h2', itemId: 'Chocolate', tipo: 'baixa', quantidade: 1000, uid: 'A' })] };
  fireEvent.click(linha('Chocolate').getByRole('button', { name: /Ver histórico$/ }));
  const folha = within(screen.getByRole('dialog', { name: 'Histórico de Chocolate' }));
  expect(folha.getByRole('button', { name: /^Desfazer:/ })).toBeTruthy();
  arquivarPorFora();
  expect(folha.queryByRole('button', { name: /^Desfazer:/ })).toBeNull();
  expect(folha.getByText('Ana deu baixa de 1')).toBeTruthy();
});

const organizar = () => tocar(screen.getByRole('button', { name: 'Filtrar e organizar' }));
const naVer = () => within(screen.getByRole('dialog', { name: 'Filtrar e organizar' }));

test('filtrar mostra só a opção tocada, diz qual é acima dos itens, e o item novo já vem nela', () => {
  banco.itens = [linhaDe('Picolé', 'Uva', 6), linhaDe('Massa', 'Flocos', 2)];
  abrir();
  organizar();
  tocar(naVer().getByRole('button', { name: 'Picolé' }));
  tocar(naVer().getByRole('button', { name: 'Ver 1 item' }));
  expect(nomes()).toEqual(['Uva']);
  tocar(screen.getByRole('button', { name: 'Novo item' }));
  expect(within(screen.getByRole('dialog', { name: 'Novo item' })).getByRole('button', { name: 'Picolé', pressed: true })).toBeTruthy();
  fireEvent(screen.getByRole('dialog', { name: 'Novo item' }), new Event('cancel', { cancelable: true }));
  tocar(screen.getByRole('button', { name: 'Tirar o filtro Picolé' }));
  expect(nomes()).toEqual(['Flocos', 'Uva']);
});

test('sem dividir pelo tipo, ele aparece no item; escondido, não', () => {
  banco.itens = [linhaDe('Picolé', 'Uva', 6)];
  abrir();
  organizar();
  tocar(naVer().getByRole('button', { name: '1. Tipo' }));
  expect(banco.ver).toMatchObject({ ver: { grupos: ['subtipo/'] } });
  expect(linha('Uva').getByText('Tipo: Picolé')).toBeTruthy();
  tocar(within(naVer().getByRole('group', { name: 'Mostrar no item' })).getByRole('button', { name: 'Tipo' }));
  expect(linha('Uva').queryByText('Tipo: Picolé')).toBeNull();
});

// ---------- Visões guardadas ----------

const visaoDe = (mais: Partial<Visao> = {}): Visao => ({ id: 'v1', nome: 'Só picolé', dono: 'B', equipe: true, ver: { ...INTEIRA, so: { tipo: [resumo('Picolé')] } }, ...mais });
const naVisao = (titulo: string) => within(screen.getByRole('dialog', { name: titulo }));
const pilula = (nome: string) => screen.getByRole('button', { name: nome });
const ligada = (nome: string) => pilula(nome).getAttribute('aria-pressed') === 'true';
const doisTipos = () => { banco.itens = [linhaDe('Picolé', 'Uva', 6), linhaDe('Massa', 'Flocos', 2)]; };
const filtrar = (o: string) => { organizar(); tocar(naVer().getByRole('button', { name: o })); tocar(naVer().getByRole('button', { name: /^Ver \d/ })); };

test('sem visão guardada nada aparece a mais; com um filtro, dá para guardar com nome e dividir com a equipe', () => {
  doisTipos();
  abrir();
  expect(screen.queryByRole('group', { name: 'Visões' })).toBeNull();
  filtrar('Picolé');
  tocar(pilula('Guardar visão'));
  const nome = naVisao('Guardar visão').getByRole<HTMLInputElement>('textbox', { name: 'Nome da visão' });
  expect(nome.value).toBe('Só Picolé');
  fireEvent.change(nome, { target: { value: ' ' } });
  tocar(naVisao('Guardar visão').getByRole('button', { name: 'Guardar visão' }));
  expect(naVisao('Guardar visão').getByRole('alert').textContent).toBe('Digite o nome da visão.');
  fireEvent.change(nome, { target: { value: 'Só urgentes' } });
  fireEvent.click(naVisao('Guardar visão').getByRole('radio', { name: /^Todos que veem a lista/ }));
  tocar(naVisao('Guardar visão').getByRole('button', { name: 'Guardar visão' }));
  expect(banco.gravou).toEqual([['visao nova', { nome: 'Só urgentes', equipe: true, ver: { ...INTEIRA, so: { tipo: [resumo('Picolé')] } } }]]);
  expect(aviso()).toContain('Visão Só urgentes guardada para todos que veem a lista.');
  passar();
  expect([ligada('Só urgentes'), ligada('Todos os itens')]).toEqual([true, false]);
  expect(screen.queryByRole('button', { name: 'Tirar o filtro Picolé' })).toBeNull(); // o nome da visão já diz
  expect(nomes()).toEqual(['Uva']);
});

test('troca de visão com um toque, e a mudança que outra pessoa faz nela aparece', () => {
  doisTipos();
  porVisoes([visaoDe()]);
  abrir();
  expect([ligada('Todos os itens'), nomes()]).toEqual([true, ['Flocos', 'Uva']]);
  tocar(pilula('Só picolé'));
  expect([ligada('Só picolé'), nomes()]).toEqual([true, ['Uva']]);
  act(() => porVisoes([visaoDe({ ver: { ...INTEIRA, so: { tipo: [resumo('Massa')] } } })]));
  expect(nomes()).toEqual(['Flocos']);
  expect(banco.ver).toMatchObject({ visao: 'v1', mexida: false, ver: { so: { tipo: [resumo('Massa')] } } });
  tocar(pilula('Todos os itens'));
  expect(nomes()).toEqual(['Flocos', 'Uva']);
});

test('mudar uma visão aberta não a altera: desfaz, guarda nela ou guarda como nova', () => {
  doisTipos();
  porVisoes([visaoDe({ dono: 'A' })]);
  abrir();
  tocar(pilula('Só picolé'));
  filtrar('Massa');
  expect([ligada('Só picolé'), nomes(), banco.gravou]).toEqual([false, ['Flocos', 'Uva'], []]);
  tocar(pilula('Desfazer'));
  expect([ligada('Só picolé'), nomes()]).toEqual([true, ['Uva']]);
  filtrar('Massa');
  tocar(pilula('Salvar em Só picolé'));
  expect(banco.gravou).toEqual([['visao', 'v1', { ver: { ...INTEIRA, so: { tipo: [resumo('Picolé'), resumo('Massa')] } } }]]);
  expect([ligada('Só picolé'), nomes()]).toEqual([true, ['Flocos', 'Uva']]);
});

test('na visão da equipe que outra pessoa fez, o editor só pode guardar uma nova', () => {
  doisTipos();
  porVisoes([visaoDe()]);
  abrir();
  tocar(pilula('Só picolé'));
  expect(screen.queryByRole('button', { name: /^Opções da visão/ })).toBeNull();
  filtrar('Massa');
  expect(screen.queryByRole('button', { name: /^Salvar em/ })).toBeNull();
  tocar(pilula('Guardar como nova'));
  const nome = naVisao('Guardar visão').getByRole('textbox', { name: 'Nome da visão' });
  fireEvent.change(nome, { target: { value: 'SÓ PICOLE' } });
  tocar(naVisao('Guardar visão').getByRole('button', { name: 'Guardar visão' }));
  expect(naVisao('Guardar visão').getByRole('alert').textContent).toBe('Já há uma visão com esse nome. Use outro.');
});

test('quem não edita guarda só para si', () => {
  doisTipos();
  abrir({ papel: 'leitor' });
  filtrar('Picolé');
  tocar(pilula('Guardar visão'));
  expect(naVisao('Guardar visão').queryByRole('radio')).toBeNull();
  tocar(naVisao('Guardar visão').getByRole('button', { name: 'Guardar visão' }));
  expect(banco.gravou[0]).toMatchObject(['visao nova', { equipe: false }]);
});

test('quem organiza muda o nome da visão da equipe; apagar pergunta antes', () => {
  doisTipos();
  porVisoes([visaoDe()]);
  abrir({ papel: 'organizador' });
  tocar(pilula('Só picolé'));
  tocar(pilula('Opções da visão Só picolé'));
  expect(naVisao('Opções da visão').getByText(/^Criada por Bia Nogueira\./)).toBeTruthy();
  fireEvent.change(naVisao('Opções da visão').getByRole('textbox'), { target: { value: 'Picolés' } });
  tocar(naVisao('Opções da visão').getByRole('button', { name: 'Salvar' }));
  expect(banco.gravou).toEqual([['visao', 'v1', { nome: 'Picolés' }]]);
  tocar(pilula('Opções da visão Picolés'));
  tocar(naVisao('Opções da visão').getByRole('button', { name: 'Apagar visão…' }));
  expect(banco.gravou).toHaveLength(1);
  tocar(naVisao('Opções da visão').getByRole('button', { name: 'Apagar visão' }));
  expect(banco.gravou[1]).toEqual(['visao apagada', 'v1']);
  expect([nomes(), screen.queryByRole('group', { name: 'Visões' })]).toEqual([['Flocos', 'Uva'], null]);
});

test('se apagarem a visão aberta, o filtro continua à vista e dá para tirar', () => {
  doisTipos();
  porVisoes([visaoDe()]);
  abrir();
  tocar(pilula('Só picolé'));
  act(() => porVisoes([]));
  expect(nomes()).toEqual(['Uva']);
  tocar(pilula('Ver tudo como antes'));
  expect(nomes()).toEqual(['Flocos', 'Uva']);
});

test('ao reabrir, vale a última cópia da visão até o banco responder', () => {
  doisTipos();
  banco.ver = { ver: { ...INTEIRA, so: { tipo: [resumo('Picolé')] } }, visao: 'v1', mexida: false };
  banco.visoes = { visoes: [], situacao: 'carregando' };
  abrir();
  expect([nomes(), screen.queryByRole('button', { name: /Tirar o filtro/ })]).toEqual([['Uva'], null]);
  act(() => porVisoes([visaoDe()]));
  expect(ligada('Só picolé')).toBe(true);
});
