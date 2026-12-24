import type { ReactNode } from 'react';
import { corDaOpcao, opcoesDe } from '../../dominio/opcoes';
import type { Item, Lista, NivelGrupo } from '../../dominio/tipos';
import { chaveNivel, mudado, niveisDe, niveisParaVer, resumo, servePraOrdenar, TUDO, type Ver } from '../../dominio/ver';
import { Botao } from '../../ui/Botao';
import { Escolha } from '../../ui/Campo';
import cores from '../../ui/Cores.module.css';
import { Folha } from '../../ui/Folha';
import { Icone } from '../../ui/Icone';
import opcoes from '../../ui/Opcoes.module.css';
import estilos from './FolhaVer.module.css';
import { contar } from './textos';

/** Põe no fim, ou tira se já está. */
const virar = (lista: string[], o: string) => (lista.includes(o) ? lista.filter((x) => x !== o) : [...lista, o]);
export const SENTIDOS: Record<string, [string, string]> = {
  texto: ['de A a Z', 'de Z a A'], numero: ['menor primeiro', 'maior primeiro'], data: ['mais cedo primeiro', 'mais tarde primeiro'], escolha: ['na ordem das opções', 'na ordem contrária'],
};

/** Os campos de escolha com o que dá para mostrar em cada um. */
export const filtraveis = (lista: Lista, itens: Item[]) =>
  lista.campos.filter((c) => c.tipo === 'escolha' && !c.removido).map((campo) => ({ campo, opcoes: opcoesDe(campo, { agrupamento: [] }, itens, {}) })).filter((f) => f.opcoes.length > 0);

interface Props { lista: Lista; itens: Item[]; ver: Ver; aberta: boolean; mostrando: number; nomeNivel: (n: NivelGrupo) => string; aoMudar: (v: Ver) => void; aoFechar: () => void }

/** Filtrar, ordenar, dividir em grupos e esconder campos. Cada toque já vale na lista atrás. */
export function FolhaVer({ lista, itens, ver, aberta, mostrando, nomeNivel, aoMudar, aoFechar }: Props) {
  const grupos = niveisDe(ver, lista).map(chaveNivel);
  const niveis = niveisParaVer(lista);
  const campos = lista.campos.filter((c) => !c.removido && c.tipo !== 'quantidade');
  const nome = campos.find((c) => c.tipo === 'texto' || c.tipo === 'referencia'); // sempre aparece
  const outros = campos.filter((c) => c !== nome && !grupos.includes(`${c.id}/`)); // o que divide a lista já está no título do grupo
  const pilula = (ligada: boolean, cor: string, texto: string, aoTocar: () => void) => (
    <button type="button" key={texto} aria-pressed={ligada} className={`${opcoes.opcao} ${cor}`} onClick={aoTocar}>{ligada && <Icone nome="check" />}{texto}</button>
  );
  return (
    <Folha aberta={aberta} titulo="Filtrar e organizar" aoFechar={aoFechar}>
      {aberta && <div className={estilos.folha}>
        <p className={estilos.apoio}>Muda só o jeito de ver, e só para você neste aparelho. Os itens continuam iguais.</p>
        {filtraveis(lista, itens).map(({ campo, opcoes: todas }) => (
          <fieldset key={campo.id} className={opcoes.campo}>
            <legend>Mostrar só, em {campo.nome}</legend>
            <div className={opcoes.opcoes}>{todas.map((o) => pilula(!!ver.so[campo.id]?.includes(resumo(o)), cores[`cor${corDaOpcao(campo, o)}`]!, o, () => aoMudar({ ...ver, so: { ...ver.so, [campo.id]: virar(ver.so[campo.id] ?? [], resumo(o)) } })))}</div>
          </fieldset>
        ))}
        <Escolha rotulo="Ordenar por" valor={ver.ordem ? `${ver.ordem.campoId}/${Number(ver.ordem.desc)}` : ''}
          opcoes={[{ id: '', nome: 'Nome, de A a Z' }, ...lista.campos.filter(servePraOrdenar).flatMap((c) => SENTIDOS[c.tipo]!.map((s, i) => ({ id: `${c.id}/${i}`, nome: `${c.nome}, ${s}` })))]}
          aoEscolher={(o) => { const [campoId, desc] = o.split('/'); aoMudar({ ...ver, ordem: campoId ? { campoId, desc: desc === '1' } : null }); }} />
        {niveis.length > 0 && (
          <fieldset className={opcoes.campo}>
            <legend>Dividir em grupos por</legend>
            <div className={opcoes.opcoes}>{niveis.map((n) => { const k = chaveNivel(n); return pilula(grupos.includes(k), opcoes.neutra!, `${grupos.length > 1 && grupos.includes(k) ? `${grupos.indexOf(k) + 1}. ` : ''}${nomeNivel(n)}`, () => aoMudar({ ...ver, grupos: virar(grupos, k) })); })}</div>
          </fieldset>
        )}
        {outros.length > 0 && (
          <fieldset className={opcoes.campo}>
            <legend>Mostrar no item</legend>
            <div className={opcoes.opcoes}>{outros.map((c) => pilula(!ver.esconde.includes(c.id), opcoes.neutra!, c.nome, () => aoMudar({ ...ver, esconde: virar(ver.esconde, c.id) })))}</div>
          </fieldset>
        )}
        <div className={estilos.pe}>
          {mudado(ver) && <Botao onClick={() => aoMudar(TUDO)}>Limpar</Botao>}
          <Botao principal onClick={aoFechar}>Ver {contar(mostrando)}</Botao>
        </div>
      </div>}
    </Folha>
  );
}

/** Um nome para a visão, tirado do filtro ligado. */
export const nomeSugerido = (lista: Lista, itens: Item[], ver: Ver): string => {
  const ligadas = filtraveis(lista, itens).flatMap(({ campo, opcoes: todas }) => todas.filter((o) => ver.so[campo.id]?.includes(resumo(o))));
  return ligadas.length === 1 || ligadas.length === 2 ? `Só ${ligadas.join(' e ')}` : '';
};

/** O que está ligado agora, à vista acima dos itens. Tocar tira. `children`: o que fazer com o conjunto. */
export function FaixaVer({ lista, itens, ver, aoMudar, children }: Pick<Props, 'lista' | 'itens' | 'ver' | 'aoMudar'> & { children: ReactNode }) {
  const ligadas = filtraveis(lista, itens).flatMap(({ campo, opcoes: todas }) => todas.filter((o) => ver.so[campo.id]?.includes(resumo(o))).map((o) => ({ campo, o })));
  return (
    <div className={estilos.faixa} role="group" aria-label="Filtros ligados">
      {ligadas.map(({ campo, o }) => (
        <button type="button" key={campo.id + o} aria-label={`Tirar o filtro ${o}`} className={`${opcoes.opcao} ${cores[`cor${corDaOpcao(campo, o)}`]}`}
          onClick={() => aoMudar({ ...ver, so: { ...ver.so, [campo.id]: ver.so[campo.id]!.filter((x) => x !== resumo(o)) } })}>{o}<Icone nome="fechar" /></button>
      ))}
      {children}
    </div>
  );
}
