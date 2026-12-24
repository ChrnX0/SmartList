// O jeito de ver que está valendo na tela: o da visão aberta, ou o que esta pessoa montou.
import { useEffect, useMemo, useRef, useState } from 'react';
import { lembrarVer, lerVer, type Guardado } from '../../dados/ver';
import type { Visoes } from '../../dados/visoes';
import { igual } from '../../dominio/estrutura';
import type { Lista, Visao } from '../../dominio/tipos';
import { arrumarVer, mudado, TUDO, type Ver } from '../../dominio/ver';

export function useVer(lista: Lista, { visoes, situacao }: Visoes) {
  const [guardado, setGuardado] = useState(() => lerVer(lista.id));
  const por = (g: Guardado) => { setGuardado(g); lembrarVer(lista.id, g); };
  const nova = useRef(''); // acabou de ser criada aqui, e a busca ainda não a trouxe
  const visao = visoes.find((v) => v.id === guardado.visao) ?? null;
  // Sem mudança por cima, vale o que está no banco: se alguém acertar a visão, a tela acompanha.
  const cru = visao && !guardado.mexida ? visao.ver : guardado.ver;
  const ver = useMemo(() => arrumarVer(cru, lista), [cru, lista]);

  useEffect(() => {
    if (visao) {
      nova.current = '';
      if (!guardado.mexida && !igual(guardado.ver, visao.ver)) por({ ...guardado, ver: visao.ver });
    } else if (guardado.visao && situacao === 'pronta' && nova.current !== guardado.visao) {
      por({ ver: guardado.ver, visao: null, mexida: false }); // apagaram: o filtro continua, à vista, e dá para tirar
    }
  });

  return {
    ver, visao,
    /** A pessoa mudou a visão aberta e não guardou nela. */
    mexida: !!visao && guardado.mexida,
    /** Há algo ligado que não é de nenhuma visão. */
    solto: visao ? guardado.mexida : mudado(ver) && !(guardado.visao && situacao === 'carregando'),
    mudar: (v: Ver) => por({ ver: v, visao: visao?.id ?? null, mexida: !!visao && !igual(arrumarVer(v, lista), arrumarVer(visao.ver, lista)) }),
    /** Nulo: todos os itens, como a lista é. */
    abrir: (v: Visao | null) => por({ ver: v?.ver ?? TUDO, visao: v?.id ?? null, mexida: false }),
    /** O que está na tela acabou de ser guardado nesta visão. */
    guardada: (id: string, eNova: boolean) => { if (eNova) nova.current = id; por({ ver, visao: id, mexida: false }); },
  };
}
