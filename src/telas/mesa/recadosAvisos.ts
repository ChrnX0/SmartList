import type { EstadoAvisos } from '../../dados/avisos';

/** O que dizer quando este aparelho não está recebendo avisos. */
export const RECADOS: Partial<Record<EstadoAvisos, string>> = {
  'sem-suporte': 'Este navegador não recebe avisos. No Android, abra o SmartList no Chrome. No iPhone, coloque o app na Tela de Início e abra por ali.',
  desligado: 'Este aparelho pode avisar quando alguém incluir um item ou der baixa nesta lista. Ele vai perguntar se você deixa: toque em Permitir.',
  pedindo: 'Ligando os avisos… Se o aparelho perguntar, toque em Permitir.',
  negado: 'As notificações do SmartList estão bloqueadas neste aparelho. Para liberar no Android, segure o dedo no ícone do SmartList, toque em Informações do app, depois em Notificações, e ligue. Se você usa pelo Chrome, toque no ícone ao lado do endereço, em Permissões e em Notificações.',
  falhou: 'Não foi possível ligar os avisos. Tente de novo. Se não der certo, feche o app, abra outra vez e tente.',
};
