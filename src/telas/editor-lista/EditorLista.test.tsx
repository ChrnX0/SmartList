// @vitest-environment jsdom
// As telas de lista com os dados de mentira: o que acontece com o que a pessoa digitou quando o banco muda ou falha.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { arrumarLista } from '../../dominio/estrutura';
import { lista, membro } from '../../dominio/exemplos';
import type { Espaco, Lista } from '../../dominio/tipos';

const banco = vi.hoisted(() => ({
  listas: [] as unknown[], espacos: [] as unknown[], situacao: { confirmado: true, falhou: false }, salvar: vi.fn(), criarEspaco: vi.fn(), criarLista: vi.fn(), repetidos: 0, itens: [] as unknown[],
}));
vi.mock('../../dados/listas', () => ({
  NOME_MAXIMO: 80, repetidosNoBanco: () => banco.repetidos, salvarEstrutura: banco.salvar, criarEspaco: banco.criarEspaco, criarLista: banco.criarLista,
  useListas: () => banco.listas, useEspacos: () => banco.espacos, useSituacaoListas: () => banco.situacao,
  useListasRef: () => ({ listas: new Map(), negadas: new Set() }),
}));
vi.mock('../../dados/useItens', () => ({ useItens: () => ({ abertos: banco.itens, concluidos: [] }) }));
vi.mock('../../dados/empresa', () => ({ useEmpresa: () => ({ empresa: { id: 'e1' } }) }));
vi.mock('../../dados/pendentes', () => ({ useRecusas: () => [] }));
const { EditorLista } = await import('./EditorLista');
const { NovaLista } = await import('./NovaLista');

const PEDIDO = arrumarLista(lista({
  nome: 'Pedido', unidades: ['kg'],
  campos: [{ id: 'p', nome: 'Produto', tipo: 'texto' }, { id: 't', nome: 'Tipo', tipo: 'escolha', opcoes: ['Massa'] }, { id: 'q', nome: 'Quantidade', tipo: 'quantidade' }],
}));
const PRODUTOS = arrumarLista(lista({ id: 'l2', nome: 'Produtos', campos: [{ id: 's', nome: 'Sabor', tipo: 'texto' }] }));
const olga = membro({ id: 'olga', uid: 'olga', organizador: true });
const bia = membro({ id: 'bia', uid: 'bia' });
const FABRICA: Espaco = { id: 's1', nome: 'Fábrica', ordem: 1, papeis: {}, criadores: ['bia'], arquivado: false };

/** O banco manda uma novidade e a tela se refaz. */
let tela: ReturnType<typeof render>;
let mostrar = () => <></>;
const chega = (novo: Partial<typeof banco>) => act(() => { Object.assign(banco, novo); tela.rerender(mostrar()); });
const abrir = (oQue: () => React.JSX.Element) => { mostrar = oQue; tela = render(oQue()); };
const abrirEditor = () => abrir(() => <EditorLista id="l1" eu={olga} />);

const tocar = (nome: string) => fireEvent.click(screen.getByRole('button', { name: nome }));
const caixa = (rotulo: string) => screen.getByRole<HTMLInputElement>('textbox', { name: rotulo });
const escrever = (rotulo: string, value: string) => fireEvent.change(caixa(rotulo), { target: { value } });
const comTipo = (mais: object): Lista => ({ ...PEDIDO, campos: PEDIDO.campos.map((c) => (c.id === 't' ? { ...c, ...mais } : c)) });
const salvo = () => { tocar('Salvar campos'); return banco.salvar.mock.lastCall![1] as Lista; };
const tipoSalvo = () => salvo().campos.find((c) => c.id === 't');

beforeEach(() => {
  // O jsdom não abre janelas `dialog` sozinho.
  HTMLDialogElement.prototype.showModal = function abre() { this.open = true; };
  HTMLDialogElement.prototype.close = function fecha() { this.open = false; };
  Object.assign(banco, { listas: [PEDIDO, PRODUTOS], espacos: [FABRICA], situacao: { confirmado: true, falhou: false }, repetidos: 0, itens: [] });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); });

// ---------- Limite de campos ----------

test('com 100 campos a tela não oferece outro e diz o motivo; ao incluir o centésimo, o foco não se perde', async () => {
  const campos = Array.from({ length: 99 }, (_, i) => ({ id: `c${i}`, nome: `Campo ${i}`, tipo: 'texto' as const, ordem: i, ...(i > 3 && { removido: true }) }));
  banco.listas = [arrumarLista({ ...PEDIDO, campos }), PRODUTOS];
  abrirEditor();
  expect(screen.queryByText(/já chegou a 100 campos/)).toBeNull();
  tocar('Novo campo');
  escrever('Nome do campo', 'Último');
  tocar('Incluir campo');
  expect(screen.getByText(/já chegou a 100 campos, contando os removidos/)).toBeTruthy();
  for (const nome of ['Novo campo', 'Puxar produtos de outra lista']) expect(screen.queryByRole('button', { name: nome })).toBeNull();
  await vi.waitFor(() => expect(document.activeElement?.id).toBe('titulo'));
  expect(salvo().campos).toHaveLength(100);
});

test('99 campos e um deles em duas versões no banco: não oferece outro até o servidor juntar as versões', () => {
  const campos = Array.from({ length: 99 }, (_, i) => ({ id: `c${i}`, nome: `Campo ${i}`, tipo: 'texto' as const, ordem: i, ...(i > 3 && { removido: true }) }));
  Object.assign(banco, { listas: [arrumarLista({ ...PEDIDO, campos }), PRODUTOS], repetidos: 1 });
  abrirEditor();
  expect(screen.getByText(/já chegou a 100 campos/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Novo campo' })).toBeNull();
  chega({ repetidos: 0 });
  expect(screen.getByRole('button', { name: 'Novo campo' })).toBeTruthy();
});

// ---------- Folha aberta enquanto outra pessoa muda ----------

test('folha do campo: "Pronto" leva só o que a pessoa mudou', () => {
  abrirEditor();
  tocar('Alterar Tipo');
  chega({ listas: [comTipo({ opcoes: ['Picolé', 'Massa'] }), PRODUTOS] });
  escrever('Nome do campo', 'Linha');
  tocar('Pronto');
  tocar('Alterar Linha');
  expect(caixa('Opções, uma em cada linha').value).toBe('Picolé\nMassa');
  chega({ listas: [comTipo({ opcoes: ['Picolé', 'Massa'], nome: 'Da outra' }), PRODUTOS] });
  escrever('Opções, uma em cada linha', 'Pote');
  tocar('Pronto');
  expect(tipoSalvo()).toMatchObject({ nome: 'Linha', opcoes: ['Pote'] });
});

test('folha do campo: o que não foi tocado acompanha a outra pessoa, e voltar ao que era não conta como mudança', () => {
  abrirEditor();
  tocar('Alterar Tipo');
  escrever('Opções, uma em cada linha', 'Pote');
  escrever('Opções, uma em cada linha', 'Massa');
  chega({ listas: [comTipo({ opcoes: ['Picolé'], nome: 'Linha' }), PRODUTOS] });
  expect(caixa('Nome do campo').value).toBe('Linha');
  tocar('Pronto');
  expect(tipoSalvo()).toMatchObject({ nome: 'Linha', opcoes: ['Picolé'] });
});

test('nome de campo, opção e unidade só com invisíveis não valem; no meio do texto, eles ficam', () => {
  abrirEditor();
  tocar('Alterar Tipo');
  escrever('Nome do campo', '\u200B');
  tocar('Pronto');
  expect(screen.getByText('Digite o nome do campo.')).toBeTruthy();
  escrever('Nome do campo', 'Li\u200Bnha');
  escrever('Opções, uma em cada linha', '\u200B\nMas\u200Bsa\n\u3164');
  tocar('Pronto');
  expect(tipoSalvo()).toMatchObject({ nome: 'Li\u200Bnha', opcoes: ['Mas\u200Bsa'] });
});

test('folha do campo: cor, o que já vem preenchido e obrigatório são gravados; tirar volta ao que era', () => {
  abrirEditor();
  tocar('Alterar Tipo');
  tocar('Trocar a cor de Massa');
  tocar('Roxo');
  fireEvent.change(screen.getByRole('combobox', { name: 'Já vem preenchido com' }), { target: { value: 'Massa' } });
  fireEvent.click(screen.getByRole('checkbox', { name: /^Obrigatório/ }));
  tocar('Pronto');
  screen.getByText('Já vem com Massa');
  expect(tipoSalvo()).toMatchObject({ opcoes: ['Massa'], cores: { Massa: 3 }, padrao: 'Massa', obrigatorio: true });
  cleanup();
  banco.listas = [comTipo({ cores: { Massa: 3 }, padrao: 'Massa', obrigatorio: true }), PRODUTOS];
  abrirEditor();
  tocar('Alterar Tipo');
  fireEvent.change(screen.getByRole('combobox', { name: 'Já vem preenchido com' }), { target: { value: '' } });
  fireEvent.click(screen.getByRole('checkbox', { name: /^Obrigatório/ }));
  tocar('Pronto');
  expect(Object.keys(tipoSalvo()!).filter((c) => c === 'padrao' || c === 'obrigatorio')).toEqual([]); // o banco recusa `undefined`
});

test('folha do campo: aparecem as opções criadas ao incluir um item, e mudar a lista não troca a cor de nenhuma', () => {
  banco.itens = [{ valores: { t: 'Skimos' } }];
  abrirEditor();
  tocar('Alterar Tipo');
  const cor = (o: string) => screen.getByRole('button', { name: `Trocar a cor de ${o}` }).className;
  expect(caixa('Opções, uma em cada linha').value).toBe('Massa\nSkimos');
  const antes = [cor('Massa'), cor('Skimos')];
  escrever('Opções, uma em cada linha', 'Picolé\nSkimos\nMassa');
  expect([cor('Massa'), cor('Skimos')]).toEqual(antes);
  tocar('Pronto');
  expect(tipoSalvo()).toMatchObject({ opcoes: ['Picolé', 'Skimos', 'Massa'], cores: { Massa: 0 } });
});

test('folha do campo: a opção que já vinha preenchida saiu da lista, então deixa de vir; quem dá nome aos itens não se configura', () => {
  banco.listas = [comTipo({ opcoes: ['Massa', 'Pote'], padrao: 'Massa' }), PRODUTOS];
  abrirEditor();
  tocar('Alterar Tipo');
  escrever('Opções, uma em cada linha', 'Pote');
  tocar('Pronto');
  expect(tipoSalvo()!.padrao).toBeUndefined();
  cleanup();
  abrirEditor();
  tocar('Alterar Produto');
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.queryByLabelText('Já vem preenchido com')).toBeNull();
});

test('folha das unidades: sem mudar nada, "Pronto" não desfaz as da outra pessoa', () => {
  abrirEditor();
  tocar('Alterar unidades');
  chega({ listas: [{ ...PEDIDO, unidades: ['kg', 'caixa'] }, PRODUTOS] });
  tocar('Pronto');
  expect(salvo().unidades).toEqual(['kg', 'caixa']);
  tocar('Alterar unidades');
  escrever('Unidades, uma em cada linha', 'pote');
  tocar('Pronto');
  expect(salvo().unidades).toEqual(['pote']);
});

// ---------- O que ainda não foi salvo ----------

test('a busca falha com o editor aberto: nada da lista fica na tela, e o que não foi salvo volta com ela', () => {
  abrirEditor();
  tocar('Alterar Produto');
  escrever('Nome do campo', 'Sabor');
  tocar('Pronto');
  chega({ listas: [], situacao: { confirmado: false, falhou: true } });
  expect(screen.queryByText('Sabor')).toBeNull();
  chega({ listas: [comTipo({ nome: 'Linha' }), PRODUTOS], situacao: { confirmado: true, falhou: false } });
  expect(salvo().campos.map((c) => c.nome)).toEqual(['Sabor', 'Linha', 'Quantidade']);
});

const pergunta = () => { const ev = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(ev); return ev.defaultPrevented; };
const FALHOU = { listas: [], situacao: { confirmado: false, falhou: true } };
const perguntaSair = () => screen.queryByRole('dialog', { name: 'Sair sem salvar?' });

test('a busca falha com mudanças por salvar: fechar, voltar e o "voltar" do celular ainda perguntam', () => {
  const sair = vi.spyOn(window.history, 'back').mockImplementation(() => {});
  window.history.replaceState({ dentro: true }, '', '/lista/l1/campos');
  abrirEditor();
  tocar('Descer Produto');
  chega(FALHOU);
  expect(pergunta()).toBe(true);
  tocar('Voltar');
  expect(perguntaSair()).toBeTruthy();
  tocar('Continuar aqui');
  expect(perguntaSair()).toBeNull();
  act(() => { window.dispatchEvent(new PopStateEvent('popstate')); });
  expect(perguntaSair()).toBeTruthy();
  expect(sair).not.toHaveBeenCalled();
  // Quem fica encontra o que mudou quando a lista volta.
  tocar('Continuar aqui');
  chega({ listas: [PEDIDO, PRODUTOS], situacao: { confirmado: true, falhou: false } });
  expect(salvo().campos.map((c) => c.id)).toEqual(['t', 'p', 'q']);
});

test('a busca falha e a pessoa sai sem salvar: sai, e nada mais pergunta', () => {
  const sair = vi.spyOn(window.history, 'back').mockImplementation(() => {});
  window.history.replaceState({ dentro: true }, '', '/lista/l1/campos');
  abrirEditor();
  tocar('Descer Produto');
  chega(FALHOU);
  tocar('Voltar');
  tocar('Sair sem salvar');
  expect(sair).toHaveBeenCalledOnce();
  expect(pergunta()).toBe(false);
});

test('a busca falha sem nada por salvar: sai sem perguntar', () => {
  const sair = vi.spyOn(window.history, 'back').mockImplementation(() => {});
  window.history.replaceState({ dentro: true }, '', '/lista/l1/campos');
  abrirEditor();
  chega(FALHOU);
  expect(pergunta()).toBe(false);
  tocar('Voltar');
  expect(sair).toHaveBeenCalledOnce();
});

test('fechar a página pergunta antes só quando há mudança', () => {
  abrirEditor();
  expect(pergunta()).toBe(false);
  tocar('Descer Produto');
  expect(pergunta()).toBe(true);
  tocar('Subir Produto');
  expect(pergunta()).toBe(false);
});

test('campo novo que puxa de outra lista guarda o nome dela', () => {
  abrirEditor();
  tocar('Novo campo');
  escrever('Nome do campo', 'Sabor');
  fireEvent.change(screen.getByRole('combobox', { name: 'Tipo' }), { target: { value: 'referencia' } });
  tocar('Incluir campo');
  expect(salvo().campos.at(-1)).toMatchObject({ nome: 'Sabor', tipo: 'referencia', listaRef: 'l2', listaRefNome: 'Produtos' });
});

// ---------- Antes de o servidor confirmar ----------

const abrirNova = (eu = olga) => abrir(() => <NovaLista eu={eu} busca="?modelo=compras" />);

test.each([['organizadora', olga], ['quem pode criar', bia]])('nova lista, %s: espera os espaços chegarem', (_nome, eu) => {
  Object.assign(banco, { espacos: [], situacao: { confirmado: false, falhou: false } });
  abrirNova(eu);
  expect(screen.getByText('Carregando os espaços…')).toBeTruthy();
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(screen.queryByText(/Você não pode criar listas/)).toBeNull();
  chega({ espacos: [FABRICA] }); // a cópia do aparelho já basta
  expect(screen.getByText('Espaço: Fábrica')).toBeTruthy();
});

test('nova lista: confirmado que não há espaço, a organizadora cria o primeiro e os demais são avisados', () => {
  banco.espacos = [];
  abrirNova();
  expect(caixa('Nome do espaço').value).toBe('Geral');
  cleanup();
  abrirNova(bia);
  expect(screen.getByText(/Você não pode criar listas aqui/)).toBeTruthy();
});

test('nova lista sem internet: com a cópia, cria; sem ela, a organizadora ainda cria e os demais sabem por quê', () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  Object.assign(banco, { situacao: { confirmado: false, falhou: false } });
  abrirNova(bia);
  expect(screen.getByText('Espaço: Fábrica')).toBeTruthy();
  chega({ espacos: [] });
  expect(screen.getByText('Sem internet, não dá para saber onde você pode criar listas.')).toBeTruthy();
  cleanup();
  abrirNova();
  tocar('Criar lista');
  expect(banco.criarEspaco).toHaveBeenCalledWith('Geral');
});
