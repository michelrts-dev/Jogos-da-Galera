// Gera e valida todos os puzzles e grava src/puzzle/data.js. Uso: npm run build:puzzles
import { writeFileSync } from 'node:fs';
import { LAUNCH_DATE } from '../src/config.js';
import { makePuzzle, dailySize, freeSize, FREE_SEED } from '../src/puzzle/generator.js';
import { solve } from '../src/puzzle/solver.js';
import { encode } from '../src/puzzle/codec.js';

const DAYS = 3 * 365 + 1, FREE_COUNT = 600, MAX_SOLVE_MS = 500, MAX_BYTES = 80 * 1024;
const OUT = new URL('../src/puzzle/data.js', import.meta.url);
const stats = {};

function build(seed, n) {
  const p = makePuzzle(seed, n);
  const t0 = performance.now();
  solve(n, p.pairs);
  const ms = performance.now() - t0;
  if (ms > MAX_SOLVE_MS) throw new Error(`semente ${seed}: solver levou ${ms.toFixed(0)} ms`);
  const s = (stats[n] ??= { count: 0, k: 0, nodes: 0, maxMs: 0 });
  s.count++; s.k += p.pairs.length; s.nodes += p.nodes; s.maxMs = Math.max(s.maxMs, ms);
  return encode(p);
}

const t0 = Date.now();
const daily = [];
for (let d = 1; d <= DAYS; d++) {
  daily.push(build(d, dailySize(d, LAUNCH_DATE)));
  if (d % 100 === 0) console.log(`dia ${d}/${DAYS}`);
}
const free = [];
for (let i = 0; i < FREE_COUNT; i++) free.push(build(FREE_SEED + i, freeSize(i)));

const text = `// Gerado por scripts/build-puzzles.js a partir de LAUNCH_DATE = ${LAUNCH_DATE}. Não edite à mão.
export const DAILY = ${JSON.stringify(daily)};
export const FREE = ${JSON.stringify(free)};
`;
const bytes = Buffer.byteLength(text);
if (bytes > MAX_BYTES) throw new Error(`data.js com ${bytes} bytes, acima de ${MAX_BYTES}`);
writeFileSync(OUT, text);

console.log(`\n${DAYS} puzzles do dia + ${FREE_COUNT} do modo livre, ${(bytes / 1024).toFixed(1)} KB, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
console.log('tamanho  qtd  K médio  nós médios  solver máx (ms)');
for (const [n, s] of Object.entries(stats)) {
  console.log(`${n}x${n}`.padEnd(9) + String(s.count).padEnd(5) + (s.k / s.count).toFixed(1).padEnd(9) + (s.nodes / s.count).toFixed(0).padEnd(12) + s.maxMs.toFixed(1));
}
