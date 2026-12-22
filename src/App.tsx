import type { User } from 'firebase/auth';
import { useEffect, useState, type ReactNode } from 'react';
import { configFaltando } from './dados/firebase';
import { aoRecusar, conferirAntigas, dispensarRecusas, usePendentes, type Operacao } from './dados/pendentes';
import { useSessao, type Sessao } from './dados/sessao';
import { Entrar } from './telas/entrar/Entrar';
import { AvisoRecusa } from './ui/AvisoRecusa';
import { AvisoVersao } from './ui/AvisoVersao';
import { BarraConexao } from './ui/BarraConexao';
import { BotaoSair } from './ui/BotaoSair';

/** O que aparece para quem entrou. */
function Dentro({ usuario, pendentes }: { usuario: User; pendentes: number }) {
  const [recusas, setRecusas] = useState<Operacao[]>([]);

  useEffect(() => {
    // A mesma recusa pode chegar por dois caminhos; o `id` evita mostrar em dobro.
    const mostrar = (novas: Operacao[]) =>
      setRecusas((atuais) => [...new Map([...atuais, ...novas].map((op) => [op.id, op])).values()]);
    const parar = aoRecusar(mostrar);
    let ativo = true;
    void conferirAntigas().then((ops) => { if (ativo) mostrar(ops); });
    // Pede ao navegador para não apagar os dados quando faltar espaço. Se ele negar, o app funciona igual.
    navigator.storage?.persist?.().catch(() => {});
    return () => {
      ativo = false;
      parar();
      setRecusas([]);
    };
  }, [usuario.uid]);

  return (
    <>
      <AvisoRecusa
        recusas={recusas}
        aoDispensar={(vistas) => {
          dispensarRecusas(vistas);
          setRecusas((atuais) => atuais.filter((op) => !vistas.includes(op)));
        }}
      />
      <p>{usuario.displayName || usuario.email}</p>
      <BotaoSair pendentes={pendentes} />
    </>
  );
}

function Conteudo({ sessao: { estado, usuario }, pendentes }: { sessao: Sessao; pendentes: number }) {
  if (estado === 'sobras') {
    return (
      <p role="alert">
        Ainda há dados da conta anterior neste aparelho. Feche as outras abas do SmartList e abra o app de novo.
      </p>
    );
  }
  if (usuario) return <Dentro usuario={usuario} pendentes={pendentes} />;
  // Enquanto a sessão carrega não mostra nada, para a tela de entrar não piscar.
  return estado === 'fora' ? <Entrar /> : null;
}

function Casca({ pendentes, children }: { pendentes: number; children: ReactNode }) {
  return (
    <>
      <BarraConexao pendentes={pendentes} />
      <main>
        <h1>SmartList</h1>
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
