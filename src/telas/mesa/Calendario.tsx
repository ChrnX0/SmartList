// A lista num calendário: cada item no dia de um campo de data. Arrastar para outro dia muda a data.
import { useEffect, useState, type DragEvent } from 'react';
import type { Campo, Item } from '../../dominio/tipos';
import { diaDe, diaDoCalendario, maisDias } from '../../dominio/ver';
import { Cartao, classeDaPintura } from './Cartoes';
import { arrasto, comecarArrasto, pararArrasto, useMesa, useUso } from './contexto';
import { corDaLista, dataPorExtenso, Ic } from './pecas';
import { corDaOpcao } from '../../dominio/opcoes';
import { raiaDe } from '../../dominio/ver';
import { MESES } from './valores';

const DIAS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];

/** As semanas que cobrem o mês, de segunda a domingo. */
export function semanasDe(ano: number, mes: number): string[][] {
  const primeiro = new Date(ano, mes, 1, 12);
  const comeco = maisDias(diaDe(primeiro), -((primeiro.getDay() + 6) % 7));
  const ultimo = diaDe(new Date(ano, mes + 1, 0, 12));
  const semanas: string[][] = [];
  for (let d = comeco; d <= ultimo; d = maisDias(d, 7)) semanas.push(Array.from({ length: 7 }, (_, n) => maisDias(d, n)));
  return semanas;
}

export function Calendario() {
  const uso = useUso();
  const { cel, abrirJan, jan } = useMesa();
  const campo = diaDoCalendario(uso.lista, uso.ver);
  const [mes, setMes] = useState(() => uso.hoje.slice(0, 7));
  const [dia, setDia] = useState(uso.hoje);
  const [sobre, setSobre] = useState<string | null>(null);
  const [cheio, setCheio] = useState<string | null>(null); // o dia com todos os itens à mostra
  useEffect(() => { setCheio(null); }, [mes]);
  if (!campo) {
    return (
      <div className="convite">
        <Ic n="calendario" g={28} /><h2>O calendário mostra os itens pelo dia</h2><p>Esta lista ainda não tem um campo de data, como Prazo ou Entrega.</p>
        {uso.configura ? <button type="button" className="b cheio" onClick={() => uso.novoCampo({ nome: 'Prazo', tipo: 'data', pinta: ['@atrasado'] })}><Ic n="mais" />Criar a coluna Prazo</button> : <p>Só quem organiza a empresa cria colunas.</p>}
      </div>
    );
  }
  const [ano, m] = mes.split('-').map(Number) as [number, number];
  const andar = (n: number) => { const d = new Date(ano, m - 1 + n, 1, 12); setMes(diaDe(d).slice(0, 7)); if (cel) setDia(diaDe(d)); };
  const doDia = new Map<string, Item[]>();
  for (const i of uso.vistos) { const v = i.valores[campo.id]; if (typeof v === 'string' && v) doDia.set(v, [...(doDia.get(v) ?? []), i]); }
  const semDia = uso.vistos.filter((i) => !i.valores[campo.id]);
  const novo = (d: string) => abrirJan({ qual: 'item', lista: uso.lista.id, id: null, comeca: d ? { [campo.id]: d } : {} });
  const recebe = (d: string) => ({
    onDragOver: (e: DragEvent) => { const a = arrasto.agora; if (a?.tipo === 'item' && uso.edita) { e.preventDefault(); if (sobre !== d) setSobre(d); } },
    onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setSobre(null); },
    onDrop: () => {
      const a = arrasto.agora;
      setSobre(null);
      pararArrasto();
      if (a?.tipo !== 'item' || (a.item.valores[campo.id] ?? '') === d) return;
      uso.mudarItem(a.item, { valores: { [campo.id]: d || null } }, d ? `${uso.nome(a.item)}: ${campo.nome} em ${dataPorExtenso(d)}` : `${uso.nome(a.item)} ficou sem ${campo.nome}`);
    },
  });
  // A cor da ficha é a do campo que melhor separa os itens, a mesma do quadro.
  const cor = raiaDe(uso.lista, uso.ver, uso.oNome?.id);
  const ficha = (i: Item) => {
    const t = cor?.tipo === 'escolha' ? uso.texto(i, cor) : '';
    return (
      <button type="button" key={i.id} className={`ficha s${t ? corDaOpcao(cor, t) : corDaLista(uso.lista)} ${classeDaPintura(uso, i)} ${jan?.qual === 'item' && jan.id === i.id ? 'sel' : ''}`} draggable={uso.edita} title={uso.nome(i)}
        onDragStart={(e) => comecarArrasto(e, { tipo: 'item', item: i, uso })} onDragEnd={pararArrasto} onClick={() => abrirJan({ qual: 'item', lista: uso.lista.id, id: i.id })}>{uso.nome(i)}</button>
    );
  };
  const topo = (
    <header className="mes">
      <h2 aria-live="polite">{MESES[m - 1]} <span>{ano}</span></h2>
      <button type="button" className="icone" aria-label="Mês anterior" onClick={() => andar(-1)}><Ic n="voltar" /></button>
      <button type="button" className="b mini" onClick={() => { setMes(uso.hoje.slice(0, 7)); setDia(uso.hoje); }}>Hoje</button>
      <button type="button" className="icone" aria-label="Próximo mês" onClick={() => andar(1)}><Ic n="abre" /></button>
      {!cel && <p className="ajuda">Pelo campo <b>{campo.nome}</b>.{uso.edita && ' Arraste um item para mudar o dia.'}</p>}
    </header>
  );
  const semanas = semanasDe(ano, m - 1);
  if (cel) {
    const itens = doDia.get(dia) ?? [];
    return (
      <div className="calendario">
        {topo}
        <div className="grade pequena">
          {DIAS.map((d) => <span key={d} className="semana" aria-hidden="true">{d[0]}</span>)}
          {semanas.flat().map((d) => {
            const n = doDia.get(d)?.length ?? 0;
            return <button type="button" key={d} className={`dia ${d.startsWith(mes) ? '' : 'fora'} ${d === uso.hoje ? 'hoje' : ''}`} aria-pressed={d === dia} aria-label={`${dataPorExtenso(d)}${n ? `, ${n} ${n === 1 ? 'item' : 'itens'}` : ''}`} onClick={() => setDia(d)}>
              <span>{Number(d.slice(8))}</span><i>{Array.from({ length: Math.min(3, n) }, (_, k) => <b key={k} />)}</i></button>;
          })}
        </div>
        <Dia titulo={dia === uso.hoje ? `Hoje, ${dataPorExtenso(dia)}` : dataPorExtenso(dia)} itens={itens} campo={campo} vazio="Nada neste dia." aoIncluir={uso.edita ? () => novo(dia) : undefined} />
        {semDia.length > 0 && <Dia titulo={`Sem ${campo.nome}`} itens={semDia} campo={campo} />}
      </div>
    );
  }
  return (
    <div className="calendario">
      {topo}
      <div className="mes-e-sem">
        <div className="grade" style={{ gridTemplateRows: `auto repeat(${semanas.length}, minmax(104px, 1fr))` }}>
          {DIAS.map((d) => <span key={d} className="semana">{d}</span>)}
          {semanas.flat().map((d) => {
            const itens = doDia.get(d) ?? [];
            const mostra = cheio === d ? itens : itens.slice(0, itens.length > 4 ? 3 : 4);
            return (
              <section key={d} className={`dia ${d.startsWith(mes) ? '' : 'fora'} ${d === uso.hoje ? 'hoje' : ''} ${sobre === d ? 'sobre' : ''}`} aria-label={dataPorExtenso(d)} {...recebe(d)}>
                <header><span>{Number(d.slice(8))}</span>{uso.edita && <button type="button" className="icone peq" aria-label={`Novo item em ${dataPorExtenso(d)}`} title="Novo item neste dia" onClick={() => novo(d)}><Ic n="mais" g={16} /></button>}</header>
                {mostra.map(ficha)}
                {itens.length > mostra.length && <button type="button" className="outros" onClick={() => setCheio(d)}>mais {itens.length - mostra.length}</button>}
              </section>
            );
          })}
        </div>
        {(semDia.length > 0 || uso.edita) && <aside className={`sem-dia ${sobre === '' ? 'sobre' : ''}`} aria-label={`Sem ${campo.nome}`} {...recebe('')}><h3>Sem {campo.nome} <span className="conta">{semDia.length}</span></h3>{semDia.map(ficha)}{semDia.length === 0 && <p className="ajuda">Arraste para cá para tirar a data.</p>}</aside>}
      </div>
    </div>
  );
}

function Dia({ titulo, itens, campo, vazio, aoIncluir }: { titulo: string; itens: Item[]; campo: Campo; vazio?: string; aoIncluir?: () => void }) {
  const uso = useUso();
  return (
    <section className="do-dia">
      <h3>{titulo}</h3>
      {itens.length > 0 ? <ul className="cartoes">{itens.map((i) => <Cartao key={i.id} i={i} uso={uso} colunas={uso.colunas.filter((c) => c !== campo)} />)}</ul> : vazio && <p className="ajuda">{vazio}</p>}
      {aoIncluir && <button type="button" className="link" onClick={aoIncluir}><Ic n="mais" g={18} />Novo item neste dia</button>}
    </section>
  );
}
