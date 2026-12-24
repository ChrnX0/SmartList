import type { Campo, Lista, TipoCampo } from './tipos';

type SomenteLeitura<T> = { readonly [K in keyof T]: SomenteLeitura<T[K]> };
// Quem cria uma lista a partir do modelo precisa copiar: o modelo nunca é alterado.
type Modelo = SomenteLeitura<Pick<Lista, 'campos' | 'agrupamento' | 'temQuantidade' | 'unidades'>>;

const campo = (id: string, nome: string, tipo: TipoCampo, opcoes?: string[]): Campo =>
  ({ id, nome, tipo, ...(tipo === 'escolha' && { opcoes: opcoes ?? [] }) });
const quantidade = () => campo('quantidade', 'Quantidade', 'quantidade');

export const MODELOS: Readonly<Record<'pedidoLoja' | 'compras' | 'manutencao' | 'pedidoCliente' | 'tarefas', Modelo>> = {
  pedidoLoja: {
    campos: [campo('produto', 'Produto', 'texto'), campo('tipo', 'Tipo', 'escolha'), campo('subtipo', 'Subtipo', 'escolha'), quantidade()],
    agrupamento: [{ campoId: 'tipo' }, { campoId: 'subtipo' }],
    temQuantidade: true,
    unidades: ['unidade', 'caixa A', 'caixa B'],
  },
  compras: {
    campos: [campo('insumo', 'Insumo', 'texto'), campo('categoria', 'Categoria', 'escolha'), campo('fornecedor', 'Fornecedor', 'texto'), quantidade()],
    agrupamento: [{ campoId: 'categoria' }],
    temQuantidade: true,
    unidades: ['unidade', 'kg', 'caixa', 'pacote'],
  },
  manutencao: {
    campos: [
      campo('servico', 'Serviço', 'texto'), campo('local', 'Local', 'escolha'),
      campo('prioridade', 'Prioridade', 'escolha', ['Alta', 'Média', 'Baixa']), campo('responsavel', 'Responsável', 'pessoa'),
    ],
    agrupamento: [{ campoId: 'local' }],
    temQuantidade: false,
    unidades: [],
  },
  pedidoCliente: {
    campos: [campo('produto', 'Produto', 'texto'), campo('cliente', 'Cliente', 'texto'), campo('entrega', 'Entrega', 'data'), quantidade()],
    agrupamento: [{ campoId: 'cliente' }],
    temQuantidade: true,
    unidades: ['unidade', 'caixa A', 'caixa B'],
  },
  tarefas: {
    campos: [
      campo('tarefa', 'Tarefa', 'texto'), { ...campo('situacao', 'Situação', 'escolha', ['A fazer', 'Fazendo', 'Esperando']), cores: { 'A fazer': 5, Fazendo: 2, Esperando: 3 } },
      campo('responsavel', 'Responsável', 'pessoa'), { ...campo('prazo', 'Prazo', 'data'), pinta: ['@atrasado'] },
    ],
    agrupamento: [],
    temQuantidade: false,
    unidades: [],
  },
};
