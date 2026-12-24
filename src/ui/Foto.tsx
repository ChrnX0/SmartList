import { useEffect, useState } from 'react';
import { estaVazio } from '../dominio/nome';
import type { Membro } from '../dominio/tipos';
import estilos from './Foto.module.css';

function iniciais(nome: string): string {
  if (estaVazio(nome)) return '?';
  const partes = nome.trim().split(/\s+/);
  const letras = [partes[0], partes.length > 1 ? partes.at(-1) : ''].map((p) => [...(p ?? '')][0] ?? '');
  return letras.join('').toLocaleUpperCase('pt-BR');
}

/** Uma das três cores, pela primeira letra do nome: a mesma pessoa fica sempre com a mesma. */
function cor(nome: string): string {
  const letra = iniciais(nome).codePointAt(0)!;
  return [estilos.cor1, estilos.cor2, estilos.cor3][letra % 3]!;
}

/** Foto da pessoa. Sem foto, ou se ela não carregar (sem internet, por exemplo), mostra as iniciais. */
export function Foto({ membro }: { membro: Pick<Membro, 'nome' | 'fotoUrl'> }) {
  // Guarda o endereço que falhou, e não "falhou": assim uma foto nova é tentada.
  const [falhou, setFalhou] = useState<string | null>(null);
  useEffect(() => {
    if (falhou === null) return;
    // Pode ter falhado só por falta de internet: quando ela volta, tenta de novo.
    const tentar = () => setFalhou(null);
    window.addEventListener('online', tentar);
    return () => window.removeEventListener('online', tentar);
  }, [falhou]);
  const temFoto = membro.fotoUrl !== '' && membro.fotoUrl !== falhou;
  // As iniciais fazem as vezes de foto: vão pelo CSS, para não contarem como texto do botão em volta.
  return (
    <span role="img" data-iniciais={temFoto ? undefined : iniciais(membro.nome)} aria-label={estaVazio(membro.nome) ? 'Pessoa sem nome' : membro.nome.trim().replace(/\s+/g, ' ')} className={`${estilos.foto} ${cor(membro.nome)}`}>
      {/* As fotos do Google podem ser recusadas quando o navegador conta de que site veio o pedido. */}
      {temFoto && <img src={membro.fotoUrl} alt="" referrerPolicy="no-referrer" onError={() => setFalhou(membro.fotoUrl)} />}
    </span>
  );
}
