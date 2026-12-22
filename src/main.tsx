import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { AvisoVersao } from './ui/AvisoVersao';
import './ui/tokens.css';

// Atalhos dos testes; some da versão de publicar.
if (import.meta.env.MODE === 'emulador' && import.meta.env.VITE_EMULADOR === '1') void import('./dados/bancada');
// Endereço /exemplo: tela com dados de mentira para aprovar o visual. A condição fica escrita por inteiro
// para o empacotador ver que é sempre falsa na versão de publicar e nem criar o arquivo.
const Exemplo =
  import.meta.env.MODE === 'emulador' && import.meta.env.VITE_EMULADOR === '1' && window.location.pathname === '/exemplo'
    ? lazy(async () => ({ default: (await import('./telas/lista/Exemplo')).Exemplo }))
    : null;

createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    {Exemplo ? (
      <Suspense>
        <Exemplo
          papel={window.location.search.includes('papel=baixa') ? 'baixa' : 'editor'}
          numerosGrandes={window.location.search.includes('numeros=grandes')}
        />
        <AvisoVersao />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
);
