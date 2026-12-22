import { describe, expect, it } from 'vitest';
import { lista, membro } from './exemplos';
import { papelNaLista } from './permissao';

describe('papelNaLista', () => {
  it('organizador vence', () => {
    expect(papelNaLista(lista({ papeis: { ana: 'leitor' } }), membro({ organizador: true }))).toBe('organizador');
  });

  it('usa o maior entre o acesso direto e o do espaço', () => {
    expect(papelNaLista(lista({ papeis: { ana: 'leitor' }, papeisEspaco: { ana: 'baixa' } }), membro())).toBe('baixa');
    expect(papelNaLista(lista({ papeis: { ana: 'editor' }, papeisEspaco: { ana: 'baixa' } }), membro())).toBe('editor');
    expect(papelNaLista(lista({ papeis: { ana: 'baixa' } }), membro())).toBe('baixa');
    expect(papelNaLista(lista({ papeisEspaco: { ana: 'leitor' } }), membro())).toBe('leitor');
  });

  it('sem acesso é nulo', () => {
    expect(papelNaLista(lista({ papeis: { bia: 'editor' } }), membro())).toBeNull();
  });
});
