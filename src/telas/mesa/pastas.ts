import { lugarDaLista, mudarDeEspaco, mudarJeito } from '../../dados/listas';
import { mudancaDeAcesso } from '../../dominio/permissao';
import type { Espaco, Lista } from '../../dominio/tipos';
import { lugarEntre } from '../../dominio/ver';
import { nomeDe } from '../pessoas/Papeis';
import type { Mesa } from './contexto';

const nomes = (n: string[]) => new Intl.ListFormat('pt-BR').format(n);

/** Põe a lista encostada em outra: antes ou depois. Se a outra mora em outra pasta, muda de pasta também. */
export function pousarLista(movida: Lista, vizinha: Lista, lado: 'antes' | 'depois', listas: Lista[], pastas: Espaco[], mesa: Pick<Mesa, 'atual' | 'avisar'>): void {
  if (movida.id === vizinha.id) return;
  const resto = listas.filter((l) => l.id !== movida.id && l.espacoId === vizinha.espacoId);
  const n = resto.findIndex((l) => l.id === vizinha.id) + (lado === 'depois' ? 1 : 0);
  const [antes, depois] = [resto[n - 1], resto[n]];
  const pasta = pastas.find((p) => p.id === vizinha.espacoId);
  mudarJeito(movida, { lugar: lugarEntre(antes && lugarDaLista(antes), depois && lugarDaLista(depois)) });
  if (pasta) passarParaPasta(movida, pasta, pastas, mesa);
}

/** Passa a lista para outra pasta e diz quem ganha e quem perde o acesso, com volta. */
export function passarParaPasta(lista: Lista, para: Espaco, pastas: Espaco[], { atual, avisar }: Pick<Mesa, 'atual' | 'avisar'>): void {
  const de = pastas.find((p) => p.id === lista.espacoId);
  if (para.id === lista.espacoId) return;
  const { ganham, perdem } = mudancaDeAcesso(lista, de?.papeis ?? lista.papeisEspaco, para.papeis, atual.membros.values());
  mudarDeEspaco(lista, para);
  const quem = [
    ...(ganham.length > 0 ? [`${ganham.length > 1 ? 'Passam' : 'Passa'} a ver: ${nomes(ganham.map((g) => nomeDe(g.membro)))}`] : []),
    ...(perdem.length > 0 ? [`${perdem.length > 1 ? 'Deixam' : 'Deixa'} de ver: ${nomes(perdem.map(nomeDe))}`] : []),
  ].join('. ');
  avisar(`${lista.nome} foi para ${para.nome}${quem && `. ${quem}`}`, de && { rotulo: 'Desfazer', fazer: () => { mudarDeEspaco({ ...lista, espacoId: para.id }, de); mudarJeito(lista, { lugar: lista.jeito?.lugar ?? null }); } });
}
