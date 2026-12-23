import { useEffect, useRef, useState } from 'react';
import { useListas, useSituacaoListas } from '../../dados/listas';
import { useRecusas } from '../../dados/pendentes';
import type { Lista } from '../../dominio/tipos';
import { Bloco } from '../../ui/Bloco';
import { Botao } from '../../ui/Botao';
import { Folha } from '../../ui/Folha';
import { voltar } from '../../ui/rota';
import { Topo } from '../../ui/Topo';
import { useConectado } from '../../ui/useConectado';
import { useSaida } from '../../ui/useSaida';
import estilos from '../inicio/Inicio.module.css';
import { lembrarAberta } from '../inicio/Inicio';

/** Por que a lista do endereço não está na tela. Nunca mostra nada do que ela tinha. */
export function SemLista({ id, jaViu, aoVoltar }: { id: string; jaViu: boolean; aoVoltar?: () => void }) {
  const { confirmado, falhou } = useSituacaoListas();
  const conectado = useConectado();
  const recusada = useRef(false); // continua valendo depois que a pessoa dispensa o aviso
  if (useRecusas().some((op) => op.caminho.endsWith(`/listas/${id}`) && op.descricao.startsWith('Criação'))) recusada.current = true;
  const texto = recusada.current ? 'Esta lista não foi criada.'
    // Sem confirmação, pode ser só a busca recomeçando, como quando a pessoa vira organizadora.
    : jaViu && (confirmado || falhou) ? 'Você não tem mais acesso a esta lista.'
    : confirmado ? 'Esta lista não existe ou você não tem acesso a ela.'
    : falhou ? 'Não foi possível carregar a lista. O app continua tentando.'
    : conectado ? 'Carregando a lista…' : 'Esta lista ainda não está neste aparelho. Ela abre quando a internet voltar.';
  return (
    <>
      <Topo titulo="Lista" aoVoltar={aoVoltar} />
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

export function SairSemSalvar({ suja, aberta, texto, ficar, aoPerguntar, aoFechar, aoSair }: {
  suja: boolean; aberta: boolean; texto: string; ficar: string; aoPerguntar: () => void; aoFechar: () => void; aoSair: () => void;
}) {
  useSaida(suja, aoPerguntar);
  return (
    <Folha aberta={aberta} titulo="Sair sem salvar?" aoFechar={aoFechar}>
      <div className={estilos.semBorda}>
        <p>{texto}</p>
        <Botao data-foco-inicial onClick={aoFechar}>{ficar}</Botao>
        <Botao principal onClick={aoSair}>Sair sem salvar</Botao>
      </div>
    </Folha>
  );
}

/** A lista saiu da tela, quase sempre porque a busca falhou. O que a pessoa mudou (`porSalvar`) espera por ela. */
export function EsperarLista({ id, jaViu, porSalvar, texto, aoDescartar }: {
  id: string; jaViu: boolean; porSalvar: () => boolean; texto: string; aoDescartar: () => void;
}) {
  const [suja, setSuja] = useState(porSalvar);
  const [perguntando, setPerguntando] = useState(false);
  const [saindo, setSaindo] = useState(false);
  useEffect(() => { if (saindo) voltar(); }, [saindo]); // depois de a guarda ser solta
  function sair() { aoDescartar(); setSuja(false); setPerguntando(false); setSaindo(true); }
  return (
    <>
      <SemLista id={id} jaViu={jaViu} aoVoltar={() => (suja ? setPerguntando(true) : voltar())} />
      <SairSemSalvar suja={suja} aberta={perguntando} texto={texto} ficar="Continuar aqui"
        aoPerguntar={() => setPerguntando(true)} aoFechar={() => setPerguntando(false)} aoSair={sair} />
    </>
  );
}
