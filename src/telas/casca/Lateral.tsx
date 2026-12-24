import type { MouseEvent } from 'react';
import { useSituacao, type EmpresaAtual } from '../../dados/empresa';
import { Elo } from '../../ui/Elo';
import { Icone } from '../../ui/Icone';
import { Marca } from '../../ui/Marca';
import { podeSair, useRota } from '../../ui/rota';
import { useFaixa } from '../../ui/useFaixa';
import { useEspacosComListas } from '../inicio/useEspacosComListas';
import estilos from './Lateral.module.css';

/** Com mudança por salvar, a tela aberta pergunta antes, como no "voltar". */
function perguntar(e: MouseEvent) {
  if (podeSair()) return;
  e.preventDefault();
  e.stopPropagation();
}

function Conteudo({ atual }: { atual: EmpresaAtual }) {
  const rota = useRota();
  const espacos = useEspacosComListas(atual.eu);
  const aqui = (certo: boolean) => (certo ? 'page' : undefined);
  return (
    <nav id="lateral" className={estilos.lateral} aria-label="Listas" onClickCapture={perguntar}>
      <button type="button" className={estilos.pular} onClick={() => document.getElementById('titulo')?.focus()}>Pular para o conteúdo</button>
      <p className={estilos.empresa}>{atual.empresa.nome}</p>
      <Elo para="/" aria-current={aqui(rota === '/')} className={estilos.linha}><span className={estilos.simbolo}><Icone nome="casa" /></span><span>Início</span></Elo>
      {espacos.map(({ espaco, listas }) => listas.length > 0 && (
        <section key={espaco.id} aria-label={espaco.nome}>
          <h2>{espaco.nome}</h2>
          <ul>
            {listas.map((l) => (
              <li key={l.id}>
                <Elo para={`/lista/${l.id}`} title={l.nome} aria-current={aqui(rota.split('/')[2] === l.id)} className={estilos.linha}><Marca nome={l.nome} /><span>{l.nome}</span></Elo>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {espacos.some((e) => e.podeCriar) && (
        <Elo para="/nova" aria-current={aqui(rota.startsWith('/nova'))} className={`${estilos.linha} ${estilos.acao}`}><span className={estilos.simbolo}><Icone nome="mais" /></span><span>Nova lista</span></Elo>
      )}
    </nav>
  );
}

/** Onde há largura, as listas ficam sempre à vista, para trocar de uma para outra num toque. No celular, o caminho é o início. */
export function Lateral() {
  const { atual } = useSituacao();
  const faixa = useFaixa();
  return atual && faixa !== 'celular' ? <Conteudo atual={atual} /> : null;
}
