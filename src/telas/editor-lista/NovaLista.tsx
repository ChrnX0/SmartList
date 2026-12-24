import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { EmpresaAtual } from '../../dados/empresa';
import { criarEspaco, criarLista, NOME_MAXIMO, useEspacos, useSituacaoListas } from '../../dados/listas';
import { MODELOS } from '../../dominio/modelos';
import { erroNoNome } from '../../dominio/nome';
import { Bloco } from '../../ui/Bloco';
import { Botao } from '../../ui/Botao';
import { Campo, Escolha } from '../../ui/Campo';
import linhas from '../../ui/Linhas.module.css';
import { irPara } from '../../ui/rota';
import { Topo } from '../../ui/Topo';
import { useConectado } from '../../ui/useConectado';
import { lembrarAberta } from '../inicio/Inicio';
import estilos from '../inicio/Inicio.module.css';
import { ehBase, NOMES_MODELOS, type Base } from '../inicio/modelos';

const PRIMEIRO_ESPACO = 'Geral';
const camposDe = (base: Base) => (base === 'vazia' ? ['Nome'] : MODELOS[base].campos.map((c) => c.nome));
const nomeDoModelo = (base: string | null) => NOMES_MODELOS.find((m) => m.base === base)?.nome ?? '';

function EscolherModelo({ aoEscolher }: { aoEscolher: (base: Base) => void }) {
  const id = useId();
  return (
    <section data-largo>
      <h2 id={id} className={linhas.titulo}>Escolha um modelo</h2>
      <Bloco className={estilos.semCaixa}>
        <ul className={`${linhas.linhas} ${estilos.galeria}`} aria-labelledby={id}>
          {[...NOMES_MODELOS, { base: 'vazia' as const, nome: 'Lista vazia', serve: 'Só com o nome do item, para montar do seu jeito' }].map((m) => (
            <li key={m.base}><button type="button" className={linhas.linha} onClick={() => aoEscolher(m.base)}>
              <span>{m.nome}<small>{m.serve}</small></span>
              {/* O que a lista já traz: só onde há largura para mostrar. */}
              <span className={estilos.previa} aria-hidden="true">{camposDe(m.base).map((c) => <i key={c}>{c}</i>)}</span>
            </button></li>
          ))}
        </ul>
      </Bloco>
    </section>
  );
}

/** Dá nome à lista e escolhe o espaço. `busca`: o que veio no endereço, `?modelo=…&espaco=…`. */
export function NovaLista({ eu, busca }: { eu: EmpresaAtual['eu']; busca: string }) {
  const pedido = new URLSearchParams(busca);
  const noEndereco = pedido.get('modelo');
  const [base, setBase] = useState<Base | null>(ehBase(noEndereco) ? noEndereco : null);
  const [nome, setNome] = useState(nomeDoModelo(noEndereco));
  const [espacoId, setEspacoId] = useState(pedido.get('espaco'));
  const [nomeEspaco, setNomeEspaco] = useState(PRIMEIRO_ESPACO);
  const [erro, setErro] = useState<'nome' | 'espaco' | null>(null);
  const [campo, campoEspaco] = [useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null)];
  const espacos = useEspacos().filter((e) => !e.arquivado && (eu.organizador || e.criadores.includes(eu.uid)));
  const espaco = espacos.find((e) => e.id === espacoId) ?? espacos[0];
  const { confirmado, falhou } = useSituacaoListas();
  const conectado = useConectado();
  useEffect(() => lembrarAberta('nova'), []);

  // A cópia do aparelho pode estar incompleta: sem espaço nela, só o servidor diz se não há mesmo. Sem internet, quem
  // organiza cria o primeiro assim mesmo, como no início.
  const naoSeSabe = !espaco && !confirmado && (conectado || !eu.organizador);

  function escolher(b: Base | null) {
    setBase(b);
    setNome(nomeDoModelo(b));
    setErro(null);
    document.getElementById('titulo')?.focus(); // o botão tocado sai da tela
  }

  function criar(e: FormEvent) {
    e.preventDefault();
    const falta = erroNoNome(nome, '') ? 'nome' : !espaco && erroNoNome(nomeEspaco, '') ? 'espaco' : null;
    setErro(falta);
    if (falta) return (falta === 'nome' ? campo : campoEspaco).current?.focus();
    const id = criarLista(espaco?.id ?? criarEspaco(nomeEspaco), nome, base!);
    irPara(`/lista/${id}`, true); // voltar da lista nova leva ao início, não a este formulário
  }

  return (
    <>
      <Topo titulo="Nova lista" />
      {naoSeSabe ? (
        <Bloco className={estilos.pilha}>
          <p role="status">
            {falhou ? 'Não foi possível carregar os espaços. O app continua tentando.'
              : conectado ? 'Carregando os espaços…' : 'Sem internet, não dá para saber onde você pode criar listas.'}
          </p>
        </Bloco>
      ) : !espaco && !eu.organizador ? <Bloco className={estilos.pilha}><p>Você não pode criar listas aqui. Peça a quem organiza a empresa.</p></Bloco>
        : !base ? <EscolherModelo aoEscolher={escolher} /> : (
          <Bloco>
            <form className={estilos.pilha} onSubmit={criar} noValidate>
              <Campo rotulo="Nome da lista" ref={campo} value={nome} maxLength={NOME_MAXIMO} erro={erro === 'nome' ? 'Digite o nome da lista.' : null}
                onChange={(e) => { setNome(e.target.value); setErro(null); }} />
              {!espaco && (
                <>
                  <Campo rotulo="Nome do espaço" ref={campoEspaco} value={nomeEspaco} maxLength={NOME_MAXIMO} erro={erro === 'espaco' ? 'Digite o nome do espaço.' : null}
                    onChange={(e) => { setNomeEspaco(e.target.value); setErro(null); }} />
                  <p className={estilos.apoio}>O espaço junta as listas de um lugar ou de uma equipe. Este é o primeiro.</p>
                </>
              )}
              {espaco && espacos.length > 1 && <Escolha rotulo="Espaço" valor={espaco.id} opcoes={espacos} aoEscolher={setEspacoId} />}
              {espaco && espacos.length === 1 && <p>Espaço: {espaco.nome}</p>}
              <p className={estilos.apoio}>
                Campos: {camposDe(base).join(', ')}. No começo, só você e quem organiza a empresa veem a lista.
              </p>
              <Botao type="submit" principal>Criar lista</Botao>
              <Botao onClick={() => escolher(null)}>Escolher outro modelo</Botao>
            </form>
          </Bloco>
        )}
    </>
  );
}
