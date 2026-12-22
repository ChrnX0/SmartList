import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './ui/tokens.css';

// Atalhos dos testes; some da versão de publicar.
if (import.meta.env.MODE === 'emulador' && import.meta.env.VITE_EMULADOR === '1') void import('./dados/bancada');

createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
