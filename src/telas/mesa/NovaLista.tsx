// Criar uma lista: o nome basta. Como ver, a pasta e as colunas de partida são escolhas com um padrão pronto.
import { useRef, useState } from 'react';
import { criarEspaco, criarLista, useEspacos } from '../../dados/listas';
import { incluirCampo, type Estrutura } from '../../dominio/estrutura';
import { MODELOS } from '../../dominio/modelos';
import { erroNoNome, NOME_MAXIMO } from '../../dominio/nome';
import type { Jeito, Modo } from '../../dominio/tipos';
import { servemDeRaia } from '../../dominio/ver';
import { irPara } from '../../ui/rota';
import { recem, useMesa } from './contexto';
import { Ic, Marca } from './pecas';
import type { NomeIcone } from './tracos';
import { chave, novoId } from './valores';
import { useEscrito } from '../../ui/useEscrito';

type Base = keyof typeof MODELOS;
const PRONTAS: { base: Base; nome: string; icone: NomeIcone; tem: string }[] = [
  { base: 'pedidoLoja', nome: 'Pedido', icone: 'sorvete', tem: 'Produto, tipo, subtipo e quantidade' },
  { base: 'compras', nome: 'Compras', icone: 'carrinho', tem: 'Insumo, categoria, fornecedor e quantidade' },
  { base: 'tarefas', nome: 'Tarefas', icone: 'lista', tem: 'Tarefa, situação, responsável e prazo' },
  { base: 'manutencao', nome: 'Manutenção', icone: 'chave', tem: 'Serviço, local, prioridade e responsável' },
  { base: 'pedidoCliente', nome: 'Encomendas', icone: 'caixa', tem: 'Produto, cliente, entrega e quantidade' },
];
const JEITOS: { modo: Modo; nome: string; explica: string }[] = [
  { modo: 'lista', nome: 'Lista', explica: 'Escreva e risque' }, { modo: 'tabela', nome: 'Tabela', explica: 'Colunas, como planilha' }, { modo: 'quadro', nome: 'Quadro', explica: 'Arraste entre colunas' },
  { modo: 'galeria', nome: 'Galeria', explica: 'Um cartão por item' }, { modo: 'calendario', nome: 'Calendário', explica: 'Cada item no seu dia' },
];
const EM_BRANCO: Estrutura = { campos: [{ id: 'nome', nome: 'Item', tipo: 'texto' }], agrupamento: [], temQuantidade: false, unidades: [] };

/** O desenho de cada jeito de ver, para escolher de relance. */
export const Miniatura = ({ modo }: { modo: Modo }) => (
  <svg className="mini-ver" viewBox="0 0 96 56" aria-hidden="true">
    {modo === 'quadro' ? [0, 1, 2].map((k) => <g key={k}><rect x={6 + k * 30} y="5" width="24" height="46" rx="4" className="m1" /><rect x={9 + k * 30} y="9" width="12" height="4" rx="2" className={`mc${k}`} />{Array.from({ length: 3 - k }, (_, n) => <rect key={n} x={9 + k * 30} y={17 + n * 11} width="18" height="8" rx="2" className="m2" />)}</g>)
      : modo === 'lista' ? [0, 1, 2, 3].map((k) => <g key={k}><circle cx="12" cy={10 + k * 12} r="3.6" className={`mc${k % 3}`} /><rect x="21" y={8 + k * 12} width={[44, 34, 52, 28][k]} height="4" rx="2" className="m2" /></g>)
      : modo === 'tabela' ? [0, 1, 2, 3].map((k) => <g key={k}><rect x="6" y={5 + k * 12} width="84" height="10" rx="3" className="m1" /><rect x="11" y={8.5 + k * 12} width={[34, 26, 38, 22][k]} height="3" rx="1.5" className="m2" /><rect x="66" y={7.5 + k * 12} width="19" height="5" rx="2.5" className={`mc${k % 3}`} /></g>)
      : modo === 'galeria' ? [0, 1, 2, 3, 4, 5].map((k) => <g key={k}><rect x={6 + (k % 3) * 30} y={5 + Math.floor(k / 3) * 25} width="24" height="21" rx="4" className="m1" /><rect x={9 + (k % 3) * 30} y={9 + Math.floor(k / 3) * 25} width="15" height="3" rx="1.5" className="m2" /><rect x={9 + (k % 3) * 30} y={16 + Math.floor(k / 3) * 25} width="11" height="5" rx="2.5" className={`mc${k % 3}`} /></g>)
      : <><rect x="6" y="5" width="84" height="46" rx="4" className="m1" />{[1, 2, 3, 4].map((k) => <path key={k} d={`M${6 + k * 16.8} 5v46`} className="ml" />)}{[1, 2].map((k) => <path key={k} d={`M6 ${5 + k * 15.3}h84`} className="ml" />)}{[[9, 10, 0], [43, 25, 1], [59.5, 41, 2], [26, 41, 0]].map(([x, y, c]) => <rect key={x} x={x} y={y} width="11" height="5" rx="2" className={`mc${c}`} />)}</>}
  </svg>
);

export function NovaLista({ pasta, aoCriar }: { pasta?: string; aoCriar?: () => void }) {
  const { listas, atual, pastas, cel } = useMesa();
  const espacos = useEspacos().filter((e) => !e.arquivado && (atual.eu.organizador || e.criadores.includes(atual.eu.uid)));
  const [r, setR] = useEscrito(`${atual.eu.uid} nova-lista`, { nome: '', modo: 'lista' as Modo, de: '' }); // `de`: "m:pedidoLoja" ou "l:<id da lista>"
  const { nome, modo, de } = r;
  const [setNome, setModo, setDe] = [(x: string) => setR((a) => ({ ...a, nome: x })), (x: Modo) => setR((a) => ({ ...a, modo: x })), (x: string) => setR((a) => ({ ...a, de: x }))];
  const [p, setP] = useState(pasta ?? espacos[0]?.id ?? '');
  const [erro, setErro] = useState<string | null>(null);
  const campo = useRef<HTMLInputElement>(null);
  const espaco = espacos.find((e) => e.id === p) ?? espacos[0];

  function criar() {
    const falta = erroNoNome(nome, 'da lista');
    if (falta) { setErro(falta); return campo.current?.focus(); }
    const pronta = PRONTAS.find((m) => de === `m:${m.base}`);
    const igual = listas.find((l) => de === `l:${l.id}`);
    const deOutra: Estrutura | null = igual ? { campos: igual.campos.filter((c) => !c.removido), agrupamento: igual.agrupamento, unidades: igual.unidades, temQuantidade: igual.temQuantidade } : null;
    let base = structuredClone(deOutra ?? (pronta ? MODELOS[pronta.base] : EM_BRANCO)) as Estrutura;
    // Quadro e calendário precisam de uma coluna para se dividir: já nasce com ela.
    if (modo === 'quadro' && servemDeRaia(base).length === 0) base = incluirCampo(base, { id: novoId(), nome: 'Situação', tipo: 'escolha', opcoes: ['A fazer', 'Fazendo', 'Esperando'], cores: { 'A fazer': 5, Fazendo: 2, Esperando: 3 } });
    if (modo === 'calendario' && !base.campos.some((c) => c.tipo === 'data')) base = incluirCampo(base, { id: novoId(), nome: 'Prazo', tipo: 'data', pinta: ['@atrasado'] });
    const { lugar: _, modo: __, ...cara } = igual?.jeito ?? {};
    const jeito: Jeito = { cor: listas.length % 8, ...cara, ...(pronta && { icone: pronta.icone }), ...(modo !== 'lista' && { modo }) };
    const id = criarLista(espaco?.id ?? criarEspaco('Geral'), nome, base, jeito);
    setR({ nome: '', modo: 'lista', de: '' });
    if (de !== 'planilha') recem.lista = id;
    aoCriar?.();
    irPara(`/lista/${id}${de === 'planilha' ? '?planilha' : ''}`);
  }
  const escolher = (x: string, sugestao: string) => {
    const liga = de !== x;
    setDe(liga ? x : '');
    if (liga && sugestao && (!nome.trim() || PRONTAS.some((m) => chave(m.nome) === chave(nome)))) { setNome(sugestao); setErro(null); }
  };
  return (
    <div className="nova-form">
      <div className="campo"><label htmlFor="nl">Nome da lista</label><input id="nl" ref={campo} autoFocus data-foco maxLength={NOME_MAXIMO} autoComplete="off" aria-invalid={!!erro} placeholder="Ex.: Pedido da semana" value={nome} onChange={(e) => { setNome(e.target.value); setErro(null); }} onKeyDown={(e) => { if (e.key === 'Enter') criar(); }} />{erro && <p className="erro" role="alert">{erro}</p>}</div>
      <div className="campo"><span className="rotulo">Como quer ver</span>
        <div className="jeitos" role="group" aria-label="Como quer ver">{JEITOS.filter((j) => !cel || j.modo !== 'tabela').map((j) => <button type="button" key={j.modo} aria-pressed={modo === j.modo} onClick={() => setModo(j.modo)}><Miniatura modo={j.modo} /><span>{j.nome}<small>{j.explica}</small></span></button>)}</div>
        <p className="ajuda dica">É a mesma lista: dá para trocar quando quiser.</p></div>
      <div className="campo"><span className="rotulo">Começar com quais colunas</span>
        <div className="modelos" role="group" aria-label="Começar com quais colunas">
          <button type="button" aria-pressed={de === ''} onClick={() => setDe('')}><Ic n="mais" /><span>Em branco<small>Só o nome do item. O resto você cria</small></span></button>
          <button type="button" aria-pressed={de === 'planilha'} onClick={() => setDe('planilha')}><Ic n="tabela" /><span>De uma planilha<small>Cole do Excel ou escolha um CSV</small></span></button>
          {PRONTAS.map((m) => <button type="button" key={m.base} aria-pressed={de === `m:${m.base}`} onClick={() => escolher(`m:${m.base}`, m.nome)}><Ic n={m.icone} /><span>{m.nome}<small>{m.tem}</small></span></button>)}
        </div></div>
      {listas.length > 0 && <div className="campo"><span className="rotulo">Ou com as mesmas de uma lista sua</span><div className="escolher">{listas.slice(0, 12).map((l) => <button type="button" key={l.id} className="opcao neutra" aria-pressed={de === `l:${l.id}`} onClick={() => escolher(`l:${l.id}`, '')}><Marca lista={l} g={20} />{l.nome}</button>)}</div></div>}
      {pastas.length > 0 && espacos.length > 1 && <div className="campo"><label htmlFor="np">Pasta</label><select id="np" value={espaco?.id} onChange={(e) => setP(e.target.value)}>{espacos.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</select></div>}
      <div className="fixo"><button type="button" className="b cheio grande" onClick={criar}>Criar lista</button></div>
    </div>
  );
}

export function NovaPasta({ aoCriar }: { aoCriar: () => void }) {
  const { atual, avisar, cel } = useMesa();
  const [nome, setNome] = useEscrito(`${atual.eu.uid} nova-pasta`, '');
  const [erro, setErro] = useState<string | null>(null);
  function criar() {
    const falta = erroNoNome(nome, 'da pasta');
    if (falta) return setErro(falta);
    criarEspaco(nome);
    avisar(`Pasta ${nome.trim()} criada. ${cel ? 'Para pôr uma lista nela, toque no nome da lista' : 'Arraste listas para ela'}`);
    setNome('');
    aoCriar();
  }
  return (
    <div className="blocos form"><p className="ajuda">Uma pasta junta as listas de um lugar ou de um assunto. Dá para compartilhar todas de uma vez.</p>
      <div className="campo"><label htmlFor="pp">Nome da pasta</label><input id="pp" autoFocus data-foco maxLength={NOME_MAXIMO} placeholder="Ex.: Loja B" value={nome} aria-invalid={!!erro} onChange={(e) => { setNome(e.target.value); setErro(null); }} onKeyDown={(e) => { if (e.key === 'Enter') criar(); }} />{erro && <p className="erro" role="alert">{erro}</p>}</div>
      <button type="button" className="b cheio" onClick={criar}>Criar pasta</button></div>
  );
}
