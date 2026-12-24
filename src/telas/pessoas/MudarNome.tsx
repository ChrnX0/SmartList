import { useRef, useState, type FormEvent } from 'react';
import { erroNoNome, NOME_MAXIMO } from '../../dominio/nome';
import { Botao } from '../../ui/Botao';
import { Campo } from '../../ui/Campo';
import { useRascunho } from '../../ui/useRascunho';
import estilos from './Pessoas.module.css';

/** Miolo da folha que muda um nome. `de` completa as frases de erro: "Digite o nome da empresa". Igual ao atual, não grava. */
export function MudarNome({ atual, rotulo, de, explica, aoSalvar, aoTerminar }: {
  atual: string; rotulo: string; de: string; explica: string; aoSalvar: (nome: string) => void; aoTerminar: () => void;
}) {
  const { texto, atualMudou, escrever } = useRascunho(atual);
  const [erro, setErro] = useState<string | null>(null);
  const campo = useRef<HTMLInputElement>(null);

  function salvar(e: FormEvent) {
    e.preventDefault();
    const problema = erroNoNome(texto, de);
    if (problema) {
      setErro(problema);
      campo.current?.focus();
      return;
    }
    if (texto.trim() !== atual) aoSalvar(texto);
    aoTerminar();
  }

  return (
    <form className={estilos.pilha} onSubmit={salvar} noValidate>
      <p>{explica}</p>
      <Campo rotulo={rotulo} ref={campo} data-foco-inicial value={texto} maxLength={NOME_MAXIMO} erro={erro}
        onChange={(e) => { escrever(e.target.value); setErro(null); }} />
      <p role="status">{atualMudou && `O nome mudou para "${atual}". Se você salvar, vale o que está no campo.`}</p>
      <Botao type="submit" principal>Salvar</Botao>
    </form>
  );
}
