// Todas as listas lado a lado: incluir, dar baixa e arrastar de uma para outra sem sair daqui.
import { useRef, useState, type DragEvent } from 'react';
import { useEspacos, useSituacaoListas } from '../../dados/listas';
import type { Lista } from '../../dominio/tipos';
import { quantosFiltros } from '../../dominio/ver';
import { irPara } from '../../ui/rota';
import { useConectado } from '../../ui/useConectado';
import { Baixa, Linhas } from './Cartoes';
import { arrasto, comecarArrasto, CtxUso, pararArrasto, useMesa, useUso } from './contexto';
import { JanelasDaLista } from './Janelas';
import { Ic, Marca, corDaLista, useAbrePop } from './pecas';
import { pousarLista } from './pastas';
import { Popups } from './Popups';
import { Rapido } from './Rapido';
import { recadoDosItens } from './recados';
import { useUsoDaLista } from './useUso';

export function Quadro({ pasta }: { pasta: string | null }) {
  const { pastas, abrirJan, atual, avisar } = useMesa();
  const { falhou } = useSituacaoListas();
  const mostra = pastas.filter((p) => !pasta || p.pasta.id === pasta);
  const listas = mostra.flatMap((p) => p.listas);
  const espacos = useEspacos();
  const titulo = pasta ? mostra[0]?.pasta.nome ?? 'Pasta' : 'Todas as listas';
  const organiza = atual.eu.organizador;
  const cria = mostra.some((p) => p.podeCriar);
  const [alvo, setAlvo] = useState<string | null>(null);

  /** Solta a lista no lugar de outra: muda o lugar e, se for o caso, a pasta. */
  function pousar(id: string, antesDe: Lista) {
    const movida = listas.find((l) => l.id === id);
    if (!movida || id === antesDe.id) return;
    const veioDaEsquerda = movida.espacoId === antesDe.espacoId && listas.indexOf(movida) < listas.indexOf(antesDe);
    pousarLista(movida, antesDe, veioDaEsquerda ? 'depois' : 'antes', listas, espacos, { atual, avisar });
  }

  return (
    <main className="quadro">
      <header className="topo">
        <h1 id="titulo" tabIndex={-1}>{titulo}</h1>
        {listas.length > 1 && <p className="ajuda">Arraste um item para outra lista{organiza && ', ou o nome de uma lista para mudar a ordem'}.</p>}
      </header>
      {falhou && <p className="faixa" role="status">Não foi possível atualizar as listas. O app continua tentando.</p>}
      <div className="colunas">
        {listas.map((l) => (
          <Coluna key={l.id} lista={l} alvo={alvo === l.id}
            aoPassar={organiza ? (e) => { const a = arrasto.agora; if (a?.tipo === 'lista' && a.id !== l.id) { e.preventDefault(); setAlvo(l.id); } } : undefined}
            aoSair={() => setAlvo(null)} aoSoltar={() => { const a = arrasto.agora; setAlvo(null); if (a?.tipo === 'lista') { pararArrasto(); pousar(a.id, l); } }} />
        ))}
        {listas.length === 0 && <p className="ajuda solto">Nenhuma lista nesta pasta ainda.</p>}
        {cria && <button type="button" className="mais-lista" onClick={() => abrirJan({ qual: 'nova', ...(pasta && { pasta }) })}><Ic n="mais" />Nova lista</button>}
      </div>
    </main>
  );
}

function Coluna({ lista, alvo, aoPassar, aoSair, aoSoltar }: { lista: Lista; alvo: boolean; aoPassar?: (e: DragEvent) => void; aoSair: () => void; aoSoltar: () => void }) {
  const raiz = useRef<HTMLElement>(null);
  const uso = useUsoDaLista(lista, raiz, false);
  const { jan, pop, atual } = useMesa();
  const abre = useAbrePop();
  const conectado = useConectado();
  const [recebe, setRecebe] = useState(false);
  const nf = quantosFiltros(uso.ver);
  const recado = recadoDosItens(uso, conectado);
  const n = uso.abertos.length - uso.paradas.size;
  return (
    <CtxUso.Provider value={uso}>
      <section ref={raiz} className={`coluna s${corDaLista(lista)} ${recebe ? 'recebe-tudo' : ''} ${alvo ? 'alvo' : ''}`} aria-label={lista.nome} onPointerDownCapture={uso.parada.aoEncostar} onClickCapture={uso.parada.aoTocar}
        onDragOver={(e) => { aoPassar?.(e); const a = arrasto.agora; if (a?.tipo === 'item' && uso.edita && a.uso.lista.id !== lista.id) { e.preventDefault(); setRecebe(true); } }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) { setRecebe(false); aoSair(); } }}
        onDropCapture={() => setRecebe(false)}
        onDrop={() => { const a = arrasto.agora; aoSoltar(); if (a?.tipo === 'item' && uso.edita && a.uso.lista.id !== lista.id) { pararArrasto(); uso.receber(a.uso, a.item, {}); } }}>
        <header draggable={atual.eu.organizador} onDragStart={(e) => comecarArrasto(e, { tipo: 'lista', id: lista.id })} onDragEnd={pararArrasto}>
          <h2><button type="button" className="titulo" aria-haspopup="dialog" aria-expanded={pop?.qual === 'lista' && pop.lista === lista.id} title="Opções desta lista" onClick={abre({ qual: 'lista', lista: lista.id } as never)}><Marca lista={lista} g={26} /><span>{lista.nome}</span><Ic n="seta" g={17} /></button></h2>
          <span className="conta">{n > 0 && <>{n}<span className="so-leitor"> em aberto</span></>}</span>
          <button type="button" className="b mini" aria-label={`Abrir ${lista.nome}`} title="Abrir a lista inteira: tabela, quadro, galeria e calendário" onClick={() => irPara(`/lista/${lista.id}`)}>Abrir</button>
        </header>
        {uso.edita && <Rapido />}
        {nf > 0 && <p className="filtrada">Mostrando só parte. <button type="button" className="limpa" onClick={() => uso.setVer({ ...uso.ver, so: {} })}>Mostrar tudo</button></p>}
        <div className="corpo">
          {recado && <p className="ajuda solto" role="status">{recado}</p>}
          {uso.vistos.length > 0 ? <Linhas quadro /> : !recado && <p className="ajuda solto">{nf ? 'Nada com este filtro.' : uso.tudoFeito ? 'Tudo feito por aqui.' : uso.edita ? 'Lista vazia. Escreva um item acima.' : 'Lista vazia.'}</p>}
          {(uso.comBaixa || uso.verFeitos) && <button type="button" className="grupo feitos-abre" aria-expanded={uso.verFeitos} onClick={() => uso.setVerFeitos(!uso.verFeitos)}><Ic n="seta" g={18} /><b>Feitos</b></button>}
          {uso.verFeitos && (uso.feitos.length > 0
            ? <ul className="feitos">{uso.feitos.slice(0, 30).map((i) => <li key={i.id} data-outro={i.id}><Baixa i={i} uso={uso} feito /><Abrir id={i.id} nome={uso.nome(i)} /></li>)}{(uso.haMais || uso.feitos.length > 30) && <li><button type="button" className="link" onClick={() => irPara(`/lista/${lista.id}`)}>Ver todos na lista</button></li>}</ul>
            : <p className="ajuda solto">Nada feito ainda.</p>)}
        </div>
      </section>
      {jan && 'lista' in jan && jan.lista === lista.id && <JanelasDaLista jan={jan} />}
      {pop && 'lista' in pop && pop.lista === lista.id && <Popups pop={pop} />}
    </CtxUso.Provider>
  );
}
function Abrir({ id, nome }: { id: string; nome: string }) {
  const { abrirJan } = useMesa();
  const { lista } = useUso();
  return <button type="button" className="nome" onClick={() => abrirJan({ qual: 'item', lista: lista.id, id })}>{nome}</button>;
}
