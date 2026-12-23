import { useId } from 'react';
import { aceitarConvite, esconderConvite, type ConviteRecebido } from '../../dados/empresa';
import { Bloco } from '../../ui/Bloco';
import { Botao } from '../../ui/Botao';
import { useConectado } from '../../ui/useConectado';
import estilos from './Inicio.module.css';
import { faltouInternet, semResposta, useEnvio } from './useEnvio';

const recusado = (falha: unknown) => (falha as { code?: string }).code === 'permission-denied';
export const NAO_VALE = 'Este convite não vale mais. Peça outro a quem convidou.';

function explicar(falha: unknown): string {
  if (semResposta(falha)) return 'O servidor não respondeu. Recarregue o app: se você já tiver entrado, a empresa vai aparecer.';
  if (faltouInternet(falha)) return 'Não foi possível aceitar o convite. Verifique a internet e tente de novo.';
  if (recusado(falha)) return NAO_VALE;
  return 'Não foi possível aceitar o convite. Tente de novo.';
}

const explicarEsconder = (falha: unknown) =>
  `Não foi possível esconder o convite. ${faltouInternet(falha) ? 'Verifique a internet e tente de novo.' : 'Tente de novo.'}`;

interface Props {
  convite: ConviteRecebido; email: string; aoEntrar: (empresaId: string) => void;
  /** O servidor não aceita mais o convite. O cartão pode sumir a qualquer momento, e o motivo não pode ir junto. */
  aoRecusar: (empresaId: string, botao: Element) => void;
  aoEsconder: (botao: Element) => void;
}

/** Um convite recebido. Os nomes foram digitados por quem convidou, e o texto não os trata como conferidos. */
export function AceitarConvite({ convite, email, aoEntrar, aoRecusar, aoEsconder }: Props) {
  const { estado, erro, enviar } = useEnvio(explicar);
  const esconder = useEnvio(explicarEsconder);
  const conectado = useConectado();
  const id = useId();
  const parado = estado === 'parado';
  const livre = conectado && parado && esconder.estado === 'parado'; // uma coisa de cada vez
  const pode = estado === 'travou' || livre;
  return (
    <Bloco className={estilos.pilha}>
      <p id={`${id}-quem`}>Quem convidou informou: {convite.convidadoPorNome}, de {convite.nomeEmpresa}</p>
      <p className={estilos.apoio}>
        O SmartList não confere esses nomes: aceite só se você conhece quem convidou.
        {convite.organizador && ' Você vai entrar como organizador.'}
      </p>
      <p className={estilos.apoio}>Você entrou com {email}</p>
      <Botao principal aria-disabled={!pode} aria-describedby={`${id}-quem ${id}-rede`}
        onClick={({ currentTarget: botao }) => {
          if (pode) void enviar(async () => {
            await aceitarConvite(convite).catch((falha: unknown) => {
              if (recusado(falha)) aoRecusar(convite.empresaId, botao);
              throw falha;
            });
            aoEntrar(convite.empresaId);
          });
        }}>
        {parado ? 'Aceitar convite' : estado === 'travou' ? 'Recarregar o app' : 'Entrando…'}
      </Botao>
      <p id={`${id}-rede`}>{!conectado && 'Aceitar convite precisa de internet.'}</p>
      <p role="status">{estado === 'demorando' && 'Está demorando mais que o normal. O app continua tentando.'}</p>
      <p role="alert">{erro}</p>
      <Botao aria-disabled={!livre} aria-describedby={`${id}-quem ${id}-esconder`}
        onClick={({ currentTarget: botao }) => {
          if (livre) void esconder.enviar(async () => { await esconderConvite(convite); aoEsconder(botao); });
        }}>
        {esconder.estado === 'parado' ? 'Esconder convite' : 'Escondendo…'}
      </Botao>
      {/* Não é recusa: nada sai do aparelho, e quem convidou não fica sabendo. O texto não pode sugerir o contrário. */}
      <p id={`${id}-esconder`} className={estilos.apoio}>
        Esconder vale só neste aparelho. O convite continua valendo.{!conectado && ' Esconder também precisa de internet.'}
      </p>
      <p role="alert">{esconder.erro}</p>
    </Bloco>
  );
}
