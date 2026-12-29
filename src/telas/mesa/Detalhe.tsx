// O que todo item tem além das colunas da lista: estrela, Meu Dia, etapas e anotação. E o menu com as ações de um item.
import { useEffect, useRef, useState } from 'react';
import { campoPrazo, etapasDe, gravarEtapa, importante, NOTA, notaDe, novaEtapa, prazoDe, type Etapa } from '../../dominio/dia';
import type { Campo, Item, Lista } from '../../dominio/tipos';
import { maisDias } from '../../dominio/ver';
import { useEscrito } from '../../ui/useEscrito';
import { useMesa, useUso } from './contexto';
import { dataBr, Ic, Marca } from './pecas';
import type { Uso } from './useUso';

export function Estrela({ i, uso, g = 20 }: { i: Item; uso: Uso; g?: number }) {
  const tem = importante(i);
  if (!uso.edita || uso.selecao) return tem ? <span className="estrela tem" role="img" aria-label="Importante"><Ic n="estrela" g={g} /></span> : null;
  return <button type="button" className={`estrela ${tem ? 'tem' : ''}`} aria-pressed={tem} aria-label={`Importante: ${uso.nome(i)}`} title={tem ? 'Tirar de importante' : 'Marcar como importante'} onClick={() => uso.estrelar(i)}><Ic n="estrela" g={g} /></button>;
}

const semana = (dia: string) => { const n = new Date(`${dia}T12:00:00`).getDay(); return maisDias(dia, n === 1 ? 7 : (8 - n) % 7); };
/** Os três prazos de sempre, num toque. */
export function Atalhos({ i, c, uso }: { i: Item; c: Campo; uso: Uso }) {
  const agora = i.valores[c.id];
  const por = (dia: string | null) => uso.mudarItem(i, { valores: { [c.id]: dia } });
  const segunda = semana(uso.hoje);
  return (
    <div className="atalhos" role="group" aria-label={`${c.nome}, num toque`}>
      {[['Hoje', uso.hoje], ['Amanhã', maisDias(uso.hoje, 1)], [`Segunda, ${dataBr(segunda)}`, segunda]].map(([nome, dia]) => <button type="button" key={nome} aria-pressed={agora === dia} onClick={() => por(dia!)}>{nome}</button>)}
      {agora && !c.obrigatorio && <button type="button" onClick={() => por(null)}>Sem data</button>}
    </div>
  );
}

export function BotaoDoDia({ i }: { i: Item }) {
  const uso = useUso();
  const no = uso.noDia(i);
  if (!uso.comBaixa) return null;
  return <button type="button" className={`no-dia ${no ? 'tem' : ''}`} aria-pressed={no} onClick={() => uso.virarDia(i)}><Ic n="sol" />{no ? 'Está no seu Meu Dia' : 'Pôr no Meu Dia'}{no && <small>Tirar</small>}</button>;
}

export function Etapas({ i }: { i: Item }) {
  const uso = useUso();
  const { atual } = useMesa();
  const [t, setT] = useEscrito(`${atual.eu.uid} etapa ${i.id}`, '');
  const etapas = etapasDe(i);
  const gravar = (chave: string, v: string | null) => uso.mudarItem(i, { valores: { [chave]: v } });
  function incluir() {
    const texto = t.trim();
    if (!texto) return;
    gravar(novaEtapa(), gravarEtapa({ texto, feita: false }));
    setT('');
  }
  if (!uso.edita && etapas.length === 0) return null;
  const feitas = etapas.filter((e) => e.feita).length;
  return (
    <section className="etapas" aria-label="Etapas">
      {etapas.length > 0 && <h3>Etapas<span className="conta">{feitas} de {etapas.length}</span></h3>}
      <ul>{etapas.map((e) => <UmaEtapa key={e.chave} e={e} pode={uso.edita} aoMudar={(n) => gravar(e.chave, n && gravarEtapa(n))} />)}</ul>
      {uso.edita && (
        <label className="nr"><Ic n="mais" g={18} /><input aria-label="Nova etapa" placeholder={etapas.length > 0 ? 'Próxima etapa' : 'Adicionar etapa'} enterKeyHint="done" maxLength={300} value={t} onChange={(e) => setT(e.target.value)} onBlur={incluir} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); incluir(); } if (e.key === 'Escape' && t) { e.stopPropagation(); setT(''); } }} /></label>
      )}
    </section>
  );
}
function UmaEtapa({ e, pode, aoMudar }: { e: Etapa; pode: boolean; aoMudar: (e: Omit<Etapa, 'chave'> | null) => void }) {
  const [t, setT] = useState(e.texto);
  useEffect(() => setT(e.texto), [e.texto]);
  const sair = () => { const texto = t.trim(); if (texto === e.texto) return setT(e.texto); aoMudar(texto ? { ...e, texto } : null); };
  return (
    <li className={e.feita ? 'feita' : ''}>
      <button type="button" className="baixa" role="checkbox" aria-checked={e.feita} aria-label={e.texto} disabled={!pode} onClick={() => aoMudar({ ...e, feita: !e.feita })}><span><Ic n="check" g={12} /></span></button>
      {pode ? <input aria-label={`Texto da etapa ${e.texto}`} value={t} maxLength={300} onChange={(ev) => setT(ev.target.value)} onBlur={sair} onKeyDown={(ev) => { if (ev.key === 'Enter') ev.currentTarget.blur(); }} /> : <span>{e.texto}</span>}
      {pode && <button type="button" className="icone peq" aria-label={`Apagar a etapa ${e.texto}`} title="Apagar etapa" onClick={() => aoMudar(null)}><Ic n="fechar" g={16} /></button>}
    </li>
  );
}

/** Grava ao sair do campo e também ao fechar a janela com o cursor nele. */
export function Nota({ i }: { i: Item }) {
  const uso = useUso();
  const guardada = notaDe(i);
  const [t, setT] = useState(guardada);
  const mexendo = useRef(false);
  useEffect(() => { if (!mexendo.current) setT(guardada); }, [guardada]);
  const sair = useRef(() => {});
  useEffect(() => { sair.current = () => { if (!mexendo.current) return; mexendo.current = false; if (t.trim() !== guardada) uso.mudarItem(i, { valores: { [NOTA]: t.trim() || null } }); }; });
  useEffect(() => () => sair.current(), []);
  if (!uso.edita) return guardada ? <div className="campo"><h3>Anotação</h3><p className="nota-lida">{guardada}</p></div> : null;
  return <div className="campo"><label htmlFor="f-nota">Anotação</label><textarea id="f-nota" rows={3} maxLength={5000} placeholder="Algum detalhe para lembrar" value={t} onChange={(e) => { mexendo.current = true; setT(e.target.value); }} onBlur={() => sair.current()} /></div>;
}

/** Para onde este item pode ir. */
export function useDestinos(): Lista[] {
  const { lista } = useUso();
  const { listas, atual: { eu } } = useMesa();
  return listas.filter((l) => l.id !== lista.id && (eu.organizador || l.papeis[eu.uid] === 'editor' || l.papeisEspaco[eu.uid] === 'editor'));
}
export function useMudarDeLista(i: Item, antes: () => void) {
  const uso = useUso();
  const { abrirJan } = useMesa();
  return (para: Lista | undefined) => {
    if (!para) return;
    const leva = uso.casar(i, para);
    if (typeof leva === 'string') return uso.avisar(leva);
    antes();
    if (leva.sobra.length > 0) return abrirJan({ qual: 'levar', lista: uso.lista.id, leva });
    uso.levar(leva, false);
  };
}

/** O que dá para fazer com um item sem abrir a janela dele: o botão de pontos ou o botão direito do mouse. */
export function AcoesDoItem({ i, fechar }: { i: Item; fechar: () => void }) {
  const uso = useUso();
  const { abrirJan, jan } = useMesa();
  const destinos = useDestinos();
  const mudar = useMudarDeLista(i, fechar);
  const [levando, setLevando] = useState(false);
  const prazo = uso.edita && uso.comBaixa ? campoPrazo(uso.lista) : undefined;
  const e = (f: () => void) => () => { fechar(); f(); };
  if (levando) return <div className="blocos menu"><button type="button" onClick={() => setLevando(false)}><Ic n="voltar" g={18} />Mover para</button><hr />{destinos.map((l) => <button type="button" key={l.id} onClick={() => mudar(l)}><Marca lista={l} g={24} />{l.nome}</button>)}</div>;
  return (
    <div className="blocos menu">
      <button type="button" onClick={e(() => abrirJan({ qual: 'item', lista: uso.lista.id, id: i.id }))}><Ic n="lapis" />Abrir</button>
      {uso.comBaixa && <button type="button" onClick={e(() => uso.virarDia(i))}><Ic n="sol" />{uso.noDia(i) ? 'Tirar do Meu Dia' : 'Pôr no Meu Dia'}</button>}
      {uso.edita && <button type="button" onClick={e(() => uso.estrelar(i))}><Ic n="estrela" />{importante(i) ? 'Tirar de importante' : 'Marcar como importante'}</button>}
      {uso.baixa && uso.comBaixa && <button type="button" onClick={e(() => uso.baixar(i, 'tudo'))}><Ic n="check" />Dar baixa{uso.lista.temQuantidade && ' em tudo'}</button>}
      {prazo && <><hr /><p className="ajuda">{prazo.nome}{prazoDe(i, uso.lista) && `: ${dataBr(prazoDe(i, uso.lista)!)}`}</p><div onClickCapture={() => setTimeout(fechar)}><Atalhos i={i} c={prazo} uso={uso} /></div></>}
      {uso.edita && <hr />}
      {uso.edita && destinos.length > 0 && <button type="button" onClick={() => setLevando(true)}><Ic n="dir" />Mover para outra lista</button>}
      {uso.edita && <button type="button" className="perigo" onClick={e(() => { if (jan?.qual === 'item' && jan.id === i.id) abrirJan(null); uso.excluir(i); })}><Ic n="lixo" />Excluir</button>}
    </div>
  );
}
