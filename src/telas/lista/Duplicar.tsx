import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { EmpresaAtual } from '../../dados/empresa';
import { buscarItens, itensDoAparelho } from '../../dados/itens';
import { duplicarLista, NOME_MAXIMO, useEspacos, useListas, useSituacaoListas } from '../../dados/listas';
import { ativos, referenciasDe } from '../../dominio/estrutura';
import { tituloItem } from '../../dominio/item';
import { podeDuplicar } from '../../dominio/permissao';
import type { Item, Lista } from '../../dominio/tipos';
import { Bloco } from '../../ui/Bloco';
import { Botao } from '../../ui/Botao';
import { Campo } from '../../ui/Campo';
import linhas from '../../ui/Linhas.module.css';
import { irPara, voltar } from '../../ui/rota';
import { segurarToque } from '../../ui/toqueDuplo';
import { Topo } from '../../ui/Topo';
import { useConectado } from '../../ui/useConectado';
import estilos from '../inicio/Inicio.module.css';
import pessoas from '../pessoas/Pessoas.module.css';
import { SemLista, useLista } from './SemLista';

const ESPERA_NOMES = 1000;
/** Espera `promessa`, mas não mais que `ms`. */
async function noMaximo(ms: number, promessa: Promise<unknown>): Promise<void> {
  let relogio: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([promessa, new Promise((passou) => { relogio = setTimeout(passou, ms); })]);
  clearTimeout(relogio);
}

const COPIA = ' (cópia)';
const RECADOS = {
  parada: null, buscando: 'Buscando os itens…', falhou: 'Não foi possível buscar os itens, e nada foi duplicado. Tente de novo.',
  recusou: 'Não foi possível duplicar, e nada foi criado. Tente de novo.',
};
const nomeDaCopia = (nome: string) => nome.slice(0, NOME_MAXIMO - COPIA.length).trimEnd() + COPIA;

/**
 * Um aviso por campo que o servidor vai tirar da cópia, porque quem duplica não tem papel na lista de onde ele vem.
 * `certo`: o servidor já disse quais listas a pessoa vê; antes disso, a lista que falta pode só não ter chegado.
 */
function camposQueSaem(lista: Lista, minhas: Lista[], certo: boolean): string[] {
  return ativos(lista.campos).filter((c) => c.tipo === 'referencia' && c.listaRef && !minhas.some((l) => l.id === c.listaRef))
    .map((c) => !certo ? `O campo ${c.nome} pode não ir na cópia: ainda não deu para confirmar se você tem acesso à lista ${c.listaRefNome ? `${c.listaRefNome}, ` : ''}de onde ele vem.`
      : `O campo ${c.nome} não vai na cópia: ele vem ${c.listaRefNome ? `da lista ${c.listaRefNome}, que` : 'de uma lista que'} não foi liberada para você. Se precisar dele, peça acesso a quem organiza a empresa antes de duplicar.`);
}

function Formulario({ lista, atual }: { lista: Lista; atual: EmpresaAtual }) {
  const [nome, setNome] = useState(() => nomeDaCopia(lista.nome));
  const [erro, setErro] = useState<string | null>(null);
  const [comItens, setComItens] = useState(true);
  const [busca, setBusca] = useState<'parada' | 'buscando' | 'falhou' | 'recusou'>('parada');
  const minhas = useListas();
  const { confirmado } = useSituacaoListas();
  const conectado = useConectado();
  const campo = useRef<HTMLInputElement>(null);
  const agora = useRef(lista); // a lista pode mudar enquanto os itens chegam
  useEffect(() => { agora.current = lista; });
  const naTela = useRef(true);
  useEffect(() => { naTela.current = true; return () => { naTela.current = false; }; }, []);
  const duplicando = useRef(false); // um toque duplo, ou dois Enter, fazem uma cópia só
  const levar = comItens && conectado;
  const saem = atual.eu.organizador ? [] : camposQueSaem(lista, minhas, confirmado);

  async function duplicar(e: FormEvent) {
    e.preventDefault();
    if (duplicando.current) return;
    if (!nome.trim()) {
      setErro('Digite o nome da lista.');
      campo.current?.focus();
      return;
    }
    duplicando.current = true;
    let itens: Item[] | null = null;
    const refs = new Map<string, Map<string, Item>>(); // só para o nome dos itens, se a cópia for recusada
    if (levar) {
      setBusca('buscando');
      try {
        const { id: empresaId } = atual.empresa;
        itens = await buscarItens({ empresaId, listaId: lista.id });
        const lidos = Promise.all(referenciasDe(lista.campos).map(async (listaId) => { refs.set(listaId, await itensDoAparelho({ empresaId, listaId })); }));
        await noMaximo(ESPERA_NOMES, lidos); // nome é só para o aviso: não vale segurar a cópia
      } catch (falha) {
        console.error(falha);
        duplicando.current = false;
        if (naTela.current) setBusca('falhou');
        return;
      }
      if (!naTela.current) return; // saiu, ou perdeu o acesso: desistiu
    }
    let nova: string;
    try {
      nova = duplicarLista(agora.current, nome, itens, (i) => tituloItem(i, agora.current, refs, new Map(minhas.map((l) => [l.id, l]))));
    } catch (falha) {
      console.error(falha); // nada foi gravado: ver duplicarLista
      duplicando.current = false;
      setBusca('recusou');
      return;
    }
    irPara(`/lista/${nova}`, true);
  }

  return (
    <Bloco>
      <form className={estilos.pilha} onSubmit={(e) => void duplicar(e)} noValidate>
        <Campo rotulo="Nome da lista nova" ref={campo} value={nome} maxLength={NOME_MAXIMO} erro={erro}
          onChange={(e) => { setNome(e.target.value); setErro(null); }} />
        <label className={pessoas.marcar}>
          <input type="checkbox" checked={levar} disabled={!conectado} onChange={(e) => setComItens(e.target.checked)} />
          <span>Levar os itens<small>Também os concluídos. Todos começam sem nada baixado e com a data de hoje.</small></span>
        </label>
        {!conectado && <p role="status">Sem internet, os itens não vão: a cópia deste aparelho pode estar incompleta. Dá para duplicar só os campos, ou esperar a internet voltar.</p>}
        {saem.map((t) => <p key={t}>{t}</p>)}
        <p className={estilos.apoio}>A lista nova fica no mesmo espaço, com os mesmos campos. Quem tem acesso a esta recebe acesso à nova {conectado ? 'em instantes' : 'quando a internet voltar'}.</p>
        <p role="status">{RECADOS[busca]}</p>
        <Botao type="submit" principal aria-disabled={busca === 'buscando'} onClick={segurarToque}>Duplicar</Botao>
      </form>
    </Bloco>
  );
}

/** Abre uma lista nova a partir desta, como o pedido da semana a partir do anterior. */
export function Duplicar({ id, atual }: { id: string; atual: EmpresaAtual }) {
  const { lista, jaViu } = useLista(id);
  const espacos = useEspacos();
  const { confirmado } = useSituacaoListas();
  const conectado = useConectado();
  if (!lista) return <SemLista id={id} jaViu={jaViu} />;
  const espaco = espacos.find((e) => e.id === lista.espacoId);
  return (
    <>
      <Topo titulo="Duplicar lista" aoVoltar={() => voltar(`/lista/${id}`)} />
      <p className={linhas.nota}>Lista {lista.nome}</p>
      {podeDuplicar(espaco, atual.eu) ? <Formulario lista={lista} atual={atual} /> : (
        <Bloco className={estilos.pilha}>
          <p role="status">
            {espaco || confirmado ? 'Você não pode criar listas neste espaço. Peça a quem organiza a empresa.'
              : conectado ? 'Carregando o espaço…' : 'Sem internet, não dá para saber se você pode criar listas neste espaço.'}
          </p>
        </Bloco>
      )}
    </>
  );
}
