import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { mulberry32 } from '../src/puzzle/rng.js';
import { generate, makePuzzle, dailySize, freeSize, MAX_NODES } from '../src/puzzle/generator.js';
import { solve } from '../src/puzzle/solver.js';
import { encode, decode } from '../src/puzzle/codec.js';
import { DAILY, FREE } from '../src/puzzle/data.js';
import { puzzleNumber, dailyPuzzle } from '../src/puzzle/puzzles.js';
import { LAUNCH_DATE } from '../src/config.js';

const toGrid = (n, paths) => {
  const g = new Int8Array(n * n).fill(-1);
  paths.forEach((p, c) => p.forEach((cell) => { g[cell] = c; }));
  return g;
};

test('rng é determinístico e fica em [0, 1)', () => {
  const a = mulberry32(42), b = mulberry32(42);
  for (let i = 0; i < 1000; i++) {
    const x = a();
    assert.equal(x, b());
    assert.ok(x >= 0 && x < 1);
  }
  assert.notEqual(mulberry32(1)(), mulberry32(2)());
});

test('gerador cobre todas as células com caminhos contínuos de 3 ou mais', () => {
  let built = 0;
  for (const n of [5, 7, 9]) {
    for (let s = 1, here = 0; here < 10 && s < 5000; s++) {
      const g = generate(n, n + 1, mulberry32(s));
      if (!g) continue;
      built++; here++;
      const seen = new Set(g.paths.flat());
      assert.equal(seen.size, n * n);
      assert.equal(g.paths.flat().length, n * n);
      for (const p of g.paths) {
        assert.ok(p.length >= 3);
        for (let i = 1; i < p.length; i++) {
          const a = p[i - 1], b = p[i];
          assert.equal(Math.abs(a % n - b % n) + Math.abs(Math.floor(a / n) - Math.floor(b / n)), 1);
        }
      }
    }
  }
  assert.equal(built, 30);
});

test('solver encontra a solução conhecida de 5 tabuleiros', () => {
  for (const [seed, n] of [[11, 5], [12, 6], [13, 7], [14, 8], [15, 9]]) {
    const p = makePuzzle(seed, n);
    const r = solve(n, p.pairs);
    assert.ok(r.unique);
    assert.deepEqual(r.solution, toGrid(n, p.paths));
  }
});

test('solver detecta tabuleiro com duas soluções', () => {
  // 3x3, uma cor de um canto ao oposto: serpentina por linhas e por colunas.
  const r = solve(3, [[0, 8]]);
  assert.equal(r.count, 2);
  assert.equal(r.unique, false);
});

test('solver desiste acima do limite de nós sem declarar unicidade', () => {
  const r = solve(3, [[0, 8]], 2, 1);
  assert.equal(r.aborted, true);
  assert.equal(r.unique, false);
});

test('codec ida e volta', () => {
  const p = { n: 9, pairs: [[0, 80], [35, 36], [1, 9]] };
  assert.deepEqual(decode(encode(p)), p);
});

test('todos os puzzles gravados têm solução única dentro do limite de nós', () => {
  for (const s of [...DAILY, ...FREE]) {
    const { n, pairs } = decode(s);
    assert.ok(solve(n, pairs, 2, MAX_NODES).unique, s);
  }
});

test('tamanhos seguem o dia da semana e a progressão do modo livre', () => {
  DAILY.forEach((s, i) => assert.equal(decode(s).n, dailySize(i + 1, LAUNCH_DATE)));
  FREE.forEach((s, i) => assert.equal(decode(s).n, freeSize(i)));
  assert.equal(dailySize(1, '2027-01-04'), 5); // 04/01/2027 é segunda-feira
  assert.equal(dailySize(7, '2027-01-04'), 9); // domingo
});

test('9x9 exige em média mais busca que 5x5', () => {
  const avg = (n) => {
    const nodes = DAILY.map(decode).filter((p) => p.n === n).map((p) => solve(n, p.pairs).nodes);
    return nodes.reduce((a, b) => a + b, 0) / nodes.length;
  };
  assert.ok(avg(9) > avg(5));
});

test('nenhum puzzle se repete, nem entre o dia e o modo livre', () => {
  assert.equal(new Set([...DAILY, ...FREE]).size, DAILY.length + FREE.length);
});

test('dados cobrem pelo menos 365 dias a partir de hoje (falha quando for hora de gerar mais)', () => {
  assert.ok(DAILY.length - Math.max(0, puzzleNumber()) >= 365);
});

test('dados cabem no orçamento de 80 KB', () => {
  assert.ok(statSync(new URL('../src/puzzle/data.js', import.meta.url)).size < 80 * 1024);
});

test('número do puzzle usa a data local e vira à meia-noite local', () => {
  const [y, m, d] = LAUNCH_DATE.split('-').map(Number);
  assert.equal(puzzleNumber(new Date(y, m - 1, d, 0, 0)), 1);
  assert.equal(puzzleNumber(new Date(y, m - 1, d, 23, 59)), 1);
  assert.equal(puzzleNumber(new Date(y, m - 1, d + 1, 0, 0)), 2);
  assert.equal(puzzleNumber(new Date(y, m - 1, d - 1, 12, 0)), 0);
  assert.equal(dailyPuzzle(0), null);
  assert.deepEqual(dailyPuzzle(1), decode(DAILY[0]));
});
