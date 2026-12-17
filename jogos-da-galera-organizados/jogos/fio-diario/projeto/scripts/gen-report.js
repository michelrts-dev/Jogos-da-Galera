// Relatório dos próximos 60 puzzles do dia. Uso: npm run report
import { LAUNCH_DATE } from '../src/config.js';
import { puzzleNumber, dailyPuzzle } from '../src/puzzle/puzzles.js';
import { solve } from '../src/puzzle/solver.js';
import { DAY_MS } from '../src/puzzle/generator.js';

const first = Math.max(1, puzzleNumber());
console.log('#     data        tamanho  K   nós    solver (ms)');
for (let num = first; num < first + 60; num++) {
  const p = dailyPuzzle(num);
  if (!p) { console.log(`#${num}: sem dados, rode npm run build:puzzles`); process.exit(1); }
  const t0 = performance.now();
  const r = solve(p.n, p.pairs);
  const ms = performance.now() - t0;
  const date = new Date(Date.parse(LAUNCH_DATE) + (num - 1) * DAY_MS).toISOString().slice(0, 10);
  console.log(`#${num}`.padEnd(6) + date.padEnd(12) + `${p.n}x${p.n}`.padEnd(9) + String(p.pairs.length).padEnd(4) + String(r.nodes).padEnd(7) + ms.toFixed(1) + (r.unique ? '' : '  NÃO É ÚNICO'));
}
