// As visões guardadas: a faixa no alto da lista, para trocar com um toque, e a folha de guardar e de mudar.
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { erroNoNome, NOME_MAXIMO } from '../../dominio/nome';
import { podeApagarVisao, podeMudarVisao } from '../../dominio/permissao';
import type { Membro, Visao } from '../../dominio/tipos';
import { Botao } from '../../ui/Botao';
import { Campo } from '../../ui/Campo';
import { Icone } from '../../ui/Icone';
import opcoes from '../../ui/Opcoes.module.css';
import simples from '../inicio/Inicio.module.css';
import pessoas from '../pessoas/Pessoas.module.css';
import estilos from './Visoes.module.css';

interface PropsFaixa {
  visoes: Visao[];
  aberta: Visao | null;
  mexida: boolean;
  /** Nada filtrado nem mudado: a lista como ela é. */
  tudo: boolean;
  aoAbrir: (v: Visao | null) => void;
  /** Se vier, a visão aberta ganha o botão de mudar o nome, dividir e apagar. */
  aoConfigurar?: () => void;
}

/** Só aparece quando há alguma visão guardada: quem não usa não vê nada a mais. */
export function FaixaVisoes({ visoes, aberta, mexida, tudo, aoAbrir, aoConfigurar }: PropsFaixa) {
  const faixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const [f, b] = [faixa.current, faixa.current?.querySelector<HTMLElement>('[aria-pressed="true"]')];
    // Só para o lado: `scrollIntoView` também mexeria na altura da página.
    if (f && b) f.scrollLeft = b.offsetLeft - (f.clientWidth - b.offsetWidth) / 2;
  }, [aberta?.id]);
  const pilula = (v: Visao | null, nome: string, ligada: boolean) => (
    <button type="button" key={v?.id ?? ''} title={nome.length > 30 ? nome : undefined} aria-pressed={ligada} className={`${opcoes.opcao} ${opcoes.neutra}`} onClick={() => aoAbrir(v)}>{ligada && <Icone nome="check" />}<span>{nome}</span></button>
  );
  return (
    <div ref={faixa} role="group" aria-label="Visões" data-rola className={estilos.faixa}>
      {pilula(null, 'Todos os itens', tudo)}
      {visoes.flatMap((v) => [
        pilula(v, v.nome, v.id === aberta?.id && !mexida),
        v.id === aberta?.id && aoConfigurar && (
          <button type="button" key={`${v.id}/`} aria-label={`Opções da visão ${v.nome}`} className={`${opcoes.opcao} ${opcoes.neutra} ${estilos.opcoes}`} onClick={aoConfigurar}><Icone nome="pontos" /></button>
        ),
      ])}
    </div>
  );
}

interface PropsFolha {
  /** Nula: guardar uma nova. */
  visao: Visao | null;
  visoes: Visao[];
  sugestao: string;
  eu: Membro;
  edita: boolean;
  nomeDoDono: string;
  aoGuardar: (v: Pick<Visao, 'nome' | 'equipe'>) => void;
  aoApagar: () => void;
}

/** Miolo da folha. Quem não edita a lista guarda só para si. */
export function FolhaVisao({ visao, visoes, sugestao, eu, edita, nomeDoDono, aoGuardar, aoApagar }: PropsFolha) {
  const [nome, setNome] = useState(visao?.nome ?? sugestao);
  const [equipe, setEquipe] = useState(!!visao?.equipe && edita);
  const [erro, setErro] = useState<string | null>(null);
  const [apagando, setApagando] = useState(false);
  const campo = useRef<HTMLInputElement>(null);
  const grupo = useId();
  const minha = !visao || visao.dono === eu.uid;

  if (visao && apagando) {
    return (
      <div className={simples.semBorda}>
        <p>{visao.equipe ? `A visão ${visao.nome} some para todos que veem a lista.` : `A visão ${visao.nome} some, e só você a via.`} Os itens continuam.</p>
        <Botao ref={(b: HTMLButtonElement | null) => b?.focus()} onClick={() => setApagando(false)}>Cancelar</Botao>
        <Botao principal onClick={aoApagar}>Apagar visão</Botao>
      </div>
    );
  }

  function guardar(e: FormEvent) {
    e.preventDefault();
    const igual = (v: Visao) => v.id !== visao?.id && v.nome.localeCompare(nome.trim(), 'pt-BR', { sensitivity: 'base' }) === 0;
    const problema = erroNoNome(nome, 'da visão') ?? (visoes.some(igual) ? 'Já há uma visão com esse nome. Use outro.' : null);
    if (!problema) return aoGuardar({ nome, equipe });
    setErro(problema);
    campo.current?.focus();
  }
  const quem = (valor: boolean, texto: string, explica: string) => (
    <label className={pessoas.marcar}>
      <input type="radio" name={grupo} checked={equipe === valor} onChange={() => setEquipe(valor)} />
      <span>{texto}<small>{explica}</small></span>
    </label>
  );
  const muda = !visao || podeMudarVisao(visao, eu, edita) || minha;
  return (
    <form className={simples.semBorda} onSubmit={guardar} noValidate>
      <Campo rotulo="Nome da visão" ref={campo} data-foco-inicial={visao ? undefined : true} value={nome} maxLength={NOME_MAXIMO} erro={erro} enterKeyHint="done"
        onFocus={(e) => { if (!visao) e.target.select(); }} onChange={(e) => { setNome(e.target.value); setErro(null); }} />
      {!minha ? <p className={simples.apoio}>Criada por {nomeDoDono}. Todos que veem a lista veem esta visão, e a mudança vale para todos.</p>
        : !edita ? <p className={simples.apoio}>Só você vai ver esta visão.</p>
          : (
            <fieldset className={`${pessoas.opcoes} ${estilos.quem}`}>
              <legend>Quem vê</legend>
              {quem(false, 'Só eu', 'Aparece no alto da lista só para você, em qualquer aparelho.')}
              {quem(true, 'Todos que veem a lista', 'Aparece no alto da lista para a equipe.')}
            </fieldset>
          )}
      {muda && <Botao type="submit" principal>{visao ? 'Salvar' : 'Guardar visão'}</Botao>}
      {visao && podeApagarVisao(visao, eu) && <Botao onClick={() => setApagando(true)}>Apagar visão…</Botao>}
    </form>
  );
}
