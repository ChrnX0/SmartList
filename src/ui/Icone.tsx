import estilos from './Icone.module.css';

const TRACOS = {
  check: 'M6.5 12.5l3.6 3.6 7.4-8',
  menos: 'M7 12h10',
  mais: 'M7 12h10M12 7v10',
  seta: 'M8 10.5l4 4 4-4',
  pontos: 'M6 11.3a.7.7 0 1 0 0 1.4.7.7 0 0 0 0-1.4zM12 11.3a.7.7 0 1 0 0 1.4.7.7 0 0 0 0-1.4zM18 11.3a.7.7 0 1 0 0 1.4.7.7 0 0 0 0-1.4z',
  voltar: 'M14 7l-5 5 5 5',
  filtro: 'M5 8h14M8 12h8M10.5 16h3',
  fechar: 'M8 8l8 8M16 8l-8 8',
  casa: 'M5 11.5L12 5.5l7 6M7 10v8.5h10V10',
};

/** Desenho de linha, na cor do texto em volta. O leitor de tela não o lê: o nome fica no botão. */
export function Icone({ nome, className = '' }: { nome: keyof typeof TRACOS; className?: string }) {
  return (
    <svg className={`${estilos.icone} ${className}`} viewBox="0 0 24 24" aria-hidden="true">
      <path d={TRACOS[nome]} />
    </svg>
  );
}
