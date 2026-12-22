// Dados de mentira usados só pelos testes.
import { Timestamp } from 'firebase/firestore';
import type { Historico, Item, Lista, Membro } from './tipos';

export const hora = (iso: string) => Timestamp.fromDate(new Date(iso));

export const item = (dados: Partial<Item> = {}): Item => ({
  id: 'i1', valores: {}, pedida: 1000, baixada: 0, unidade: 'unidade', dataPedido: '2026-12-22',
  restauradoEm: null, concluidoEm: null, excluidoEm: null, criadoPor: 'ana', criadoEm: null,
  ultimo: { id: 'h1', tipo: 'criacao', uid: 'ana', em: hora('2026-12-22T10:00:00Z') },
  ...dados,
});

export const lista = (dados: Partial<Lista> = {}): Lista => ({
  id: 'l1', nome: 'Pedido', espacoId: 'e1', campos: [], agrupamento: [], temQuantidade: true, unidades: [],
  papeis: {}, papeisEspaco: {}, leitores: [], leitoresRef: [], referencias: [], estruturaPor: null,
  duplicadaDe: null, arquivada: false, concluidaEm: null, criadoPor: 'ana', criadoEm: null,
  ...dados,
});

export const historico = (dados: Partial<Historico> = {}): Historico => ({
  id: 'h1', itemId: 'i1', tipo: 'baixa', quantidade: 1000, alvo: null, mudancas: null, uid: 'ana',
  em: hora('2026-12-22T10:00:00Z'), registradoEm: hora('2026-12-22T10:00:01Z'), silencioso: false,
  ...dados,
});

export const membro = (dados: Partial<Membro> = {}): Membro => ({
  id: 'ana', uid: 'ana', nome: 'Ana', email: 'ana@exemplo.com', fotoUrl: '', organizador: false, avisos: {},
  ...dados,
});
