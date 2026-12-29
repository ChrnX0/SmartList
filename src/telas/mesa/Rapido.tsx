// Incluir numa linha: escreva e aperte Enter. Ao escrever o nome, aparecem as colunas da lista onde ele vai entrar.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { lerQuantidade, mostrarQuantidade } from '../../dominio/quantidade';
import { guardarEscrito, useEscrito } from '../../ui/useEscrito';
import { CtxUso, recem, useMesa, useUso, type Pronta } from './contexto';
import { Caixinha, CampoOpcao, Ic, Marca, uns } from './pecas';
import type { Mais, Uso } from './useUso';
import { COMO_ESCREVI, PEDIDA, UNIDADE } from './valores';

type Textos = Record<string, string>;

/** `onde`: outra visão, com rascunho próprio. `comeca`: o que a visão já preenche. */
export function Rapido({ onde = 'rapido', comeca, mais, vem, rotulo, lugar, curto }: {
  onde?: string; comeca?: Textos; mais?: Mais; vem?: Pronta; rotulo?: string; lugar?: ReactNode;
  /** No celular: só o nome e quanto; o resto fica em "Mais dados". Recebe como sair da folha. */
  curto?: () => void;
}) {
  const uso = useUso();
  const { abrirJan, atual } = useMesa();
  const { lista, oNome, colunas } = uso;
  const [v, setV] = useEscrito<Textos>(`${atual.eu.uid} ${onde} ${lista.id}`, {});
  const [erros, setErros] = useState<Textos>({});
  const entrada = useRef<HTMLInputElement>(null);
  const [entrou, setEntrou] = useState<string[]>([]);
  // Acabou de criar a lista: o próximo passo é escrever o primeiro item.
  useEffect(() => { if (recem.lista !== lista.id || curto) return; recem.lista = null; const t = setTimeout(() => entrada.current?.focus({ preventScroll: true }), 80); return () => clearTimeout(t); }, [lista.id]);
  const abrir = (com: Textos) => { curto?.(); abrirJan({ qual: 'item', lista: lista.id, id: null, comeca: com, ...(vem && { vem }) }); };
  if (oNome?.tipo !== 'texto') return <div className="rapido"><button type="button" className="nr" onClick={() => abrir(comeca ?? {})}><Ic n="mais" g={18} />{rotulo ?? 'Novo item'}</button>{lugar}</div>;
  const viva = !!v[oNome.id]?.trim();
  const cheio = { ...comeca, ...v };
  const lido = uso.entender(cheio);
  const textos = viva ? { ...uso.jaVeio(), ...lido } : {};
  // Mexeu na quantidade à mão: ela sai do nome e passa a valer a do campo.
  const por = (id: string, t: string) => { setV((x) => ({ ...(id === PEDIDA || id === UNIDADE ? uso.entender(x) : x), ...(!t && { [COMO_ESCREVI]: '' }), [id]: t })); setErros(({ [id]: _, ...resto }) => resto); };
  function incluir() {
    if (!viva) return;
    const faltam = uso.incluirEscrito(cheio, mais);
    if (faltam) {
      if (Object.keys(faltam).some((id) => id !== PEDIDA && id !== oNome!.id && !colunas.some((c) => c.id === id))) { abrir(lido); return setV({}); }
      return setErros(faltam);
    }
    setEntrou((x) => [lido[oNome!.id]!.trim(), ...x]);
    // O grupo fica para o próximo: quase sempre se repete.
    setV(Object.fromEntries(Object.entries(v).filter(([id]) => lista.agrupamento[0]?.campoId === id)));
    setErros({});
    entrada.current?.focus();
  }
  const tecla = (e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); incluir(); } if (e.key === 'Escape' && !curto) { setV({}); setErros({}); } };
  return (
    <div className={`rapido ${viva ? 'viva' : ''} ${curto ? 'curto' : ''}`}>
      <div className="linha-rapida">
        <label className="nr"><Ic n="mais" g={18} /><input ref={entrada} aria-label={rotulo ?? `Novo item em ${lista.nome}`} data-foco={curto && true} enterKeyHint="done" autoComplete="off" placeholder={curto ? 'Escreva o nome' : rotulo ?? 'Novo item'} value={v[oNome.id] ?? ''} onChange={(e) => por(oNome.id, e.target.value)} onPaste={(e) => { if (uso.colarVarios(e, comeca ?? {})) setV({}); }} onKeyDown={tecla} /></label>
        {lugar}
      </div>
      {curto && entrou.length > 0 && <p className="postos" role="status"><Ic n="check" g={18} />{entrou.length === 1 ? `${entrou[0]} entrou em ${lista.nome}` : `${entrou.length} entraram. Último: ${entrou[0]}`}</p>}
      {viva && lido !== cheio && (
        <p className="entendi"><span className="so-leitor" role="status">Entra como </span><b>{lido[oNome.id]}</b><span>{mostrarQuantidade(lerQuantidade(lido[PEDIDA]!) ?? 0)} {uns(lerQuantidade(lido[PEDIDA]!) ?? 0, lido[UNIDADE]!)}</span><button type="button" className="limpa" onClick={() => { por(COMO_ESCREVI, 'sim'); entrada.current?.focus(); }}>Deixar no nome</button></p>
      )}
      {(viva || curto) && (
        <>
          {viva && <div className="campos">
            {(curto ? colunas.filter((c) => c.tipo === 'quantidade' || erros[c.id]) : colunas).map((c) => {
              const k = `${onde}-${lista.id}-${c.id}`;
              const erro = erros[c.tipo === 'quantidade' ? PEDIDA : c.id];
              if (c.tipo === 'marcacao') return <label key={c.id} className="caixa"><input type="checkbox" checked={textos[c.id] === 'sim'} onChange={(e) => por(c.id, e.target.checked ? 'sim' : '')} />{c.nome}</label>;
              return (
                <div key={c.id} className={c.tipo === 'quantidade' ? 'inteiro' : ''}>
                  <label htmlFor={k}>{c.nome}</label>
                  {c.tipo === 'quantidade' ? (
                    <span className="qr"><input id={k} inputMode="decimal" value={textos[PEDIDA]} aria-invalid={!!erro} onFocus={(e) => e.target.select()} onChange={(e) => por(PEDIDA, e.target.value)} onKeyDown={tecla} />
                      {lista.unidades.length > 0 && <select aria-label="Unidade" value={textos[UNIDADE]} onChange={(e) => por(UNIDADE, e.target.value)}>{lista.unidades.map((u) => <option key={u}>{u}</option>)}</select>}</span>
                  ) : c.tipo === 'escolha' || c.tipo === 'pessoa' || c.tipo === 'referencia' ? <CampoOpcao c={c} id={k} valor={textos[c.id] ?? ''} preenchido={textos} aoEscolher={(t) => por(c.id, t)} />
                    : <input id={k} type={c.tipo === 'data' ? 'date' : 'text'} inputMode={c.tipo === 'numero' ? 'decimal' : undefined} value={textos[c.id] ?? ''} aria-invalid={!!erro} onChange={(e) => por(c.id, e.target.value)} onKeyDown={tecla} />}
                  {erro && <p className="erro" role="alert">{erro}</p>}
                </div>
              );
            })}
          </div>}
          {curto ? <div className="lado"><button type="button" className="b cheio" onClick={() => (viva ? incluir() : entrada.current?.focus())}>Incluir</button><button type="button" className="b claro" onClick={() => { abrir(lido); setV({}); }}><Ic n="lapis" g={18} />Mais dados</button></div>
            : <div className="lado"><button type="button" className="b cheio mini" onClick={incluir}>Incluir</button><button type="button" className="b mini claro" onClick={() => { setV({}); setErros({}); }}>Cancelar</button></div>}
        </>
      )}
    </div>
  );
}

/** Onde entra o que se inclui fora de uma lista: a última que a pessoa escolheu ali. Antes disso, uma lista de tarefas, sem quantidade: "ligar para o contador" não é pedido. */
export function useDestino(usos: Uso[]): [Uso | undefined, (u: Uso) => void] {
  const { atual } = useMesa();
  const [id, setId] = useEscrito(`${atual.eu.uid} destino`, '');
  return [usos.find((u) => u.lista.id === id) ?? usos.find((u) => !u.lista.temQuantidade) ?? usos[0], (u) => setId(u.lista.id)];
}

/** O mesmo, numa visão que junta listas: mostra em qual entra, e trocar leva o nome já escrito. */
export function RapidoNaVisao({ qual, usos, comeca, mais, rotulo, curto }: { curto?: () => void; qual: Pronta; usos: Uso[]; comeca: (u: Uso) => Textos; mais: (u: Uso) => Mais; rotulo: string }) {
  const { atual } = useMesa();
  const [uso, setUso] = useDestino(usos);
  const [de, setDe] = useState<HTMLElement | null>(null);
  if (!uso) return null;
  const guarda = (u: Uso) => `${atual.eu.uid} ${qual} ${u.lista.id}`;
  function trocar(para: Uso) {
    const linha = () => document.querySelector<HTMLInputElement>(curto ? '.rapido.curto .nr input' : '.visao .nr input');
    const nome = linha()?.value;
    if (nome && para.oNome?.tipo === 'texto') { guardarEscrito(guarda(para), { [para.oNome.id]: nome }); guardarEscrito(guarda(uso!), {}); }
    setDe(null);
    setUso(para);
    setTimeout(() => linha()?.focus());
  }
  return (
    <CtxUso.Provider value={uso}>
      <Rapido onde={qual} vem={qual} curto={curto} comeca={comeca(uso)} mais={mais(uso)} rotulo={rotulo}
        lugar={curto ? <label className="na-lista">Na lista<select value={uso.lista.id} onChange={(e) => { const u = usos.find((x) => x.lista.id === e.target.value); if (u) trocar(u); }}>{usos.map((u) => <option key={u.lista.id} value={u.lista.id}>{u.lista.nome}</option>)}</select></label>
          : <button type="button" className="destino" aria-haspopup="dialog" aria-expanded={!!de} aria-label={`Entra na lista ${uso.lista.nome}. Trocar`} title="Em qual lista entra" onClick={(e) => setDe(de ? null : e.currentTarget)}><small>na lista</small><Marca lista={uso.lista} g={22} /><span>{uso.lista.nome}</span><Ic n="seta" g={16} /></button>} />
      {de && <Caixinha de={de} titulo="Em qual lista entra" aoFechar={() => setDe(null)}><div className="blocos menu">{usos.map((u) => <button type="button" key={u.lista.id} aria-pressed={u === uso} onClick={() => trocar(u)}><Marca lista={u.lista} g={24} />{u.lista.nome}{u === uso && <Ic n="check" g={18} />}</button>)}</div></Caixinha>}
    </CtxUso.Provider>
  );
}
