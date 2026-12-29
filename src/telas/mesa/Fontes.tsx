// Os itens de todas as listas num lugar só. Cada lista tem uma fonte, que não desenha nada: dela saem o Meu Dia e as outras
// visões prontas, as contagens do menu e a busca. As janelas de um item abrem daqui quando a tela não é a da lista dele.
import { useEffect, useLayoutEffect, useMemo, useSyncExternalStore, type RefObject } from 'react';
import type { Lista } from '../../dominio/tipos';
import { CtxUso, useMesa } from './contexto';
import { JanelasDaLista } from './Janelas';
import { Popups } from './Popups';
import { useUsoDaLista, type Uso } from './useUso';

export interface Armazem {
  usos: Map<string, Uso>;
  observar: (f: () => void) => () => void;
  vez: () => number;
  avisar: () => void;
}
export function criarArmazem(): Armazem {
  const ouvintes = new Set<() => void>();
  let vez = 0;
  return {
    usos: new Map(), vez: () => vez, avisar: () => { vez++; ouvintes.forEach((f) => f()); },
    observar: (f) => { ouvintes.add(f); return () => void ouvintes.delete(f); },
  };
}

/** Uma por lista, na ordem do menu. Quem usa desenha de novo quando muda algum item, em qualquer uma. */
export function useUsos(): Uso[] {
  const { armazem, listas } = useMesa();
  const vez = useSyncExternalStore(armazem.observar, armazem.vez);
  return useMemo(() => listas.flatMap((l) => armazem.usos.get(l.id) ?? []), [armazem, listas, vez]);
}

/** `soltas`: a tela não é de nenhuma lista, e as janelas desta abrem aqui. `feitos`: busca também os concluídos. */
export function Fonte({ lista, raiz, feitos, soltas }: { lista: Lista; raiz: RefObject<HTMLElement | null>; feitos: boolean; soltas: boolean }) {
  const { armazem, jan, pop } = useMesa();
  const uso = useUsoDaLista(lista, raiz, feitos ? 'feitos' : 'fonte');
  // Quem lê pega sempre a última; e só é chamado quando muda algo que aparece.
  useLayoutEffect(() => { armazem.usos.set(lista.id, uso); });
  useLayoutEffect(() => armazem.avisar(), [armazem, lista, uso.abertos, uso.concluidos, uso.nomes, uso.hoje, uso.papel, uso.dados.situacao, uso.haMais]);
  useEffect(() => () => { armazem.usos.delete(lista.id); armazem.avisar(); }, [armazem, lista.id]);
  if (!soltas) return null;
  return (
    <CtxUso.Provider value={uso}>
      {jan && 'lista' in jan && jan.lista === lista.id && <JanelasDaLista jan={jan} />}
      {pop && 'lista' in pop && pop.lista === lista.id && <Popups pop={pop} />}
    </CtxUso.Provider>
  );
}
