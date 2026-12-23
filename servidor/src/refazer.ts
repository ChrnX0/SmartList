// A rotina da madrugada: passa por tudo e conserta o acesso que ficou errado porque um aviso do banco se perdeu.
// Isso acontece quando a função falha por mais de 24 horas, ou quando a pausa de gasto a desliga.
//
// Não há conta nova aqui: são as mesmas funções dos avisos, que releem o banco numa transação e gravam só o que difere.
// Por isso rodar com tudo certo não grava nada, e uma mudança feita na mesma hora não é desfeita.
import { limparMembro, recalcularEspaco, recalcularLista, somarConvite } from './acessos.js';
import { Timestamp, type Firestore } from './banco.js';
import { idValido, papeisDe, textos } from './conferir.js';
import { codigoDe } from './registro.js';

/** O Google repete um aviso por 24 horas. Depois disso ele não chega mais; a hora extra é para o que ainda estiver rodando. */
const AVISO_PERDIDO_MS = 25 * 60 * 60 * 1000;

/** Só números e códigos: isto vai para o registro. `falhas`: quantas, por código. */
export interface Refeito { empresas: number; espacos: number; listas: number; convites: number; sairam: number; falhas: Record<string, number> }

export async function refazerTudo(db: Firestore, agora: Date): Promise<Refeito> {
  const feito: Refeito = { empresas: 0, espacos: 0, listas: 0, convites: 0, sairam: 0, falhas: {} };
  /** Uma falha é contada e não segura as outras. */
  const tentar = async (tarefa: () => Promise<unknown>) => {
    try {
      await tarefa();
      return true;
    } catch (erro) {
      const codigo = codigoDe(erro);
      feito.falhas[codigo] = (feito.falhas[codigo] ?? 0) + 1;
      return false;
    }
  };
  // Uma por vez, de propósito: muitas listas puxam da mesma lista de produtos, e contas simultâneas brigariam por ela até desistir.
  const cada = async (oque: 'espacos' | 'listas' | 'convites' | 'sairam', ids: string[], fazer: (id: string) => Promise<unknown>) => {
    for (const id of ids) if (await tentar(() => fazer(id))) feito[oque]++;
  };

  const perdidoAte = Timestamp.fromMillis(agora.getTime() - AVISO_PERDIDO_MS);
  await tentar(async () => {
    const empresas = await db.collection('empresas').select().get();
    for (const { id: empresaId, ref } of empresas.docs) {
      const deu = await tentar(async () => {
        const [membros, cadastros, espacos, listas, convites] = await Promise.all([
          ref.collection('membros').select('email').get(),
          // Traz também o endereço de quem saiu e deixou aparelhos: o cadastro some, o que está abaixo dele não.
          ref.collection('membros').listDocuments(),
          ref.collection('espacos').select('papeis', 'criadores').get(),
          ref.collection('listas').select('papeis', 'papeisEspaco', 'leitores').get(),
          ref.collection('convites').select().get(),
        ]);
        const dentro = new Set(membros.docs.map((m) => m.id));
        const citados = [
          ...cadastros.map((m) => m.id),
          ...espacos.docs.flatMap((e) => [...papeisDe(e.get('papeis')).keys(), ...textos(e.get('criadores'))]),
          ...listas.docs.flatMap((l) => [...papeisDe(l.get('papeis')).keys(), ...papeisDe(l.get('papeisEspaco')).keys(), ...textos(l.get('leitores'))]),
        ];
        await cada('sairam', [...new Set(citados)].filter((uid) => idValido(uid) && !dentro.has(uid)), (uid) => limparMembro(db, empresaId, uid));

        // Convite de quem ainda não entrou espera; os outros são somados, nunca aplicados do zero.
        const emails = new Set(membros.docs.map((m) => String(m.get('email')).toLowerCase()));
        await cada('convites', convites.docs.map((c) => c.id).filter((id) => emails.has(id)), (id) => somarConvite(db, empresaId, id, perdidoAte));

        await cada('espacos', espacos.docs.map((e) => e.id), (id) => recalcularEspaco(db, empresaId, id));
        await cada('listas', listas.docs.map((l) => l.id), (id) => recalcularLista(db, empresaId, id));
      });
      if (deu) feito.empresas++;
    }
  });
  return feito;
}
