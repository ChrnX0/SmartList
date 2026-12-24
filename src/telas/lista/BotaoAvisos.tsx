import { definirAviso, ligarAvisos, useEstadoAvisos, type EstadoAvisos } from '../../dados/avisos';
import { recebeAvisos } from '../../dominio/avisos';
import type { Lista, Membro } from '../../dominio/tipos';
import { Bloco } from '../../ui/Bloco';
import { Botao } from '../../ui/Botao';
import linhas from '../../ui/Linhas.module.css';
import { segurarToque } from '../../ui/toqueDuplo';
import { useConectado } from '../../ui/useConectado';
import simples from '../inicio/Inicio.module.css';

const RECADOS: Record<Exclude<EstadoAvisos, 'desconfigurado' | 'vendo' | 'ligado'>, string> = {
  'sem-suporte': 'Este navegador não recebe avisos. No Android, abra o SmartList no Chrome. No iPhone, coloque o app na Tela de Início e abra por ali.',
  desligado: 'Este aparelho pode avisar quando alguém incluir um item ou der baixa nesta lista. Ele vai perguntar se você deixa: toque em Permitir.',
  pedindo: 'Ligando os avisos… Se o aparelho perguntar, toque em Permitir.',
  negado: 'As notificações do SmartList estão bloqueadas neste aparelho. Para liberar no Android, segure o dedo no ícone do SmartList, toque em Informações do app, depois em Notificações, e ligue. Se você usa pelo Chrome, toque no ícone ao lado do endereço, em Permissões e em Notificações.',
  falhou: 'Não foi possível ligar os avisos. Tente de novo. Se não der certo, feche o app, abra outra vez e tente.',
};

/** Se há o que ligar ou desligar aqui. */
export const useTemAvisos = (lista: Lista): boolean => {
  const estado = useEstadoAvisos();
  return estado !== 'desconfigurado' && estado !== 'vendo' && !lista.arquivada;
};

/** Liga e desliga os avisos desta lista. Some quando o projeto não tem as chaves dos avisos. */
export function BotaoAvisos({ lista, eu }: { lista: Lista; eu: Membro }) {
  const estado = useEstadoAvisos();
  const conectado = useConectado();
  if (estado === 'desconfigurado' || estado === 'vendo' || lista.arquivada) return null; // o mesmo de `useTemAvisos`

  const recebe = recebeAvisos(lista, eu);
  const ligado = estado === 'ligado';
  const semInternet = !ligado && !conectado && estado !== 'sem-suporte' && estado !== 'pedindo';
  const parado = semInternet || estado === 'pedindo';

  async function tocar() {
    if (parado) return;
    if (ligado) return definirAviso(lista, !recebe);
    try {
      // Ligar por esta lista liga o aparelho e, se a pessoa a tinha desligado, a lista também.
      if ((await ligarAvisos()) === 'ligado' && !recebe) definirAviso(lista, true);
    } catch (erro) { console.error(erro); } // o recado muda sozinho
  }

  const recado = semInternet ? 'Sem internet, não dá para ligar os avisos. Tente quando ela voltar.'
    : !ligado ? RECADOS[estado]
      : recebe ? 'Avisos ligados: este aparelho avisa quando alguém incluir um item ou der baixa nesta lista.' : 'Os avisos desta lista estão desligados.';
  return (
    <>
      <h2 className={linhas.titulo}>Avisos</h2>
      <Bloco className={simples.pilha}>
        <p role="status">{recado}</p>
        {estado !== 'sem-suporte' && (
          // Um botão só, que troca de palavra: assim o foco não se perde quando o estado muda.
          <Botao aria-disabled={parado} onClick={(e) => { segurarToque(e); void tocar(); }}>
            {ligado && recebe ? 'Parar avisos desta lista' : estado === 'negado' && !semInternet ? 'Já liberei' : 'Receber avisos'}
          </Botao>
        )}
        {estado === 'desligado' && !semInternet && (
          <p className={simples.apoio}>Este aparelho passa a avisar também das suas outras listas. Para não receber de alguma, abra a lista e desligue.</p>
        )}
        {ligado && <p className={simples.apoio}>Ligar ou desligar uma lista vale para todos os seus aparelhos.</p>}
      </Bloco>
    </>
  );
}
