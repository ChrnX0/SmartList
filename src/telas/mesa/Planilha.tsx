// Trazer itens de uma planilha, colando ou por arquivo CSV, e baixar os da lista.
import { useMemo, useState } from 'react';
import { buscarItens } from '../../dados/itens';
import { ativos } from '../../dominio/estrutura';
import { situacao } from '../../dominio/item';
import { mostrarQuantidade } from '../../dominio/quantidade';
import type { Campo, Item } from '../../dominio/tipos';
import { useMesa, useUso } from './contexto';
import { separadorDe, separarLinhas, tipoPelosValores } from './colar';
import { contarItens, Folha, Ic } from './pecas';
import { chave, ehDinheiro, novoId } from './valores';
import { useEscrito } from '../../ui/useEscrito';

const MAXIMO = 500;

const aspas = (t: string) => (/[";\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t);

export function Planilha() {
  const uso = useUso();
  const { abrirJan, atual } = useMesa();
  const { lista, oNome, todas, configura } = uso;
  const [texto, setTexto] = useEscrito(`${atual.eu.uid} planilha ${lista.id}`, '');
  const [comNomes, setComNomes] = useState<boolean | null>(null); // nulo: o app decide
  const [destinos, setDestinos] = useState<Record<number, string>>({}); // coluna da planilha → id do campo, "nova" ou ""
  const [erro, setErro] = useState('');
  const fechar = () => abrirJan(null);
  const linhas = useMemo(() => separarLinhas(texto, separadorDe(texto)), [texto]);
  const primeira = linhas[0] ?? [];
  const parecemNomes = primeira.filter((t) => ativos(lista.campos).some((c) => chave(c.nome) === chave(t))).length > 0 || (linhas.length > 1 && primeira.length > 1 && !primeira.some((t) => /\d/.test(t)));
  const temNomes = comNomes ?? parecemNomes;
  const dados = (temNomes ? linhas.slice(1) : linhas).slice(0, MAXIMO);
  const quantas = Math.max(0, ...linhas.map((l) => l.length));
  const nomeDaColuna = (n: number) => (temNomes ? primeira[n]?.trim() : '') || `Coluna ${n + 1}`;
  /** Cada coluna vai para o campo de mesmo nome; sem nomes, na ordem da tela; e, se não há, vira uma nova. */
  function destino(n: number): string {
    if (destinos[n] !== undefined) return destinos[n];
    if (!temNomes) return todas[n]?.id ?? (configura ? 'nova' : '');
    const igual = todas.find((c) => chave(c.nome) === chave(primeira[n] ?? ''));
    if (igual) return igual.id;
    const nomeLivre = !primeira.some((t) => chave(t) === chave(oNome?.nome ?? ''));
    return n === 0 && nomeLivre && oNome ? oNome.id : configura ? 'nova' : '';
  }
  const temONome = Array.from({ length: quantas }, (_, n) => destino(n)).includes(oNome?.id ?? '-');

  async function ler(arquivo: File | undefined) {
    setErro('');
    if (!arquivo) return;
    if (/\.(xlsx?|ods|numbers)$/i.test(arquivo.name)) return setErro('Este arquivo é da planilha inteira. Nela, use Salvar como e escolha CSV, ou selecione as células, copie e cole aqui.');
    const bytes = await arquivo.arrayBuffer();
    const t = new TextDecoder().decode(bytes);
    setTexto(t.includes('\uFFFD') ? new TextDecoder('windows-1252').decode(bytes) : t); // o Excel antigo grava os acentos de outro jeito
    setDestinos({});
  }
  /** A coluna de cada pedaço da linha, e as que ainda vão ser criadas. */
  function paraOnde() {
    const criar: Campo[] = [];
    let temQtd = lista.temQuantidade;
    const campos = Array.from({ length: quantas }, (_, n): Campo | undefined => {
      const d = destino(n);
      if (d !== 'nova') return todas.find((c) => c.id === d);
      const tipo = tipoPelosValores(nomeDaColuna(n), dados.map((l) => l[n] ?? ''), temQtd);
      if (tipo === 'quantidade') temQtd = true;
      const novo: Campo = { id: novoId(), nome: nomeDaColuna(n), tipo, ...(tipo === 'escolha' && { opcoes: [] }), ...(tipo === 'numero' && (ehDinheiro(nomeDaColuna(n)) || dados.some((l) => /R\$/.test(l[n] ?? ''))) && { formato: 'dinheiro' as const }) };
      criar.push(novo);
      return novo;
    });
    return { campos, criar };
  }
  const limpos = useMemo(() => dados.map((l) => l.map((t) => t.replace(/^\s*R\$\s*/, ''))), [linhas, temNomes]);
  const problemas = useMemo(() => { if (!temONome) return []; const { campos, criar } = paraOnde(); return uso.conferirLinhas(limpos, campos, criar); }, [limpos, destinos, temONome, lista]);
  const ruins = problemas.flatMap((p, k) => (p.length > 0 ? [{ k, p }] : []));
  const boas = dados.length - ruins.length;
  const colunaDoNome = Array.from({ length: quantas }, (_, n) => destino(n)).indexOf(oNome?.id ?? '-');
  // As primeiras linhas mostram como fica; as que têm problema aparecem sempre.
  const mostra = dados.map((_, k) => k).filter((k) => k < 4 || problemas[k]?.length).slice(0, 12);
  function trazer() {
    const { campos, criar } = paraOnde();
    const ficam = linhas.filter((_, n) => (temNomes && n === 0) || problemas[n - (temNomes ? 1 : 0)]?.length);
    uso.incluirLinhas(limpos.filter((_, k) => !problemas[k]?.length), campos, {}, criar);
    // O que não entrou fica escrito aqui, para acertar e incluir depois.
    setTexto(ruins.length > 0 ? ficam.map((l) => l.map((t) => (/[\t\n"]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t)).join('\t')).join('\n') : '');
    if (ruins.length === 0) fechar();
    else setDestinos({});
  }
  async function baixar() {
    let itens: Item[] = uso.itens;
    try { itens = await buscarItens({ empresaId: atual.empresa.id, listaId: lista.id }); } catch { /* sem internet: o que está no aparelho */ }
    const cabecalho = todas.flatMap((c) => (c.tipo === 'quantidade' ? [c.nome, 'Unidade', 'Já saiu'] : [c.nome]));
    const linha = (i: Item) => todas.flatMap((c) => (c.tipo === 'quantidade' ? [mostrarQuantidade(i.pedida).replaceAll('.', ''), i.unidade, mostrarQuantidade(i.baixada).replaceAll('.', '')] : [c === oNome ? uso.nome(i) : c.tipo === 'data' ? String(i.valores[c.id] ?? '').split('-').reverse().join('/') : uso.texto(i, c)]));
    const csv = '\uFEFF' + [[...cabecalho, 'Feito'], ...[...itens].sort(uso.comparar).map((i) => [...linha(i), situacao(i).concluido ? 'Sim' : ''])].map((l) => l.map(aspas).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `${lista.nome.replace(/[\\/:*?"<>|]/g, ' ')}.csv` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    fechar();
    uso.avisar(`Planilha com ${contarItens(itens.length)} baixada`);
  }
  return (
    <Folha titulo={`Planilha de ${lista.nome}`} meio aoFechar={fechar} pe={dados.length > 0 && uso.edita && <button type="button" className="b cheio" disabled={!temONome || boas === 0} onClick={trazer}>{ruins.length > 0 && boas > 0 ? `Incluir ${boas === 1 ? 'o item certo' : `os ${boas} certos`}` : `Incluir ${contarItens(dados.length)}`}</button>}>
      <div className="planilha">
        {uso.edita && oNome?.tipo === 'texto' && (
          <div className="campo">
            <label htmlFor="pl">Trazer itens</label>
            <p className="ajuda">Selecione as células na planilha, copie e cole aqui. Ou escolha um arquivo CSV.</p>
            <textarea id="pl" data-foco rows={4} placeholder={'Chocolate\tPicolé\t6\nLimão\tPicolé\t8'} value={texto} onChange={(e) => { setTexto(e.target.value); setDestinos({}); setErro(''); }} />
            <span className="b arquivo"><Ic n="pasta" g={18} />Escolher arquivo<input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" aria-label="Escolher arquivo CSV" onChange={(e) => { void ler(e.target.files?.[0]); e.target.value = ''; }} /></span>
            {erro && <p className="erro" role="alert">{erro}</p>}
          </div>
        )}
        {dados.length + (temNomes ? 1 : 0) > 0 && (
          <>
            <label className="caixa"><input type="checkbox" checked={temNomes} onChange={(e) => { setComNomes(e.target.checked); setDestinos({}); }} />A primeira linha tem os nomes das colunas</label>
            {ruins.length > 0 && (
              <div className="faixa problemas" role="alert"><p><b>{ruins.length === 1 ? '1 linha precisa de acerto' : `${ruins.length} linhas precisam de acerto`}</b></p>
                <ul>{ruins.slice(0, 5).map(({ k, p }) => <li key={k}>Linha {k + 1 + (temNomes ? 1 : 0)}{dados[k]![colunaDoNome]?.trim() && `, ${dados[k]![colunaDoNome]!.trim()}`}. {p.map((x) => x.texto).join('; ')}.</li>)}</ul>
                {ruins.length > 5 && <p>E mais {ruins.length - 5}.</p>}
                <p>Acerte no quadro acima{boas > 0 ? `, ou inclua as outras agora: ${ruins.length === 1 ? 'esta continua' : 'estas continuam'} aqui.` : '.'}</p></div>
            )}
            <div className="campo previa" tabIndex={0} role="region" aria-label="Como as linhas vão entrar">
              <table><thead><tr>{Array.from({ length: quantas }, (_, n) => (
                <th key={n}><select aria-label={`Para onde vai ${nomeDaColuna(n)}`} value={destino(n)} onChange={(e) => setDestinos({ ...destinos, [n]: e.target.value })}>
                  <option value="">Não trazer</option>{todas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}{configura && <option value="nova">Criar {nomeDaColuna(n)}</option>}
                </select></th>))}</tr></thead>
              <tbody>{mostra.map((k) => <tr key={k}>{Array.from({ length: quantas }, (_, n) => <td key={n} className={problemas[k]?.some((p) => p.coluna === n || (p.coluna < 0 && n === 0)) ? 'ruim' : undefined}>{dados[k]![n]}</td>)}</tr>)}</tbody></table>
            </div>
            {dados.length > mostra.length && <p className="ajuda dica">E mais {contarItens(dados.length - mostra.length)}.</p>}
            {!temONome && <p className="erro" role="alert">Diga qual coluna é {oNome?.nome}: é o nome do item.</p>}
            {linhas.length - (temNomes ? 1 : 0) > MAXIMO && <p className="ajuda">Só as {MAXIMO} primeiras linhas entram de uma vez.</p>}
          </>
        )}
        {uso.itens.length > 0 && <div className="campo"><span className="rotulo">Levar para o Excel</span><button type="button" className="b" onClick={() => void baixar()}><Ic n="desce" g={18} />Baixar esta lista</button><p className="ajuda dica">Vão todos os itens, também os feitos. Abre no Excel e no Google Planilhas.</p></div>}
      </div>
    </Folha>
  );
}
