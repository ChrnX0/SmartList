import type { EmpresaAtual } from '../../dados/empresa';
import { useEspacos, useListas } from '../../dados/listas';
import type { Espaco, Lista } from '../../dominio/tipos';

export interface EspacoComListas {
  espaco: Pick<Espaco, 'id' | 'nome' | 'arquivado'>;
  listas: Lista[];
  podeCriar: boolean;
}

/** O que esta pessoa vê no início e na lateral: os espaços, na ordem, cada um com as listas abertas. */
export function useEspacosComListas(eu: EmpresaAtual['eu']): EspacoComListas[] {
  const [listas, espacos] = [useListas(), useEspacos()];
  const abertas = listas.filter((l) => !l.arquivada);
  const todos = espacos.map((e) => ({
    espaco: e, listas: abertas.filter((l) => l.espacoId === e.id), podeCriar: !e.arquivado && (eu.organizador || e.criadores.includes(eu.uid)),
  }));
  // O espaço pode ainda não ter chegado ao aparelho: a lista não pode sumir por isso.
  const soltas = abertas.filter((l) => !espacos.some((e) => e.id === l.espacoId));
  return [
    // Quem não organiza só vê o espaço em que tem lista ou pode criar uma. Arquivado e vazio não interessa a ninguém.
    ...todos.filter((e) => e.listas.length > 0 || e.podeCriar),
    ...(soltas.length > 0 ? [{ espaco: { id: '', nome: 'Outras listas', arquivado: false }, listas: soltas, podeCriar: false }] : []),
  ];
}
