import { corDaOpcao } from '../dominio/opcoes';
import cores from './Cores.module.css';
import estilos from './Marca.module.css';

/** A primeira letra do nome num quadrado colorido, para achar a lista de relance. Vai pelo CSS: quem lê o nome é o texto ao lado. */
export function Marca({ nome }: { nome: string }) {
  const letra = [...nome.trim()][0]?.toLocaleUpperCase('pt-BR') ?? '';
  return <span aria-hidden="true" data-letra={letra} className={`${estilos.marca} ${cores[`cor${corDaOpcao(undefined, nome)}`]}`} />;
}
