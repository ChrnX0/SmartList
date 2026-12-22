import type { User } from 'firebase/auth';
import { useEffect, type ReactNode } from 'react';
import { configFaltando } from './dados/firebase';
import { dispensarRecusas, usePendentes, useRecusas, vigiarAntigas } from './dados/pendentes';
import { useSessao, type Sessao } from './dados/sessao';
import { Entrar } from './telas/entrar/Entrar';
import { AvisoRecusa } from './ui/AvisoRecusa';
import { AvisoVersao } from './ui/AvisoVersao';
import { BarraConexao } from './ui/BarraConexao';
import { BotaoSair } from './ui/BotaoSair';
import estilos from './ui/BotaoSair.module.css';

/** O que aparece para quem entrou. */
function Dentro({ usuario, pendentes }: { usuario: User; pendentes: number }) {
  const recusas = useRecusas();

  useEffect(() => {
    // Pede ao navegador para não apagar os dados quando faltar espaço. Se ele negar, o app funciona igual.
    navigator.storage?.persist?.().catch(() => {});
    return vigiarAntigas();
  }, [usuario.uid]);

  return (
    <>
      <AvisoRecusa
        recusas={recusas}
        aoDispensar={(vistas) => {
          dispensarRecusas(vistas);
          // O botão tocado some; sem isto, quem usa teclado ou leitor de tela perderia o lugar na página.
          document.getElementById('titulo')?.focus();
        }}
      />
      <p>{usuario.displayName || usuario.email}</p>
      <BotaoSair pendentes={pendentes} recusas={recusas} />
    </>
  );
}

/** O app não pode abrir sem misturar os dados de duas pessoas. Só tenta de novo quando a pessoa pede. */
function Parado({ texto }: { texto: string }) {
  return (
    <>
      <p role="alert">{texto}</p>
      <button type="button" className={estilos.botao} onClick={() => window.location.reload()}>
        Tentar de novo
      </button>
    </>
  );
}

function Conteudo({ sessao, pendentes }: { sessao: Sessao; pendentes: number }) {
  switch (sessao.estado) {
    case 'dentro':
      return <Dentro usuario={sessao.usuario} pendentes={pendentes} />;
    case 'fora':
      return <Entrar />;
    case 'saindo':
      return <p role="status">Saindo…</p>;
    case 'limpando':
      return <p role="status">Apagando os dados da conta anterior…</p>;
    case 'sobras':
      return (
        <Parado texto="Ainda há dados da conta anterior neste aparelho. Feche as outras abas do SmartList e tente de novo." />
      );
    case 'falhou':
      return (
        <Parado texto="Não foi possível preparar este aparelho para a sua conta. Veja se há espaço livre na memória e tente de novo." />
      );
    case 'carregando':
      return null; // não mostra nada, para a tela de entrar não piscar
  }
}

function Casca({ pendentes, children }: { pendentes: number; children: ReactNode }) {
  return (
    <>
      <BarraConexao pendentes={pendentes} />
      <main>
        <h1 id="titulo" tabIndex={-1}>SmartList</h1>
        {children}
      </main>
      <AvisoVersao />
    </>
  );
}

function AppConfigurado() {
  // A sessão fica aqui em cima porque a contagem é por pessoa: ela precisa ser refeita quando alguém entra.
  const sessao = useSessao();
  const pendentes = usePendentes();
  return (
    <Casca pendentes={pendentes}>
      <Conteudo sessao={sessao} pendentes={pendentes} />
    </Casca>
  );
}

export function App() {
  if (configFaltando.length === 0) return <AppConfigurado />;
  return (
    <Casca pendentes={0}>
      <p role="alert">O app ainda não foi configurado. Faltam: {configFaltando.join(', ')}.</p>
    </Casca>
  );
}
