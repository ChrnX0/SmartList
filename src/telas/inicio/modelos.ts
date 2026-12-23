import type { MODELOS } from '../../dominio/modelos';

export type Base = keyof typeof MODELOS | 'vazia';

/** Os modelos na ordem da tela, com o nome que a lista recebe se a pessoa não mudar. */
export const NOMES_MODELOS: { base: keyof typeof MODELOS; nome: string; serve: string }[] = [
  { base: 'pedidoLoja', nome: 'Pedido de loja', serve: 'Produtos por tipo e subtipo, com quantidade' },
  { base: 'compras', nome: 'Compras', serve: 'Insumos por categoria, com fornecedor e quantidade' },
  { base: 'manutencao', nome: 'Manutenção', serve: 'Serviços por local, com prioridade e responsável' },
  { base: 'pedidoCliente', nome: 'Pedido de cliente', serve: 'Produtos por cliente, com data de entrega' },
];

export const ehBase = (texto: string | null): texto is Base => texto === 'vazia' || NOMES_MODELOS.some((m) => m.base === texto);
