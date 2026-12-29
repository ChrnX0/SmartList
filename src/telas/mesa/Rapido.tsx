// Incluir numa linha: escreva e aperte Enter. Ao escrever o nome, aparecem as colunas da lista onde ele vai entrar.
import { useRef, useState, type ReactNode } from 'react';
import { guardarEscrito, useEscrito } from '../../ui/useEscrito';
import { CtxUso, useMesa, useUso, type Pronta } from './contexto';
import { Caixinha, CampoOpcao, Ic, Marca } from './pecas';
import type { Mais, Uso } from './useUso';
import { PEDIDA, UNIDADE } from './valores';

type Textos = Record<string, string>;

/** `onde`: outra visão, com rascunho próprio. `comeca`: o que a visão já preenche. */
export function Rapido({ onde = 'rapido', comeca, mais, vem, rotulo, lugar }: { onde?: string; comeca?: Textos; mais?: Mais; vem?: Pronta; rotulo?: string; lugar?: ReactNode }) {
  const uso = useUso();
  const { abrirJan, atual } = useMesa();
  const { lista, oNome, colunas } = uso;
  const [v, setV] = useEscrito<Textos>(`${atual.eu.uid} ${onde} ${lista.id}`, {});
  const [erros, setErros] = useState<Textos>({});
  const entrada = useRef<HTMLInputElement>(null);
  const abrir = (com: Textos) => abrirJan({ qual: 'item', lista: lista.id, id: null, comeca: com, ...(vem && { vem }) });
  if (oNome?.tipo !== 'texto') return <div className="rapido"><button type="button" className="nr" onClick={() => abrir(comeca ?? {})}><Ic n="mais" g={18} />{rotulo ?? 'Novo item'}</button>{lugar}</div>;
  const viva = !!v[oNome.id]?.trim();
  const cheio = { ...comeca, ...v };
  const textos = viva ? { ...uso.jaVeio(), ...cheio } : {};
  const por = (id: string, t: string) => { setV((x) => ({ ...x, [id]: t })); setErros(({ [id]: _, ...resto }) => resto); };
  function incluir() {
    if (!viva) return;
    const faltam = uso.incluirEscrito(cheio, mais);
    if (faltam) {
      if (Object.keys(faltam).some((id) => id !== PEDIDA && id !== oNome!.id && !colunas.some((c) => c.id === id))) { abrir(cheio); return setV({}); }
      return setErros(faltam);
    }
    // O grupo fica para o próximo: quase sempre se repete.
    setV(Object.fromEntries(Object.entries(v).filter(([id]) => lista.agrupamento[0]?.campoId === id)));
    setErros({});
    entrada.current?.focus();
  }
  const tecla = (e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); incluir(); } if (e.key === 'Escape') { setV({}); setErros({}); } };
  return (
    <div className={`rapido ${viva ? 'viva' : ''}`}>
      <div className="linha-rapida">
        <label className="nr"><Ic n="mais" g={18} /><input ref={entrada} aria-label={rotulo ?? `Novo item em ${lista.nome}`} placeholder={rotulo ?? 'Novo item'} value={v[oNome.id] ?? ''} onChange={(e) => por(oNome.id, e.target.value)} onPaste={(e) => { if (uso.colarVarios(e, comeca ?? {})) setV({}); }} onKeyDown={tecla} /></label>
        {lugar}
      </div>
      {viva && (
        <>
          <div className="campos">
            {colunas.map((c) => {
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
          </div>
          <div className="lado"><button type="button" className="b cheio mini" onClick={incluir}>Incluir</button><button type="button" className="b mini claro" onClick={() => { setV({}); setErros({}); }}>Cancelar</button></div>
        </>
      )}
    </div>
  );
}

/** Onde entra o que se inclui fora de uma lista: a última que a pessoa usou. */
export function useDestino(usos: Uso[]): [Uso | undefined, (u: Uso) => void] {
  const { atual } = useMesa();
  const [id, setId] = useEscrito(`${atual.eu.uid} destino`, '');
  return [usos.find((u) => u.lista.id === id) ?? usos[0], (u) => setId(u.lista.id)];
}

/** O mesmo, numa visão que junta listas: mostra em qual entra, e trocar leva o nome já escrito. */
export function RapidoNaVisao({ qual, usos, comeca, mais, rotulo }: { qual: Pronta; usos: Uso[]; comeca: (u: Uso) => Textos; mais: (u: Uso) => Mais; rotulo: string }) {
  const { atual } = useMesa();
  const [uso, setUso] = useDestino(usos);
  const [de, setDe] = useState<HTMLElement | null>(null);
  if (!uso) return null;
  const guarda = (u: Uso) => `${atual.eu.uid} ${qual} ${u.lista.id}`;
  function trocar(para: Uso) {
    const nome = document.querySelector<HTMLInputElement>('.visao .nr input')?.value;
    if (nome && para.oNome?.tipo === 'texto') { guardarEscrito(guarda(para), { [para.oNome.id]: nome }); guardarEscrito(guarda(uso!), {}); }
    setDe(null);
    setUso(para);
    setTimeout(() => document.querySelector<HTMLElement>('.visao .nr input')?.focus());
  }
  return (
    <CtxUso.Provider value={uso}>
      <Rapido onde={qual} vem={qual} comeca={comeca(uso)} mais={mais(uso)} rotulo={rotulo}
        lugar={<button type="button" className="destino" aria-haspopup="dialog" aria-expanded={!!de} aria-label={`Entra na lista ${uso.lista.nome}. Trocar`} title="Em qual lista entra" onClick={(e) => setDe(de ? null : e.currentTarget)}><Marca lista={uso.lista} g={22} /><span>{uso.lista.nome}</span><Ic n="seta" g={16} /></button>} />
      {de && <Caixinha de={de} titulo="Em qual lista entra" aoFechar={() => setDe(null)}><div className="blocos menu">{usos.map((u) => <button type="button" key={u.lista.id} aria-pressed={u === uso} onClick={() => trocar(u)}><Marca lista={u.lista} g={24} />{u.lista.nome}{u === uso && <Ic n="check" g={18} />}</button>)}</div></Caixinha>}
    </CtxUso.Provider>
  );
}
