import { useState } from 'react';
import type { Ref } from '../../dados/itens';
import { useHistorico, type SituacaoBusca } from '../../dados/useItens';
import { horaExibida, podeDesfazer } from '../../dominio/item';
import type { Historico, Item, Membro } from '../../dominio/tipos';
import { Botao } from '../../ui/Botao';
import { Foto } from '../../ui/Foto';
import linhas from '../../ui/Linhas.module.css';
import { segurarToque } from '../../ui/toqueDuplo';
import { useConectado } from '../../ui/useConectado';
import { useFocoDeVolta } from '../../ui/useFocoDeVolta';
import estilos from './Lista.module.css';
import type { PapelNaTela } from './LinhaItem';
import { contarHistorico, mostrarHora, type Nomes } from './textos';

/** O que dizer quando o histórico pode não estar inteiro. Nulo: está. */
function recado(situacao: SituacaoBusca, vazio: boolean, conectado: boolean): string | null {
  if (situacao === 'negada') return 'Você não tem acesso ao histórico desta lista.';
  if (situacao === 'falhou') return `Não foi possível ${vazio ? 'carregar' : 'atualizar'} o histórico. O app continua tentando.`;
  if (situacao === 'pronta') return vazio ? 'Nada registrado ainda.' : null;
  if (!conectado) return 'Sem internet, pode faltar uma parte do histórico.';
  return vazio ? 'Carregando o histórico…' : null;
}

/** Miolo da folha do histórico: quem fez o quê, do mais novo ao mais antigo, e o desfazer de cada baixa. */
export function FolhaHistorico({ refLista, itemId, item, papel, eu, nomes, quem, aoDesfazer }: {
  refLista: Ref; itemId: string;
  /** Nulo se o item saiu da tela: ainda dá para ler o histórico, mas não para desfazer. */
  item: Item | null;
  papel: PapelNaTela; eu: string; nomes: Nomes; quem: (uid: string) => Pick<Membro, 'nome' | 'fotoUrl'>; aoDesfazer: (item: Item, h: Historico) => void;
}) {
  const { registros, haMais, buscarMais, situacao } = useHistorico(refLista, itemId);
  const conectado = useConectado();
  const [desfeitas, setDesfeitas] = useState<ReadonlySet<string>>(new Set()); // até o estorno aparecer
  const sumindo = useFocoDeVolta(() => document.querySelector('dialog[open] button'));
  // O estorno vem sempre depois da baixa, então está entre os já buscados sempre que ela está.
  const estornadas = new Set([...desfeitas, ...registros.flatMap((h) => (h.tipo === 'estorno' && h.alvo ? [h.alvo] : []))]);
  const texto = recado(situacao, registros.length === 0, conectado);
  return (
    <div className={estilos.historico}>
      <p role="status">{texto}</p>
      <ul className={linhas.linhas}>
        {registros.map((h) => {
          const frases = contarHistorico(h, nomes);
          return (
            <li key={h.id} className={`${linhas.linha} ${estilos.registro}`}>
              <Foto membro={quem(h.uid)} />
              <span>
                {frases.map((f, i) => <span key={i} className={estilos.frase}>{f}</span>)}
                <small>{mostrarHora(horaExibida(h))}</small>
              </span>
              {item && !item.excluidoEm && podeDesfazer(h, item, eu, papel, estornadas) && (
                <Botao aria-label={`Desfazer: ${frases[0]}`} onClick={(e) => {
                  segurarToque(e); // o estorno entra no alto e empurra os outros: outro "Desfazer" pode parar debaixo do dedo
                  sumindo.current = e.currentTarget;
                  setDesfeitas(new Set([...desfeitas, h.id]));
                  aoDesfazer(item, h);
                }}>Desfazer</Botao>
              )}
            </li>
          );
        })}
      </ul>
      {haMais && <Botao onClick={buscarMais}>Ver mais antigos</Botao>}
    </div>
  );
}
