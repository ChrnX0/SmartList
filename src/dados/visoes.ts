// As visões guardadas de uma lista. As regras só deixam ler as da equipe e as próprias, e recusam uma busca que possa trazer
// outra: por isso são duas buscas.
import { collection, deleteDoc, doc, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { useMemo } from 'react';
import { exigirNome } from '../dominio/nome';
import type { Visao } from '../dominio/tipos';
import { verDe } from '../dominio/ver';
import { useEmpresa } from './empresa';
import { auth, db } from './firebase';
import type { Ref } from './itens';
import { enviar, type Json } from './pendentes';
import { useBuscas } from './useBuscas';
import { useSoNoAparelho } from './useItens';

type Onde = Pick<Ref, 'empresaId' | 'listaId'>;
const caminhoDe = (r: Onde) => `empresas/${r.empresaId}/listas/${r.listaId}`;
const ordem = new Intl.Collator('pt-BR', { numeric: true });

export interface Visoes {
  /** As da equipe primeiro; depois, as que só esta pessoa vê. */
  visoes: Visao[];
  /** `carregando`: nada chegou. `pronta`: o servidor confirmou, e a que não está aqui não existe mais. */
  situacao: 'carregando' | 'copia' | 'pronta';
}

/** `ligadas` falso: não busca nada, como no quadro com todas as listas. */
export function useVisoes(ref: Onde, ligadas = true): Visoes {
  const pessoa = useEmpresa()?.eu;
  const eu = ligadas ? pessoa : undefined;
  const caminho = caminhoDe(ref);
  const soDoAparelho = useSoNoAparelho(caminho);
  const versao = soDoAparelho ? 'aparelho' : 'servidor';
  const busca = (nome: string, campo: string, valor: unknown) => ({ nome, versao, soDoAparelho, montar: () => query(collection(db, `${caminho}/visoes`), where(campo, '==', valor)) });
  const respostas = useBuscas<Visao>(eu ? `visoes/${eu.uid}/${eu.organizador}/${caminho}` : '', [busca('equipe', 'equipe', true), busca('minhas', 'dono', eu?.uid)]);
  return useMemo(() => {
    const duas = ['equipe', 'minhas'].map((n) => respostas.get(n));
    const juntas = new Map(duas.flatMap((r) => r?.docs ?? []).map((v) => [v.id, { ...v, ver: verDe(v.ver) }]));
    return {
      visoes: [...juntas.values()].sort((a, b) => Number(b.equipe) - Number(a.equipe) || ordem.compare(a.nome, b.nome)),
      situacao: duas.every((r) => r?.situacao === 'pronta') ? 'pronta' : duas.some((r) => !r || r.situacao === 'carregando') ? 'carregando' : 'copia',
    };
  }, [respostas]);
}

const esperado = (mudou: Partial<Omit<Visao, 'id'>>) => mudou as unknown as Record<string, Json>;

/** Devolve o código da visão nova. */
export function criarVisao(ref: Onde, { nome, equipe, ver }: Pick<Visao, 'nome' | 'equipe' | 'ver'>): string {
  const dados: Omit<Visao, 'id'> = { nome: exigirNome(nome), equipe, ver, dono: auth.currentUser!.uid };
  const nova = doc(collection(db, `${caminhoDe(ref)}/visoes`));
  enviar({ caminho: nova.path, descricao: `Visão ${dados.nome}`, esperado: esperado(dados) }, () => setDoc(nova, dados));
  return nova.id;
}

/** Grava só o que mudou: quem troca o nome não desfaz o filtro que outra pessoa acabou de acertar. */
export function mudarVisao(ref: Onde, visao: Visao, mudou: Partial<Pick<Visao, 'nome' | 'equipe' | 'ver'>>): void {
  const dados = { ...mudou, ...(mudou.nome !== undefined && { nome: exigirNome(mudou.nome) }) };
  const caminho = `${caminhoDe(ref)}/visoes/${visao.id}`;
  enviar({ caminho, descricao: `Mudança da visão ${visao.nome}`, esperado: esperado(dados) }, () => updateDoc(doc(db, caminho), dados));
}

export function apagarVisao(ref: Onde, visao: Visao): void {
  const caminho = `${caminhoDe(ref)}/visoes/${visao.id}`;
  enviar({ caminho, descricao: `Exclusão da visão ${visao.nome}`, esperado: null }, () => deleteDoc(doc(db, caminho)));
}
