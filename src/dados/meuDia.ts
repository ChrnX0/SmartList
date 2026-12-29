// O Meu Dia de cada pessoa: o que ela separou para hoje, de qualquer lista. Só ela lê e grava. Vale pelo dia: no dia
// seguinte a tela começa vazia, e o que ficou volta como sugestão.
import { collection, deleteField, doc, query, setDoc } from 'firebase/firestore';
import { useMemo, useRef } from 'react';
import { diaDe, maisDias } from '../dominio/ver';
import { useEmpresa } from './empresa';
import { auth, db } from './firebase';
import { enviar, type Json } from './pendentes';
import { useBuscas } from './useBuscas';

/** `l`: a lista. `d`: o dia; vazio, a pessoa tirou. `t`: a hora em que pôs, para o mais novo ficar em cima. */
export interface NoDia { l: string; d: string; t: number }
type Itens = Record<string, NoDia>;

export interface MeuDia {
  itens: Itens;
  /** `sai`: o item que este substitui, quando ele mudou de lista e ganhou outro código. */
  por: (listaId: string, itemId: string, nome: string, sai?: string) => void;
  tirar: (itemId: string, nome: string) => void;
}
const NADA: Itens = {};

export function useMeuDia(): MeuDia {
  const empresa = useEmpresa();
  const uid = empresa?.eu?.uid;
  const pasta = uid ? `empresas/${empresa!.empresa.id}/membros/${uid}/meu` : '';
  const respostas = useBuscas<{ id: string; itens: Itens }>(pasta, [{ nome: 'dia', versao: '', montar: () => query(collection(db, pasta)) }]);
  const itens = respostas.get('dia')?.docs.find((d) => d.id === 'dia')?.itens ?? NADA;
  const agora = useRef(itens);
  agora.current = itens;
  return useMemo(() => {
    const gravar = (mudou: Itens, descricao: string) => {
      const caminho = `${pasta}/dia`;
      // O documento não cresce para sempre: o que passou de uma semana sai junto com a primeira mudança.
      const limite = maisDias(diaDe(new Date()), -7);
      const velhos = Object.entries(agora.current).filter(([id, x]) => !mudou[id] && (x.d < limite)).map(([id]) => [id, deleteField()]);
      enviar({ caminho, descricao, esperado: Object.fromEntries(Object.entries(mudou).map(([id, x]) => [`itens.${id}`, { ...x } as unknown as Json])) },
        () => setDoc(doc(db, caminho), { itens: { ...Object.fromEntries(velhos), ...mudou } }, { merge: true }));
    };
    const fora = (id: string): Itens => ({ [id]: { l: agora.current[id]?.l ?? '', d: '', t: Date.now() } });
    return {
      itens,
      por: (l, id, nome, sai) => { if (auth.currentUser) gravar({ ...(sai && fora(sai)), [id]: { l, d: diaDe(new Date()), t: Date.now() } }, `${nome} no Meu Dia`); },
      tirar: (id, nome) => { if (auth.currentUser) gravar(fora(id), `${nome} fora do Meu Dia`); },
    };
  }, [itens, pasta]);
}
