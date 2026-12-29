// O jeito de ver que está valendo: o da lista, o da visão aberta, ou o que esta pessoa montou por cima.
import { useEffect, useMemo, useRef, useState } from 'react';
import { lembrarVer, lerVer, type Guardado } from '../../dados/ver';
import type { Visoes } from '../../dados/visoes';
import { igual } from '../../dominio/estrutura';
import type { Lista, Visao } from '../../dominio/tipos';
import { arrumarVer, mesmoVer, verDaLista, type Ver } from '../../dominio/ver';

/** `configura`: a ordem e os grupos desta pessoa são os da lista, e não uma cópia que ficaria para trás. */
export function useVer(lista: Lista, { visoes, situacao }: Visoes, configura: boolean) {
  const [guardado, setGuardado] = useState(() => lerVer(lista.id));
  const por = (g: Guardado) => { setGuardado(g); lembrarVer(lista.id, g); };
  const nova = useRef(''); // acabou de ser criada aqui, e a busca ainda não a trouxe
  const visao = visoes.find((v) => v.id === guardado.visao) ?? null;
  const daLista = useMemo(() => verDaLista(lista), [lista]);
  const base = useMemo(() => arrumarVer(visao?.ver ?? daLista, lista), [visao, daLista, lista]);
  const ver = useMemo(() => {
    const g = guardado.ver;
    if (!g || (visao && !guardado.mexida)) return base;
    const doJeitoDaLista = !guardado.visao && configura ? { grupos: null, ordem: daLista.ordem } : {};
    return arrumarVer({ ...g, ...doJeitoDaLista }, lista);
  }, [guardado, visao, base, daLista, lista, configura]);

  useEffect(() => {
    if (visao) {
      nova.current = '';
      if (!guardado.mexida && !igual(guardado.ver, visao.ver)) por({ ...guardado, ver: visao.ver });
    } else if (guardado.visao && situacao === 'pronta' && nova.current !== guardado.visao) {
      por({ ver: null, visao: null, mexida: false }); // apagaram a visão: volta a ser a lista inteira
    }
  });

  return {
    ver, visao, base,
    /** O que está na tela não é o que a lista, ou a visão aberta, mostra. */
    mexida: !mesmoVer(ver, base) && !(guardado.visao && !visao && situacao !== 'pronta'),
    mudar: (v: Ver) => { const volta = mesmoVer(v, base); por({ ver: volta ? visao?.ver ?? null : v, visao: visao?.id ?? null, mexida: !!visao && !volta }); },
    /** Nulo: a lista, como ela é. */
    abrir: (v: Visao | null) => por({ ver: v?.ver ?? null, visao: v?.id ?? null, mexida: false }),
    /** O que está na tela acabou de ser guardado nesta visão. */
    guardada: (id: string, eNova: boolean) => { if (eNova) nova.current = id; por({ ver, visao: id, mexida: false }); },
  };
}
