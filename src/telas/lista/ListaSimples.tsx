import { useEffect, useId, useRef } from 'react';
import { useListas, useListasRef, useSituacaoListas } from '../../dados/listas';
import { useRecusas } from '../../dados/pendentes';
import { ativos, nomeDoNivel } from '../../dominio/estrutura';
import type { Lista } from '../../dominio/tipos';
import { Bloco } from '../../ui/Bloco';
import linhas from '../../ui/Linhas.module.css';
import { Topo } from '../../ui/Topo';
import { useConectado } from '../../ui/useConectado';
import estilos from '../inicio/Inicio.module.css';
import { lembrarAberta } from '../inicio/Inicio';
import { descreverCampo, emPalavras } from './textos';

/** Por que a lista do endereço não está na tela. Nunca mostra nada do que ela tinha. */
export function SemLista({ id, jaViu }: { id: string; jaViu: boolean }) {
  const { confirmado, falhou } = useSituacaoListas();
  const conectado = useConectado();
  const recusada = useRef(false); // continua valendo depois que a pessoa dispensa o aviso
  if (useRecusas().some((op) => op.caminho.endsWith(`/listas/${id}`) && op.descricao.startsWith('Criação'))) recusada.current = true;
  const texto = recusada.current ? 'Esta lista não foi criada.'
    : jaViu ? 'Você não tem mais acesso a esta lista.'
    : confirmado ? 'Esta lista não existe ou você não tem acesso a ela.'
    : falhou ? 'Não foi possível carregar a lista. O app continua tentando.'
    : conectado ? 'Carregando a lista…' : 'Esta lista ainda não está neste aparelho. Ela abre quando a internet voltar.';
  return (
    <>
      <Topo titulo="Lista" />
      <Bloco className={estilos.pilha}><p role="status">{texto}</p></Bloco>
    </>
  );
}

/** A lista do endereço e se ela já esteve nesta tela: é o que separa "perdeu o acesso" de "não existe". */
export function useLista(id: string): { lista: Lista | undefined; jaViu: boolean } {
  const lista = useListas().find((l) => l.id === id);
  const vista = useRef(false);
  if (lista) vista.current = true;
  useEffect(() => lembrarAberta(id), [id]);
  return { lista, jaViu: vista.current };
}

/** Mostra como a lista está montada. Os itens chegam na Tarefa 10, que troca esta tela pela de verdade. */
export function ListaSimples({ id }: { id: string }) {
  const { lista, jaViu } = useLista(id);
  const refs = useListasRef(lista ?? null);
  const idCampos = useId();
  if (!lista) return <SemLista id={id} jaViu={jaViu} />;
  const mostrar = ativos(lista.campos);
  return (
    <>
      <Topo titulo={lista.nome} />
      <Bloco className={estilos.pilha}>
        <p>Os itens ainda não estão disponíveis no app.</p>
        <p className={estilos.apoio}>Por enquanto, dá para ver como a lista está montada.</p>
      </Bloco>
      <h2 id={idCampos} className={linhas.titulo}>Campos</h2>
      <Bloco>
        <ul className={linhas.linhas} aria-labelledby={idCampos}>
          {mostrar.map((c) => (
            <li key={c.id} className={linhas.linha}><span>{c.nome}<small>{descreverCampo(c, lista, refs)}</small></span></li>
          ))}
        </ul>
        {mostrar.length === 0 && <p className={linhas.linha}>Esta lista não tem campos.</p>}
      </Bloco>
      {(lista.agrupamento.length > 0 || lista.unidades.length > 0) && (
        <Bloco className={`${estilos.pilha} ${estilos.criarEspaco}`}>
          {lista.agrupamento.length > 0 && <p>Agrupada por {emPalavras(lista.agrupamento.map((n) => nomeDoNivel(n, lista, refs.listas)))}</p>}
          {lista.temQuantidade && lista.unidades.length > 0 && <p>Unidades: {emPalavras(lista.unidades)}</p>}
        </Bloco>
      )}
    </>
  );
}
