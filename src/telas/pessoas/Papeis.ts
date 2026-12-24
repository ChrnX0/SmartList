import { nomeOuEmail } from '../../dominio/convite';
import type { Membro } from '../../dominio/tipos';

export const nomeDe = (m: Membro) => nomeOuEmail(m.nome, m.email);
export const porNome = (a: Membro, b: Membro) => nomeDe(a).localeCompare(nomeDe(b), 'pt-BR') || a.uid.localeCompare(b.uid);
