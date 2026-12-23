// Convites recebidos que a pessoa escondeu. Ficam só neste aparelho: nada disto vai para o banco.
// Cada um é guardado com o instante em que o convite foi criado no servidor. É o que separa "o convite que escondi" de
// outro, apagado e refeito igualzinho: o conteúdo pode ser o mesmo, esse instante nunca é.
import type { User } from 'firebase/auth';
import { app, enderecoFirestore } from './firebase';

/** Por empresa, o instante de criação do convite escondido. */
export type Escondidos = Record<string, string>;

export const chaveEscondidos = (uid: string) => `smartlist:escondidos:${uid}`;

/** Null se não há nada guardado ou se não deu para ler. */
export function lerEscondidos(uid: string): Escondidos | null {
  try { return JSON.parse(localStorage.getItem(chaveEscondidos(uid)) ?? 'null') as Escondidos | null; } catch { return null; }
}

export function gravarEscondidos(uid: string, escondidos: Escondidos): void {
  try {
    if (Object.keys(escondidos).length > 0) localStorage.setItem(chaveEscondidos(uid), JSON.stringify(escondidos));
    else localStorage.removeItem(chaveEscondidos(uid));
  } catch { /* vale só nesta aba, até fechar */ }
}

/**
 * Os convites da pessoa que existem agora no servidor, cada um com o instante de criação.
 * No navegador o SDK não entrega esse instante (o `toJSON()` do documento só traz "NOT SUPPORTED"), então a pergunta vai
 * pelo outro caminho oficial do Firestore, a API REST. É a mesma busca da escuta, e as mesmas regras valem.
 */
export async function criacaoDosConvites(usuario: User): Promise<Escondidos> {
  const resposta = await fetch(`${enderecoFirestore}/v1/projects/${app.options.projectId}/databases/(default)/documents:runQuery`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await usuario.getIdToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ structuredQuery: {
      from: [{ collectionId: 'convites', allDescendants: true }],
      where: { fieldFilter: { field: { fieldPath: 'email' }, op: 'EQUAL', value: { stringValue: usuario.email?.toLowerCase() ?? '' } } },
    } }),
    signal: AbortSignal.timeout(10_000), // sinal fraco não pode deixar o botão preso
  });
  if (!resposta.ok) throw new Error(`Busca de convites recusada: ${resposta.status}`);
  const linhas = await resposta.json() as { document?: { name: string; createTime: string } }[];
  // Sem nenhum convite, vem uma linha sem documento. O nome termina em "empresas/{empresa}/convites/{e-mail}".
  return Object.fromEntries(linhas.flatMap(({ document: d }) => (d ? [[d.name.split('/').at(-3)!, d.createTime]] : [])));
}
