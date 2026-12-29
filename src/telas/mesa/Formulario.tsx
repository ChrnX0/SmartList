// A lista como um formulário: só os campos, para o tablet do balcão ou para mandar o link a quem só inclui.
import { useRef, useState } from 'react';
import type { Lista } from '../../dominio/tipos';
import { compartilhar } from '../../ui/compartilhar';
import { irPara } from '../../ui/rota';
import { CtxUso } from './contexto';
import { NovoItem } from './Janelas';
import { Ic, Marca } from './pecas';
import { useUsoDaLista } from './useUso';

export function Formulario({ lista }: { lista: Lista }) {
  const raiz = useRef<HTMLElement>(null);
  const uso = useUsoDaLista(lista, raiz, false);
  const [recado, setRecado] = useState('');
  const link = `${window.location.origin}/lista/${lista.id}/formulario`;
  async function mandar() {
    const r = await compartilhar(`Preencha aqui para incluir em ${lista.nome}`, link);
    setRecado(r === 'copiado' ? 'Link copiado.' : r === 'falhou' ? `Copie o link: ${link}` : '');
  }
  return (
    <CtxUso.Provider value={uso}>
      <main ref={raiz} className="formulario">
        <div>
          <h1 id="titulo" tabIndex={-1}><Marca lista={lista} g={36} />{lista.nome}</h1>
          {uso.edita ? (
            <>
              <p className="ajuda">Cada envio vira um item da lista. Quem tem acesso à lista pode usar este endereço.</p>
              <div className="lado"><button type="button" className="b mini" onClick={() => void mandar()}><Ic n="copia" g={16} />Mandar o link</button><button type="button" className="b mini claro" onClick={() => irPara(`/lista/${lista.id}`)}>Ver a lista</button></div>
              <p role="status" className="ajuda">{recado}</p>
              <NovoItem comeca={{}} aoFechar={() => {}} pagina />
            </>
          ) : <p>Você pode ver esta lista, mas não incluir itens nela. Peça a quem organiza a empresa.</p>}
        </div>
      </main>
    </CtxUso.Provider>
  );
}
