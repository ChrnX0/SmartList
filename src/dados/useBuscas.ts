// Buscas no banco que duram enquanto uma tela precisa delas. Várias ao mesmo tempo, numa conta só: um item que sai de
// uma e entra em outra troca de lugar no mesmo desenho da tela, sem sumir no meio.
import { onSnapshot, type Query, type QuerySnapshot } from 'firebase/firestore';
import { useEffect, useRef, useState } from 'react';
import { igual } from '../dominio/estrutura';
import { acompanhar } from './escuta';
import { desligarEspera, emEspera, porEmEspera } from './espera';
import { ler } from './itens';

/**
 * `carregando`: nada chegou. `copia`: o que há no aparelho; pode faltar algo. `pronta`: o servidor confirmou.
 * `falhou`: não deu para buscar; o app continua tentando. `negada`: o servidor não deixa esta pessoa ler.
 */
export type SituacaoBusca = 'carregando' | 'copia' | 'pronta' | 'falhou' | 'negada';
export interface Resposta<T> { docs: T[]; situacao: SituacaoBusca }

export interface Busca {
  nome: string;
  /** Muda quando a mesma busca precisa ser refeita, como ao pedir mais itens. Os dados de antes ficam até a nova responder. */
  versao: string;
  montar: () => Query;
  /** Só a cópia do aparelho, que é a verdade: para o que ainda não existe no servidor. */
  soDoAparelho?: boolean;
}

/** Buscas que o servidor recusou a esta pessoa: a cópia do aparelho não serve, nem ao abrir a tela de novo. */
const recusadas = new Set<string>();

/** O que não mudou continua sendo o mesmo objeto, e a tela não desenha de novo as linhas iguais. */
function reaproveitar<T extends { id: string }>(antes: T[], s: QuerySnapshot): T[] {
  const porId = new Map(antes.map((x) => [x.id, x]));
  const depois = s.docs.map((x) => {
    const [novo, velho] = [ler<T>(x), porId.get(x.id)];
    return velho && igual(velho, novo) ? velho : novo;
  });
  return depois.length === antes.length && depois.every((x, i) => x === antes[i]) ? antes : depois;
}

const NADA: ReadonlyMap<string, Resposta<never>> = new Map();

/**
 * `dono`: de quem e de onde são os dados. Quando muda, o que havia some da tela na hora. Vazio: não busca nada.
 * `vale`: se vier, as buscas ficam em espera ao sair da tela, enquanto ela disser que o dono ainda é o mesmo.
 */
export function useBuscas<T extends { id: string }>(dono: string, buscas: Busca[], vale?: () => boolean): ReadonlyMap<string, Resposta<T>> {
  const [estado, setEstado] = useState<{ dono: string; respostas: ReadonlyMap<string, Resposta<T>> }>({ dono, respostas: NADA });
  // Troca durante o desenho, e não depois: os dados do dono anterior não chegam a aparecer.
  if (estado.dono !== dono) setEstado({ dono, respostas: NADA });
  const ligadas = useRef(new Map<string, { versao: string; parar: () => void }>());
  const chegou = useRef(new Map<string, Resposta<T>>());
  const marcada = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (!dono) {
      if (vale) desligarEspera();
      return;
    }
    // Sair da tela troca esta caixa: a busca que ficou em espera não escreve mais nada nela.
    const caixa = chegou.current;
    const naTela = () => chegou.current === caixa;
    const minhas = ligadas.current;
    // O banco avisa cada busca em separado, uma logo depois da outra; esperar um instante junta os avisos.
    const publicar = () => {
      marcada.current ??= setTimeout(() => {
        marcada.current = undefined;
        setEstado({ dono, respostas: new Map(chegou.current) });
      });
    };
    const guardar = (nome: string, r: Resposta<T>) => {
      if (!naTela()) return;
      const antes = chegou.current.get(nome);
      if (antes?.docs === r.docs && antes.situacao === r.situacao) return;
      chegou.current.set(nome, r);
      publicar();
    };
    const ligar = ({ nome, montar, soDoAparelho }: Busca): (() => void) => {
      const docsDe = (s: QuerySnapshot) => reaproveitar(chegou.current.get(nome)?.docs ?? [], s);
      if (soDoAparelho) {
        return onSnapshot(montar(), { source: 'cache' }, (s) => guardar(nome, { docs: docsDe(s), situacao: 'pronta' }), console.error);
      }
      const chave = `${dono}/${nome}`;
      let docs: T[] | null = chegou.current.get(nome)?.docs ?? null;
      let negada = false;
      const fonte = acompanhar<QuerySnapshot>(
        (dados, falhou) => onSnapshot(montar(), { includeMetadataChanges: true }, dados, falhou),
        (s) => {
          negada = !s;
          if (!s) recusadas.add(chave);
          else if (!s.metadata.fromCache) recusadas.delete(chave);
          if (!naTela()) {
            if (s) return;
            // Desligar cala as outras antes da recusa delas: as da mesma lista ficam marcadas aqui. As puxadas têm acesso próprio.
            if (!nome.startsWith('ref:')) for (const n of minhas.keys()) if (!n.startsWith('ref:')) recusadas.add(`${dono}/${n}`);
            desligarEspera();
            return;
          }
          docs = s ? docsDe(s) : [];
        },
        () => guardar(nome, {
          docs: docs ?? [],
          situacao: negada ? 'negada' : fonte.falhou ? 'falhou' : fonte.confirmado ? 'pronta' : docs ? 'copia' : 'carregando',
        }),
        recusadas.has(chave),
      );
      return fonte.parar;
    };

    for (const [nome, { versao, parar }] of ligadas.current) {
      const ainda = buscas.find((b) => b.nome === nome);
      if (ainda?.versao === versao) continue;
      parar();
      ligadas.current.delete(nome);
      if (!ainda && chegou.current.delete(nome)) publicar();
    }
    for (const b of buscas) if (!ligadas.current.has(b.nome)) ligadas.current.set(b.nome, { versao: b.versao, parar: ligar(b) });
    // Só agora, com as novas ligadas: é por elas aproveitarem as antigas que a lista reabre depressa.
    if (vale && emEspera(dono)) desligarEspera();
    // `buscas` é montada a cada desenho; quem diz se mudou é o texto abaixo.
  }, [dono, buscas.map((b) => `${b.nome}@${b.versao}`).join(' ')]);

  useEffect(() => () => {
    clearTimeout(marcada.current);
    marcada.current = undefined;
    chegou.current = new Map();
    const paradas = [...ligadas.current.values()].map((l) => l.parar);
    const recusada = [...ligadas.current.keys()].some((nome) => recusadas.has(`${dono}/${nome}`));
    ligadas.current = new Map(); // outro mapa, e não o mesmo vazio: as que esperam ainda consultam o antigo
    if (vale && paradas.length > 0 && !recusada) porEmEspera(dono, vale, paradas);
    else paradas.forEach((parar) => parar());
  }, [dono]);

  return estado.dono === dono ? estado.respostas : NADA;
}
