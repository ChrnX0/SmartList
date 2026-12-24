import { useEffect, useRef } from 'react';
import { conferirDeNovo, esquecerCancelamento, useCancelamentos, type Cancelamento } from '../../dados/cancelamentos';
import { abrirEmpresa, membroComEmail, useSituacao, type EmpresaAtual, type Situacao } from '../../dados/empresa';
import { nomeOuEmail } from '../../dominio/convite';
import type { Membro } from '../../dominio/tipos';
import { Botao } from '../../ui/Botao';
import { segurarToque } from '../../ui/toqueDuplo';
import { useConectado } from '../../ui/useConectado';
import estilos from './Pessoas.module.css';

interface Props { atual: EmpresaAtual; aoRemover: (m: Membro, botao: Element) => void; aoDispensar: () => void }

/** O resultado era verdade quando o servidor respondeu. Na empresa aberta, vale o que a lista mostra agora. */
function aoVivo(c: Cancelamento, { atual, convidados }: Situacao): Cancelamento {
  if ((c.resultado !== 'cancelado' && c.resultado !== 'convidado') || c.empresaId !== atual?.empresa.id) return c;
  if (membroComEmail(atual, c.email)) return { ...c, resultado: 'entrou' };
  return convidados.some((f) => f.email === c.email) ? { ...c, resultado: 'convidado' } : c;
}

function texto({ resultado, email, nome, nomeEmpresa, empresaId }: Cancelamento, conectado: boolean, { atual, empresas }: Situacao): string {
  // De outra empresa, só se sabe se a pessoa organiza depois de abrir.
  const podeRemover = empresaId === atual?.empresa.id ? atual.eu.organizador : empresas.some((e) => e.id === empresaId);
  switch (resultado) {
    case 'entrou':
      return `${email} já entrou em ${nomeEmpresa}. Cancelar o convite não tira o acesso: para isso, ${podeRemover ? 'remova a pessoa' : 'peça a um organizador que remova a pessoa'}.`;
    case 'cancelado':
      return `O convite de ${email} para ${nomeEmpresa} foi cancelado.`;
    case 'convidado':
      return `Há um convite valendo para ${email} em ${nomeEmpresa}. Outro organizador pode ter convidado de novo.`;
    case 'incerto':
      return `Não dá para saber se ${email} ainda tem convite ou já entrou em ${nomeEmpresa}: você não tem mais acesso a essa informação.`;
    case 'sem-efeito':
      return `${nome} já entrou em ${nomeEmpresa}; o convite não mudou nada. Use Alterar.`;
    case undefined: // ainda não chegou ao servidor: a pessoa pode entrar até lá, então o texto não dá por feito
      return conectado ? `Cancelando o convite de ${email}…`
        : `O convite de ${email} só deixa de valer quando a internet voltar. Até lá, a pessoa ainda pode entrar.`;
  }
}

/** Para a pergunta de sair: o que a pessoa ainda precisa saber, e se falta o servidor responder. */
export function useAvisosDeCancelamento(): { textos: string[]; conferindo: boolean } {
  const conectado = useConectado();
  const situacao = useSituacao();
  const porVer = useCancelamentos().map((c) => aoVivo(c, situacao)).filter((c) => c.resultado !== 'cancelado');
  return { textos: porVer.map((c) => texto(c, conectado, situacao)), conferindo: porVer.some((c) => !c.resultado) };
}

/** O que houve com cada convite cancelado. Só some com toque: quem não vê acha que a pessoa ficou de fora. */
export function Cancelamentos({ atual, aoRemover, aoDispensar }: Props) {
  const conectado = useConectado();
  const situacao = useSituacao();
  const { empresas, convidados } = situacao;
  const guardados = useCancelamentos();
  const todos = guardados.map((c) => aoVivo(c, situacao));

  // O convite que valia sumiu da lista, e a pessoa não entrou: só o servidor diz o que houve.
  const perguntados = useRef(new Set<string>()); // uma pergunta por sumiço, para não repetir em laço
  useEffect(() => {
    if (!atual.eu.organizador) return; // para os outros a lista de convites vem sempre vazia
    for (const c of guardados) {
      if (c.resultado !== 'convidado' || c.empresaId !== atual.empresa.id) continue;
      if (membroComEmail(atual, c.email) || convidados.some((f) => f.email === c.email)) perguntados.current.delete(c.email);
      else if (!perguntados.current.has(c.email)) {
        perguntados.current.add(c.email);
        conferirDeNovo(c);
      }
    }
  }, [guardados, atual, convidados]);

  const mostrar = (c: Cancelamento) => {
    const daqui = c.empresaId === atual.empresa.id;
    const membro = daqui && atual.eu.organizador && c.resultado === 'entrou' ? membroComEmail(atual, c.email) : undefined;
    return (
      <div key={`${c.empresaId}/${c.email}`} className={estilos.aviso}>
        <p>{texto(c, conectado, situacao)}</p>
        {membro && <Botao principal onClick={(e) => aoRemover(membro, e.currentTarget)}>Remover {nomeOuEmail(membro.nome, membro.email)}</Botao>}
        {c.resultado === 'entrou' && !daqui && empresas.some((e) => e.id === c.empresaId) && (
          <Botao principal onClick={() => abrirEmpresa(c.empresaId)}>Abrir {c.nomeEmpresa}</Botao>
        )}
        {c.resultado && <Botao onClick={(e) => { segurarToque(e); esquecerCancelamento(c); aoDispensar(); }}>Entendi</Botao>}
      </div>
    );
  };

  // As regiões ficam sempre na página para o leitor de tela anunciar quando o texto aparecer.
  return (
    <>
      <div role="alert">{todos.filter((c) => c.resultado === 'entrou').map(mostrar)}</div>
      <div role="status">{todos.filter((c) => c.resultado !== 'entrou').map(mostrar)}</div>
    </>
  );
}
