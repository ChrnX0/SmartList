import { useEffect, useState } from 'react';
import type { EmpresaAtual } from '../../dados/empresa';
import { definirPapel, useEspacos } from '../../dados/listas';
import { useSoNoAparelho } from '../../dados/useItens';
import { nomeDoPapel } from '../../dominio/permissao';
import type { Lista, Membro, Papel } from '../../dominio/tipos';
import { Bloco } from '../../ui/Bloco';
import linhas from '../../ui/Linhas.module.css';
import { voltar } from '../../ui/rota';
import { Topo } from '../../ui/Topo';
import estilos from '../inicio/Inicio.module.css';
import pessoas from '../pessoas/Pessoas.module.css';
import { EscolherPapel, nomeDe, PessoasComPapel, Salvar } from '../pessoas/Papeis';
import { SemLista, useLista } from './SemLista';

/** O que mudar para uma pessoa. Sem tocar em nada, a escolha acompanha o que outro organizador mudar. */
function AcessoNaLista({ lista, espaco, pessoa, aoTerminar }: { lista: Lista; espaco: string; pessoa: Membro; aoTerminar: () => void }) {
  const [escolhido, setEscolhido] = useState<Papel | null>();
  const papel = escolhido === undefined ? lista.papeis[pessoa.uid] ?? null : escolhido;
  const doEspaco = lista.papeisEspaco[pessoa.uid];
  return (
    <>
      <EscolherPapel pergunta="Acesso a esta lista" semAcesso={doEspaco ? 'Fica só com o acesso que vem do espaço.' : 'Não vê a lista.'} valor={papel} aoEscolher={setEscolhido} />
      {doEspaco && (
        <p className={estilos.apoio} role="status">
          {papel ? `${nomeDe(pessoa)} também tem acesso ${espaco}, como ${nomeDoPapel(doEspaco)}. Vale o papel que pode mais.`
            : `${nomeDe(pessoa)} continua vendo a lista ${espaco}, como ${nomeDoPapel(doEspaco)}. Para tirar, mude o acesso ao espaço.`}
        </p>
      )}
      <Salvar aoSalvar={() => { definirPapel(lista, pessoa.uid, papel); aoTerminar(); }} />
    </>
  );
}

const RECENTE = 60_000;

/** O servidor leva o acesso da original à cópia logo depois da criação. Até lá, quem ainda vai entrar aparece "Sem acesso". */
function AvisoCopiaRecente({ lista, empresaId }: { lista: Lista; empresaId: string }) {
  const porEnviar = useSoNoAparelho(`empresas/${empresaId}/listas/${lista.id}`);
  const criada = lista.criadoEm?.toMillis() ?? 0;
  const [agora, setAgora] = useState(Date.now);
  useEffect(() => {
    const falta = criada + RECENTE - Date.now();
    setAgora(Date.now());
    if (falta <= 0) return;
    // No máximo 1 minuto: com o relógio do aparelho atrasado, a criação parece estar no futuro.
    const relogio = setTimeout(() => setAgora(Infinity), Math.min(falta, RECENTE));
    return () => clearTimeout(relogio);
  }, [criada]);
  return (
    <p role="status" className={pessoas.nota}>
      {(porEnviar || agora - criada < RECENTE) && 'Cópia recente: quem tem acesso à lista original ainda vai aparecer aqui. Para deixar alguém de fora, espere a pessoa aparecer e tire o acesso.'}
    </p>
  );
}

/** Quem acessa a lista, e com que papel. */
export function Compartilhar({ id, atual }: { id: string; atual: EmpresaAtual }) {
  const { lista, jaViu } = useLista(id);
  const espacos = useEspacos();
  if (!lista) return <SemLista id={id} jaViu={jaViu} />;
  const recusa = !atual.eu.organizador ? 'Só quem organiza a empresa compartilha a lista.'
    : lista.arquivada ? 'Esta lista está arquivada: só para leitura. Para mudar quem tem acesso, desarquive a lista.' : null;
  const nomeEspaco = espacos.find((e) => e.id === lista.espacoId)?.nome;
  const espaco = nomeEspaco ? `pelo espaço ${nomeEspaco}` : 'pelo espaço';
  function acessoDe(uid: string): string[] {
    const [direto, doEspaco] = [lista!.papeis[uid], lista!.papeisEspaco[uid]];
    const tem = [...(direto ? [nomeDoPapel(direto)] : []), ...(doEspaco ? [`${nomeDoPapel(doEspaco)}, ${espaco}`] : [])];
    if (tem.length > 0) return tem;
    return ['Sem acesso', ...(lista!.leitoresRef.includes(uid) ? ['Lê os itens por outra lista, que puxa desta'] : [])];
  }
  return (
    <>
      <Topo titulo="Compartilhar" aoVoltar={() => voltar(`/lista/${id}`)} />
      <p className={linhas.nota}>Lista {lista.nome}</p>
      {!recusa && lista.duplicadaDe && <AvisoCopiaRecente lista={lista} empresaId={atual.empresa.id} />}
      {recusa ? <Bloco className={estilos.pilha}><p role="status">{recusa}</p></Bloco>
        : <PessoasComPapel atual={atual} acessoDe={acessoDe} miolo={(m, fechar) => <AcessoNaLista lista={lista} espaco={espaco} pessoa={m} aoTerminar={fechar} />} />}
    </>
  );
}
