import { configFaltando } from './dados/firebase';
import { useSessao } from './dados/sessao';
import { Entrar } from './telas/entrar/Entrar';
import { AvisoVersao } from './ui/AvisoVersao';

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
