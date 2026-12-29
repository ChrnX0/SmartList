// O menu das listas: fixo no computador e no tablet, tela própria no celular.
import { useState } from 'react';
import { arquivarEspaco, lugarDaLista, mudarJeito, definirCriador, definirPapel, definirPapelEspaco, ordenarEspaco, renomearEspaco, useEspacos, useListas, useSituacaoListas } from '../../dados/listas';
import { useSituacao } from '../../dados/empresa';
import { importante } from '../../dominio/dia';
import { erroNoNome, NOME_MAXIMO } from '../../dominio/nome';
import { nomeDoPapel, PAPEL_SUGERIDO_NAS_PUXADAS, puxadasSemPapel } from '../../dominio/permissao';
import type { Espaco, Lista } from '../../dominio/tipos';
import { Foto } from '../../ui/Foto';
import { irPara, useRota } from '../../ui/rota';
import { nomeDe } from '../pessoas/Papeis';
import { arrasto, comecarArrasto, pararArrasto, useMesa, type Pronta } from './contexto';
import { ConvidarDeFora, Gente } from './Janelas';
import { Caixinha, Folha, Ic, Marca, useAbrePop } from './pecas';
import { passarParaPasta, pousarLista } from './pastas';
import { useUsos } from './Fontes';
import { Achados, PRONTAS, useContagens, useTemPessoa } from './Prontas';

export function Lateral() {
  const { cel, pastas, listas, abrirJan, atual, pop, abrirPop, avisar, busca, setBusca } = useMesa();
  const usos = useUsos();
  const contagens = useContagens();
  const temPessoa = useTemPessoa();
  const abre = useAbrePop();
  const rota = useRota();
  const espacos = useEspacos();
  const { empresas } = useSituacao();
  const { confirmado } = useSituacaoListas();
  const todas = useListas();
  const arquivadas = todas.filter((l) => l.arquivada);
  const pastasArquivadas = atual.eu.organizador ? espacos.filter((e) => e.arquivado && !listas.some((l) => l.espacoId === e.id)) : [];
  const [sobre, setSobre] = useState<string | null>(null);
  const [verArq, setVerArq] = useState(false);
  const { eu } = atual;
  const cria = pastas.some((p) => p.podeCriar) || (eu.organizador && espacos.length === 0);
  const [, onde, id] = rota.split(/[/?]/);
  const aqui = (certo: boolean) => (certo && !busca.trim() ? 'page' as const : undefined);

  /** A lista arrastada e a metade da linha em que ela está: antes ou depois. */
  const movendo = () => { const a = arrasto.agora; return a?.tipo === 'lista' ? listas.find((l) => l.id === a.id) : undefined; };
  const lado = (e: React.DragEvent) => { const r = e.currentTarget.getBoundingClientRect(); return e.clientY < r.top + r.height / 2 ? 'antes' as const : 'depois' as const; };
  /** Item solto numa lista do menu, ou lista solta numa pasta ou junto de outra lista. */
  function soltarNaLista(para: Lista) {
    const a = arrasto.agora;
    setSobre(null);
    pararArrasto();
    if (a?.tipo === 'item' && a.uso.lista.id !== para.id) {
      const leva = a.uso.casar(a.item, para);
      if (typeof leva === 'string') return avisar(leva);
      if (leva.sobra.length > 0) return abrirJan({ qual: 'levar', lista: a.uso.lista.id, leva });
      return a.uso.levar(leva, false);
    }
  }
  function soltarNaPasta(p: Espaco | undefined) {
    const a = arrasto.agora;
    setSobre(null);
    pararArrasto();
    const l = a?.tipo === 'lista' ? listas.find((x) => x.id === a.id) : undefined;
    if (!l || !p || l.espacoId === p.id) return;
    const ultima = listas.filter((x) => x.espacoId === p.id).at(-1);
    if (ultima) mudarJeito(l, { lugar: lugarDaLista(ultima) + 1 });
    passarParaPasta(l, p, espacos, { atual, avisar });
  }
  const doMenu = (l: Lista) => usos.find((u) => u.lista.id === l.id);
  // No celular há lugar para dizer o que falta em cada lista, sem abrir.
  function espia(l: Lista): string {
    const u = doMenu(l);
    if (!u || u.dados.esperandoNomes) return '';
    const nomes = u.abertos.slice(0, 3).map(u.nome).join(', ');
    return nomes ? `${nomes}${u.abertos.length > 3 ? '…' : ''}` : u.dados.situacao === 'carregando' ? '' : 'Nada em aberto';
  }
  function conta(l: Lista) {
    const u = doMenu(l);
    const n = u?.comBaixa ? u.abertos.filter((i) => !u.paradas.has(i.id)).length : 0;
    return n > 0 && <em aria-label={`${n} em aberto`}>{n}{u!.haMais && '+'}</em>;
  }
  /** Soltar um item no Meu Dia ou em Importante faz o mesmo que o botão dele. */
  const recebe = (p: Pronta) => { const a = arrasto.agora; return a?.tipo === 'item' && ((p === 'dia' && a.uso.comBaixa && !a.uso.noDia(a.item)) || (p === 'importante' && a.uso.edita && !importante(a.item))) ? a : null; };
  const pronta = (p: Pronta) => (
    <li key={p}>
      <button type="button" className={`ir pronta p-${p} ${sobre === p ? 'sobre' : ''}`} aria-current={aqui(onde === PRONTAS[p].rota.slice(1) || (p === 'dia' && !cel && !onde))} onClick={() => irPara(p === 'dia' && !cel ? '/' : PRONTAS[p].rota)}
        onDragOver={(e) => { if (recebe(p)) { e.preventDefault(); setSobre(p); } }} onDragLeave={() => setSobre(null)} onDrop={() => { const a = recebe(p); setSobre(null); pararArrasto(); if (a) (p === 'dia' ? a.uso.virarDia(a.item) : a.uso.estrelar(a.item)); }}>
        <Ic n={PRONTAS[p].icone} g={cel ? 22 : 19} /><span className="nm">{PRONTAS[p].nome}</span>{contagens[p] > 0 && <em aria-label={`${contagens[p]} em aberto`}>{contagens[p]}</em>}
      </button>
    </li>
  );
  const linha = (l: Lista) => (
    <li key={l.id}>
      <button type="button" id={`lista-${l.id}`} className={`ir ${sobre === l.id ? 'sobre' : sobre === `antes ${l.id}` ? 'antes' : sobre === `depois ${l.id}` ? 'depois' : ''}`} draggable={!cel && eu.organizador && !l.arquivada} aria-current={aqui(onde === 'lista' && id === l.id)} title={l.nome} onClick={() => irPara(`/lista/${l.id}`)}
        onDragStart={(e) => comecarArrasto(e, { tipo: 'lista', id: l.id })} onDragEnd={pararArrasto}
        onDragOver={(e) => { const a = arrasto.agora; if (a?.tipo === 'item' && a.uso.lista.id !== l.id && !l.arquivada) { e.preventDefault(); e.stopPropagation(); setSobre(l.id); } else if (movendo() && !l.arquivada) { e.preventDefault(); e.stopPropagation(); setSobre(`${lado(e)} ${l.id}`); } }} onDragLeave={() => setSobre(null)}
        onDrop={(e) => { if (arrasto.agora?.tipo === 'item') { e.stopPropagation(); soltarNaLista(l); return; } const m = movendo(); if (m && !l.arquivada) { e.stopPropagation(); setSobre(null); pararArrasto(); pousarLista(m, l, lado(e), listas, espacos, { atual, avisar }); } }}>
        <Marca lista={l} g={cel ? 40 : 26} /><span className="nm">{l.nome}{cel && <small>{espia(l)}</small>}</span>{conta(l)}
      </button>
    </li>
  );
  return (
    <nav id="lateral" className="lateral" aria-label="Listas">
      <button type="button" className="pular" onClick={() => document.getElementById('titulo')?.focus()}>Pular para o conteúdo</button>
      <header>
        <button type="button" className="casa" onClick={() => irPara('/')}><span className="logo" aria-hidden="true"><Ic n="check" g={17} /></span><span><b>SmartList</b><small>{atual.empresa.nome}</small></span></button>
      </header>
      {listas.length > 0 && <label className="busca"><Ic n="busca" g={18} /><input type="search" aria-label="Buscar em tudo" placeholder="Buscar em tudo" enterKeyHint="search" value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setBusca(''); if (e.key === 'Enter') e.currentTarget.blur(); }} />{busca && <button type="button" className="icone peq" aria-label="Limpar a busca" title="Limpar" onClick={() => setBusca('')}><Ic n="fechar" g={17} /></button>}</label>}
      {cel && busca.trim() ? <div className="rola"><Achados /></div> : <div className="rola">
        {listas.length > 0 && <ul className="prontas" aria-label="Visões prontas">{(Object.keys(PRONTAS) as Pronta[]).filter((p) => p !== 'mim' || temPessoa).map(pronta)}</ul>}
        <button type="button" className="ir todas" aria-current={aqui(onde === 'quadro')} onClick={() => irPara('/quadro')}><Ic n="quadro" g={cel ? 22 : 19} /><span className="nm">Todas as listas{cel && <small>Uma ao lado da outra</small>}</span>{cel && <Ic n="abre" g={18} />}</button>
        {pastas.map(({ pasta, listas: dela }) => {
          const espaco = espacos.find((e) => e.id === pasta.id);
          return (
            <section key={pasta.id} aria-label={pasta.nome} className={sobre === `p${pasta.id}` ? 'sobre' : ''} onDragOver={(e) => { if (arrasto.agora?.tipo === 'lista') { e.preventDefault(); setSobre(`p${pasta.id}`); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setSobre(null); }} onDrop={() => soltarNaPasta(espaco)}>
              {(pastas.length > 1 || eu.organizador) && (
                <h2>
                  <button type="button" className="ir" aria-current={aqui(onde === 'pasta' && id === pasta.id)} title={`Ver só as listas de ${pasta.nome}`} onClick={() => irPara(`/pasta/${pasta.id}`)}><Ic n="pasta" g={16} /><span className="nm">{pasta.nome}</span></button>
                  {eu.organizador && espaco && <button type="button" className="icone peq" aria-label={`Opções da pasta ${pasta.nome}`} onClick={abre({ qual: 'pasta', id: pasta.id } as never)}><Ic n="pontos" g={18} /></button>}
                </h2>
              )}
              <ul>{dela.map(linha)}</ul>
              {dela.length === 0 && <p className="ajuda">Pasta vazia.</p>}
            </section>
          );
        })}
        {eu.organizador && (confirmado || espacos.length > 0) && <button type="button" className="ir fraca" onClick={() => abrirJan({ qual: 'pasta' })}><Ic n="mais" g={18} /><span className="nm">Nova pasta</span></button>}
        {arquivadas.length + pastasArquivadas.length > 0 && (
          <>
            <button type="button" className="ir fraca" aria-expanded={verArq} onClick={() => setVerArq(!verArq)}><Ic n="caixa" g={18} /><span className="nm">Arquivadas</span><em>{arquivadas.length + pastasArquivadas.length}</em></button>
            {verArq && <ul>{arquivadas.map(linha)}{pastasArquivadas.map((p) => <li key={p.id}><button type="button" className="ir fraca" title="Trazer a pasta de volta" onClick={() => { arquivarEspaco(p, false); avisar(`Pasta ${p.nome} de volta`); }}><Ic n="pasta" g={18} /><span className="nm">{p.nome}<small>Trazer de volta</small></span></button></li>)}</ul>}
          </>
        )}
      </div>}
      {cria && <button type="button" className="ir nova-lista" onClick={() => abrirJan({ qual: 'nova' })}><Ic n="mais" g={20} /><span className="nm">Nova lista</span></button>}
      <button type="button" className="ir equipe" aria-current={aqui(onde === 'equipe')} onClick={() => irPara('/equipe')}><Foto membro={{ ...eu, nome: nomeDe(eu) }} /><span className="nm">Equipe e conta<small>{empresas.length > 1 ? `${nomeDe(eu)}. Trocar de empresa` : nomeDe(eu)}</small></span></button>
      {pop?.qual === 'pasta' && espacos.some((e) => e.id === pop.id) && <Caixinha de={pop.el} titulo="Esta pasta" aoFechar={() => abrirPop(null)}><MenuDaPasta pasta={espacos.find((e) => e.id === pop.id)!} /></Caixinha>}
    </nav>
  );
}

function MenuDaPasta({ pasta }: { pasta: Espaco }) {
  const { abrirJan, abrirPop, listas, avisar } = useMesa();
  const espacos = useEspacos().filter((e) => !e.arquivado);
  const [nome, setNome] = useState(pasta.nome);
  const [erro, setErro] = useState<string | null>(null);
  const n = espacos.findIndex((e) => e.id === pasta.id);
  const e = (f: () => void) => () => { abrirPop(null); f(); };
  function renomear() {
    if (nome.trim() === pasta.nome) return;
    const falta = erroNoNome(nome, 'da pasta');
    if (falta) { setErro(falta); return setNome(pasta.nome); }
    renomearEspaco(pasta, nome);
  }
  const temLista = listas.some((l) => l.espacoId === pasta.id);
  const andar = (p: -1 | 1) => () => { const [a, b] = p < 0 ? [espacos[n - 2], espacos[n - 1]] : [espacos[n + 1], espacos[n + 2]]; ordenarEspaco(pasta, a && b ? (a.ordem + b.ordem) / 2 : a ? a.ordem + 1 : b!.ordem - 1); };
  return (
    <div className="blocos menu">
      <div className="campo"><label htmlFor="pn">Nome da pasta</label><input id="pn" value={nome} maxLength={NOME_MAXIMO} onChange={(ev) => { setNome(ev.target.value); setErro(null); }} onBlur={renomear} onKeyDown={(ev) => { if (ev.key === 'Enter') { renomear(); abrirPop(null); } }} />{erro && <p className="erro" role="alert">{erro}</p>}</div>
      <button type="button" onClick={e(() => abrirJan({ qual: 'nova', pasta: pasta.id }))}><Ic n="mais" />Nova lista nesta pasta</button>
      <button type="button" onClick={e(() => abrirJan({ qual: 'pasta-gente', pasta: pasta.id }))}><Ic n="gente" />Compartilhar a pasta inteira</button>
      {espacos.length > 1 && <div className="par"><button type="button" disabled={n <= 0} onClick={andar(-1)}><Ic n="sobe" />Subir</button><button type="button" disabled={n === espacos.length - 1} onClick={andar(1)}><Ic n="desce" />Descer</button></div>}
      <button type="button" className="perigo" disabled={temLista} onClick={e(() => { arquivarEspaco(pasta, true); avisar(`Pasta ${pasta.nome} arquivada`, { rotulo: 'Desfazer', fazer: () => arquivarEspaco(pasta, false) }); })}><Ic n="caixa" />Arquivar pasta{temLista && <small>Tire as listas dela primeiro</small>}</button>
    </div>
  );
}

/** Quem usa todas as listas de uma pasta, e quem pode criar listas nela. */
export function JanPastaGente({ pasta }: { pasta: Espaco }) {
  const { abrirJan, atual, avisar } = useMesa();
  const listas = useListas();
  const pedidos = [...atual.membros.values()].filter((m) => !m.organizador && pasta.criadores.includes(m.uid))
    .flatMap((m) => puxadasSemPapel(pasta.id, listas, m, pasta.papeis[m.uid] ?? null).map((x) => ({ m, ...x })));
  return (
    <Folha titulo={`Compartilhar a pasta ${pasta.nome}`} aoFechar={() => abrirJan(null)}>
      <p className="ajuda">Quem está aqui usa todas as listas desta pasta, também as que forem criadas depois.</p>
      <Gente acessos={pasta.papeis} aoMudar={(uid, p) => { definirPapelEspaco(pasta, uid, p); if (!p) { definirCriador(pasta, uid, false); avisar(`${nomeDe(atual.membros.get(uid)!)} não usa mais a pasta ${pasta.nome}`); } }}
        extra={(uid) => <label className="caixa mini"><input type="checkbox" checked={pasta.criadores.includes(uid)} onChange={(e) => definirCriador(pasta, uid, e.target.checked)} />Pode criar listas aqui</label>} />
      {PAPEL_SUGERIDO_NAS_PUXADAS && pedidos.map(({ m, lista, campos }) => (
        <p key={m.uid + lista.id} className="faixa">Para {nomeDe(m)} duplicar listas com {new Intl.ListFormat('pt-BR').format(campos)}, precisa ver a lista {lista.nome}. <button type="button" className="limpa" onClick={() => definirPapel(lista, m.uid, PAPEL_SUGERIDO_NAS_PUXADAS)}>Deixar ver, como {nomeDoPapel(PAPEL_SUGERIDO_NAS_PUXADAS!)}</button></p>
      ))}
      <ConvidarDeFora para={{ espaco: pasta }} />
    </Folha>
  );
}
