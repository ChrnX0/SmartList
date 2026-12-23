// As telas só falam com o banco por src/dados: assim dá para ver o app com dados inventados, trocando só essa pasta.
import { expect, test } from 'vitest';

const arquivos = import.meta.glob(['/src/telas/**/*.{ts,tsx}', '/src/ui/**/*.{ts,tsx}', '!/src/**/*.test.*'], { query: '?raw', import: 'default', eager: true });
/** Só o tipo não conta: some quando o app é montado. */
const importa = (codigo: string) => /^(?!import type\b)(?:import|export)\b[^;]*?['"](?:firebase\b|@firebase\/|(?:\.\.?\/)+dados\/firebase['"])|import\(\s*['"](?:@?firebase)/m.test(codigo);

test('nenhuma tela nem peça importa o firebase', () => {
  expect(Object.keys(arquivos).length).toBeGreaterThan(10);
  expect(Object.entries(arquivos).filter(([, codigo]) => importa(codigo as string)).map(([nome]) => nome)).toEqual([]);
});

test('a conferência acha o que deve achar', () => {
  expect(importa("import { doc } from 'firebase/firestore';")).toBe(true);
  expect(importa("import {\n  doc,\n} from 'firebase/firestore';")).toBe(true);
  expect(importa("import { db } from '../../dados/firebase';")).toBe(true);
  expect(importa("import type { User } from 'firebase/auth';")).toBe(false);
  expect(importa("import { enviar } from '../../dados/pendentes';")).toBe(false);
});
