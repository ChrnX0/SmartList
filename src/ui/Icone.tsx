import estilos from './Icone.module.css';

const TRACOS = {
  check: 'M6.5 12.5l3.6 3.6 7.4-8',
  menos: 'M7 12h10',
  mais: 'M7 12h10M12 7v10',
  seta: 'M8 10.5l4 4 4-4',
  voltar: 'M14 7l-5 5 5 5',
  buscar: 'M16.5 11a5.5 5.5 0 1 1-11 0a5.5 5.5 0 0 1 11 0M15.2 15.2L19 19',
};

/** Desenho de linha, na cor do texto em volta. O leitor de tela não o lê: o nome fica no botão. */
export function Icone({ nome, className = '' }: { nome: keyof typeof TRACOS; className?: string }) {
  return (
    <svg className={`${estilos.icone} ${className}`} viewBox="0 0 24 24" aria-hidden="true">
      <path d={TRACOS[nome]} />
    </svg>
  );
}
