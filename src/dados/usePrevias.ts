// Os primeiros itens que faltam em cada lista, para o início das telas largas mostrar sem abrir. Busca pouco de propósito:
// no máximo PREVIA + 1 itens por lista, e das listas puxadas só os itens que dão nome a eles.
import { collection, documentId, limit, query, where } from 'firebase/firestore';
import { useMemo, useSyncExternalStore } from 'react';
import { referenciaSuspensa } from '../dominio/estrutura';
import { situacao, tituloItem } from '../dominio/item';
import type { Campo, Item, Lista } from '../dominio/tipos';
import { useEmpresa } from './empresa';
import { db } from './firebase';
import { useListas } from './listas';
import { observarPendentes, operacoesDaPessoa } from './pendentes';
import { useBuscas, type Busca } from './useBuscas';

export const PREVIA = 4;
const LISTAS = 24; // mais que isso não cabe numa tela, e cada uma é uma busca aberta

export interface Previa { itens: { id: string; nome: string; item: Item }[]; haMais: boolean; pronta: boolean }

/** As que ainda não chegaram ao servidor: ele recusaria a busca, e a cópia do aparelho tem tudo. */
const soAqui = () => operacoesDaPessoa().filter((op) => !op.recusada && op.descricao.startsWith('Criação')).map((op) => op.caminho).join(' ');

/** O campo que dá nome ao item, se vem de outra lista que dá para ler. */
function puxado(l: Lista): Campo | undefined {
  const nome = l.campos.find((c) => !c.removido && (c.tipo === 'texto' || c.tipo === 'referencia'));
  return nome?.tipo === 'referencia' && nome.listaRef && !referenciaSuspensa(nome, l) ? nome : undefined;
}

/** `listas` vazia não busca nada. */
export function usePrevias(listas: Lista[]): ReadonlyMap<string, Previa> {
  const atual = useEmpresa();
  const todas = useListas();
  const novas = useSyncExternalStore(observarPendentes, soAqui).split(' ');
  const base = `empresas/${atual?.empresa.id}/listas`;
  const alvo = listas.slice(0, LISTAS);
  const dono = atual && alvo.length > 0 ? `previa/${atual.eu.uid}/${atual.eu.organizador}/${base}` : '';

  const abertos = useBuscas<Item>(dono, alvo.map((l): Busca => {
    const soDoAparelho = novas.includes(`${base}/${l.id}`);
    return {
      nome: l.id, versao: soDoAparelho ? 'aparelho' : 'servidor', soDoAparelho,
      montar: () => query(collection(db, `${base}/${l.id}/itens`), where('excluidoEm', '==', null), where('concluidoEm', '==', null), limit(PREVIA + 1)),
    };
  }));
  const nomes = useBuscas<Item>(dono, alvo.flatMap((l): Busca[] => {
    const campo = puxado(l);
    const ids = campo ? [...new Set((abertos.get(l.id)?.docs ?? []).map((i) => i.valores[campo.id]).filter((v): v is string => typeof v === 'string' && v !== ''))].sort() : [];
    return ids.length === 0 ? [] : [{ nome: l.id, versao: ids.join(' '), montar: () => query(collection(db, `${base}/${campo!.listaRef}/itens`), where(documentId(), 'in', ids)) }];
  }));

  return useMemo(() => new Map(alvo.map((l) => {
    const { docs, situacao: s } = abertos.get(l.id) ?? { docs: [], situacao: 'carregando' as const };
    const campo = puxado(l);
    const refs = new Map(campo ? [[campo.listaRef!, new Map((nomes.get(l.id)?.docs ?? []).map((i) => [i.id, i]))]] : []);
    const listasRef = new Map(todas.map((x) => [x.id, x]));
    // Sem nome ainda, ou sem acesso a ele: a linha diria só "Sem nome", então fica de fora.
    const itens = docs.filter((i) => !situacao(i).concluido).map((item) => ({ id: item.id, item, nome: tituloItem(item, l, refs, listasRef) })).filter((i) => i.nome !== 'Sem nome');
    return [l.id, { itens: itens.slice(0, PREVIA), haMais: docs.length > PREVIA, pronta: s === 'pronta' }];
  })), [alvo.map((l) => l.id).join(' '), listas, todas, abertos, nomes]);
}
