import { configFaltando } from './dados/firebase';
import { useSessao } from './dados/sessao';
import { Entrar } from './telas/entrar/Entrar';
import { AvisoVersao } from './ui/AvisoVersao';
import { BarraConexao } from './ui/BarraConexao';

function Conteudo() {
  const { estado, usuario } = useSessao();
  // Enquanto a sessão carrega não mostra nada, para a tela de entrar não piscar.
  if (estado === 'carregando') return null;
  if (estado === 'fora') return <Entrar />;
  return <p>{usuario?.displayName || usuario?.email}</p>;
}

export function App() {
  return (
    <>
      {/* A contagem de alterações ainda não enviadas chega com a sincronização das listas. */}
      <BarraConexao pendentes={0} />
      <main>
        <h1>SmartList</h1>
        {configFaltando.length > 0 ? (
          <p role="alert">O app ainda não foi configurado. Faltam: {configFaltando.join(', ')}.</p>
        ) : (
          <Conteudo />
        )}
      </main>
      <AvisoVersao />
    </>
  );
}
