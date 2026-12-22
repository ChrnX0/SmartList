// Soma o JavaScript publicado, já comprimido, e falha se passar do limite.
import { globSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const LIMITE_KB = 350;
const arquivos = globSync('dist/**/*.js');

if (arquivos.length === 0) {
  console.error('Nenhum JavaScript em dist/. Rode "npm run build" antes.');
  process.exit(1);
}

const total = arquivos.reduce((soma, arquivo) => soma + gzipSync(readFileSync(arquivo)).length, 0) / 1024;
console.log(`JavaScript: ${total.toFixed(1)} KB gzip (limite ${LIMITE_KB} KB)`);

if (total > LIMITE_KB) {
  console.error('Passou do limite de peso.');
  process.exit(1);
}
