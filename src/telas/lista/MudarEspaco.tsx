import { useId, useState } from 'react';
import { useSituacao, type EmpresaAtual } from '../../dados/empresa';
import { mudarDeEspaco, useEspacos } from '../../dados/listas';
import { mudancaDeAcesso, nomeDoPapel } from '../../dominio/permissao';
import type { Lista } from '../../dominio/tipos';
import { Botao } from '../../ui/Botao';
import { useConectado } from '../../ui/useConectado';
import { nomeDe, porNome } from '../pessoas/Papeis';
import estilos from '../pessoas/Pessoas.module.css';
import { emPalavras } from './textos';

/** Miolo da folha que passa a lista para outro espaço. Antes de salvar, diz quem ganha e quem perde o acesso. */
export function MudarEspaco({ lista, atual, aoTerminar }: { lista: Lista; atual: EmpresaAtual; aoTerminar: () => void }) {
  const espacos = useEspacos();
  const { daCopia } = useSituacao();
  const conectado = useConectado();
  const nome = useId();
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const deAgora = espacos.find((e) => e.id === lista.espacoId);
  const opcoes = espacos.filter((e) => !e.arquivado || e === deAgora);
  // Se outra pessoa arquivar o escolhido, ou já tiver mudado a lista para ele, vale o atual.
  const novo = opcoes.find((e) => e.id === escolhido && e !== deAgora);
  if (opcoes.every((e) => e === deAgora)) return <p>Não há outro espaço em uso. Crie um no início e volte aqui.</p>;

  const { ganham, perdem, trocam } = mudancaDeAcesso(lista, deAgora?.papeis ?? lista.papeisEspaco, (novo ?? deAgora)?.papeis ?? lista.papeisEspaco, [...atual.membros.values()].sort(porNome));
  return (
    <div className={estilos.pilha}>
      <fieldset className={estilos.opcoes}>
        <legend>Espaço da lista</legend>
        {opcoes.map((e) => (
          <label key={e.id} className={estilos.marcar}>
            <input type="radio" name={nome} checked={e === (novo ?? deAgora)} onChange={() => setEscolhido(e.id)} />
            <span>{e.nome}{e === deAgora && <small>Espaço atual{e.arquivado && ', arquivado'}</small>}</span>
          </label>
        ))}
      </fieldset>
      <div role="status" className={estilos.pilha}>
        {novo && (
          <>
            {ganham.length > 0 && <p>{ganham.length > 1 ? 'Passam' : 'Passa'} a ver a lista: {emPalavras(ganham.map((x) => `${nomeDe(x.membro)} (${nomeDoPapel(x.papel)})`))}.</p>}
            {perdem.length > 0 && <p>{perdem.length > 1 ? 'Deixam' : 'Deixa'} de ver a lista: {emPalavras(perdem.map(nomeDe))}.</p>}
            {ganham.length + perdem.length === 0 && <p>Ninguém passa a ver nem deixa de ver a lista.</p>}
            {trocam.length > 0 && (
              <p>{trocam.length > 1 ? 'Continuam' : 'Continua'} vendo, com outro acesso: {emPalavras(trocam.map((x) => `${nomeDe(x.membro)} (de ${nomeDoPapel(x.antes)} para ${nomeDoPapel(x.papel)})`))}.</p>
            )}
            <p>O acesso dado direto na lista continua. Quem organiza a empresa vê tudo.</p>
            {daCopia && !conectado && <p>Sem internet, pode faltar alguém aqui.</p>}
          </>
        )}
      </div>
      <Botao principal onClick={() => { if (novo) mudarDeEspaco(lista, novo); aoTerminar(); }}>Salvar</Botao>
    </div>
  );
}
