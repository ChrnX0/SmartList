import { useEffect, useRef, useState } from 'react';
import type { EmpresaAtual } from '../../dados/empresa';
import { arquivarEspaco, definirCriador, definirPapel, definirPapelEspaco, useEspacos, useListas, useSituacaoListas } from '../../dados/listas';
import { nomeDoPapel, PAPEL_SUGERIDO_NAS_PUXADAS, puxadasSemPapel } from '../../dominio/permissao';
import type { Espaco, Lista, Membro, Papel } from '../../dominio/tipos';
import { Bloco } from '../../ui/Bloco';
import { Botao } from '../../ui/Botao';
import linhas from '../../ui/Linhas.module.css';
import { segurarToque } from '../../ui/toqueDuplo';
import { Topo } from '../../ui/Topo';
import { useConectado } from '../../ui/useConectado';
import { EscolherPapel, nomeDe, PessoasComPapel } from '../pessoas/Papeis';
import pessoas from '../pessoas/Pessoas.module.css';
import { lembrarAberta } from './Inicio';
import estilos from './Inicio.module.css';

const emFrase = (nomes: string[]) => new Intl.ListFormat('pt-BR').format(nomes);

function AcessoAoEspaco({ espaco, listas, pessoa, aoTerminar }: { espaco: Espaco; listas: Lista[]; pessoa: Membro; aoTerminar: () => void }) {
  const [escolhido, setEscolhido] = useState<Papel | null>();
  const [marcado, setMarcado] = useState<boolean>();
  const [recusadas, setRecusadas] = useState<ReadonlySet<string>>(new Set()); // as ofertas que quem organiza desmarcou
  const papel = escolhido === undefined ? espaco.papeis[pessoa.uid] ?? null : escolhido;
  const criava = espaco.criadores.includes(pessoa.uid);
  const cria = marcado ?? criava;
  // Só para quem passa a poder criar: é ao duplicar um pedido que o campo se perderia.
  const ofertas = PAPEL_SUGERIDO_NAS_PUXADAS && cria && !criava ? puxadasSemPapel(espaco.id, listas, pessoa, papel) : [];

  function salvar() {
    for (const { lista } of ofertas) if (!recusadas.has(lista.id)) definirPapel(lista, pessoa.uid, PAPEL_SUGERIDO_NAS_PUXADAS);
    definirPapelEspaco(espaco, pessoa.uid, papel);
    definirCriador(espaco, pessoa.uid, cria);
    aoTerminar();
  }

  return (
    <>
      <EscolherPapel pergunta="Acesso às listas deste espaço" semAcesso="Só vê as listas liberadas uma a uma." valor={papel} aoEscolher={setEscolhido} />
      <p className={estilos.apoio}>Vale para todas as listas do espaço, também as que forem criadas depois.</p>
      <label className={pessoas.marcar}>
        <input type="checkbox" checked={cria} onChange={(e) => setMarcado(e.target.checked)} />
        <span>Pode criar listas neste espaço</span>
      </label>
      {ofertas.map(({ lista, campos }) => (
        <label key={lista.id} className={pessoas.marcar}>
          <input type="checkbox" checked={!recusadas.has(lista.id)}
            onChange={(e) => { const r = new Set(recusadas); if (e.target.checked) r.delete(lista.id); else r.add(lista.id); setRecusadas(r); }} />
          <span>
            Deixar ver também a lista {lista.nome}
            <small>
              {campos.length > 1 ? 'Os campos' : 'O campo'} {emFrase(campos)} {campos.length > 1 ? 'vêm' : 'vem'} dela. Sem isso, {campos.length > 1 ? 'eles não vão' : 'ele não vai'} na cópia
              quando {nomeDe(pessoa)} duplicar uma lista. {nomeDe(pessoa)} passa a ver a lista {lista.nome} e o histórico dela, como {nomeDoPapel(PAPEL_SUGERIDO_NAS_PUXADAS!)}.
              Dá para mudar depois, em Compartilhar.
            </small>
          </span>
        </label>
      ))}
      <Botao principal onClick={salvar}>Salvar</Botao>
    </>
  );
}

/** Quem acessa as listas de um espaço, quem pode criar listas nele, e o arquivamento. */
export function CompartilharEspaco({ id, atual }: { id: string; atual: EmpresaAtual }) {
  const { eu } = atual;
  const listas = useListas();
  const espaco = useEspacos().find((e) => e.id === id);
  const { confirmado, falhou } = useSituacaoListas();
  const conectado = useConectado();
  const visto = useRef(false);
  if (espaco) visto.current = true;
  useEffect(() => lembrarAberta(`espaco-${id}`), [id]);
  const texto = !eu.organizador ? 'Só quem organiza a empresa compartilha o espaço.'
    : espaco ? null
    : confirmado ? `Este espaço não existe${visto.current ? ' mais' : ''}.`
    : falhou ? 'Não foi possível carregar o espaço. O app continua tentando.'
    : conectado ? 'Carregando o espaço…' : 'Este espaço ainda não está neste aparelho. Ele abre quando a internet voltar.';
  return (
    <>
      <Topo titulo="Compartilhar" />
      {texto !== null || !espaco ? <Bloco className={estilos.pilha}><p role="status">{texto}</p></Bloco> : (
        <>
          <p className={linhas.nota}>Espaço {espaco.nome}</p>
          <PessoasComPapel atual={atual}
            acessoDe={(uid) => [espaco.papeis[uid] ? nomeDoPapel(espaco.papeis[uid]) : 'Sem acesso', ...(espaco.criadores.includes(uid) ? ['Pode criar listas'] : [])]}
            miolo={(m, fechar) => <AcessoAoEspaco espaco={espaco} listas={listas} pessoa={m} aoTerminar={fechar} />} />
          <Bloco className={`${estilos.pilha} ${estilos.criarEspaco}`}>
            <p role="status">{espaco.arquivado ? 'Espaço arquivado: ninguém da equipe cria listas nele.' : 'Arquivado, o espaço não recebe listas novas. As listas em uso continuam no início.'}</p>
            <Botao onClick={(e) => { segurarToque(e); arquivarEspaco(espaco, !espaco.arquivado); }}>{espaco.arquivado ? 'Desarquivar espaço' : 'Arquivar espaço'}</Botao>
          </Bloco>
        </>
      )}
    </>
  );
}
