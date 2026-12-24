import { useId, useRef, useState, type FormEvent } from 'react';
import { criarEmpresa } from '../../dados/empresa';
import { erroNoNome, NOME_MAXIMO } from '../../dominio/nome';
import { Bloco } from '../../ui/Bloco';
import { Botao } from '../../ui/Botao';
import { Campo } from '../../ui/Campo';
import { useConectado } from '../../ui/useConectado';
import estilos from './Inicio.module.css';
import { faltouInternet, recusado, semResposta, useEnvio } from './useEnvio';

// O app não sabe por que o servidor recusou, então o texto diz que a criação "pode" estar fechada.
const explicar = (saida: string) => (falha: unknown) => semResposta(falha)
  ? 'O servidor não respondeu. Recarregue o app: se a empresa já tiver sido criada, ela vai aparecer.'
  : recusado(falha) ? `O servidor não aceitou criar a empresa. A criação de empresas pode estar fechada. ${saida}`
  : `Não foi possível criar a empresa. ${faltouInternet(falha) ? 'Verifique a internet e tente de novo.' : 'Tente de novo.'}`;

/** Para quem ainda não está em nenhuma empresa. `principal` é falso quando há um convite, que é a ação esperada. */
export function CriarEmpresa({ principal, email }: { principal: boolean; email: string }) {
  const [nome, setNome] = useState('');
  const [erroNome, setErroNome] = useState<string | null>(null);
  const { estado, erro, setErro, enviar } = useEnvio(explicar(principal
    ? `Para entrar numa empresa que já existe, peça a quem organiza um convite para ${email || 'o e-mail desta conta'}.`
    : 'Você ainda pode aceitar o convite desta tela.'));
  const conectado = useConectado();
  const campo = useRef<HTMLInputElement>(null);
  const id = useId();
  const parado = estado === 'parado';
  const pode = estado === 'travou' || (conectado && parado);

  function criar(e: FormEvent) {
    e.preventDefault();
    if (!pode) return;
    const problema = parado ? erroNoNome(nome, 'da empresa') : null;
    if (problema) {
      setErroNome(problema);
      campo.current?.focus();
      return;
    }
    void enviar(() => criarEmpresa(nome));
  }

  return (
    <Bloco>
      <form className={estilos.pilha} onSubmit={criar} noValidate>
        <p>
          {principal
            ? 'Para entrar numa empresa que já usa o SmartList, peça um convite para o e-mail desta conta. Ou crie a sua:'
            : 'Se não quiser aceitar, você pode criar a sua empresa:'}
        </p>
        <Campo rotulo="Nome da empresa" ref={campo} value={nome} maxLength={NOME_MAXIMO} readOnly={!parado}
          erro={erroNome}
          onChange={(e) => { setNome(e.target.value); setErroNome(null); setErro(null); }} />
        {/* `aria-disabled` e não `disabled`: um botão desligado perde o foco, e o teclado perderia o lugar. */}
        <Botao type="submit" principal={principal} aria-disabled={!pode} aria-describedby={id}>
          {parado ? 'Criar empresa' : estado === 'travou' ? 'Recarregar o app' : 'Criando…'}
        </Botao>
        <p id={id}>{!conectado && 'Criar empresa precisa de internet.'}</p>
        <p role="status">{estado === 'demorando' && 'Está demorando mais que o normal. O app continua tentando.'}</p>
        <p role="alert">{erro}</p>
      </form>
    </Bloco>
  );
}
