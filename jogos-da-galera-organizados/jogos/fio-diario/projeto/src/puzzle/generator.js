import { mulberry32 } from './rng.js';
import { neighbors } from './grid.js';
import { solve } from './solver.js';

export const MIN_PATH = 3;
export const DAY_MS = 86400000;
export const FREE_SEED = 1_000_000; // faixa de sementes do modo livre, longe das do dia

// Tamanho pelo dia da semana da data do puzzle: dom 9, seg 5, ter 6, qua 6, qui 7, sex 7, sáb 8.
export function dailySize(number, launchDate) {
  return [9, 5, 6, 6, 7, 7, 8][new Date(Date.parse(launchDate) + (number - 1) * DAY_MS).getUTCDay()];
}

// Modo livre: 3 puzzles de cada tamanho de 5 a 9, depois varia entre 7 e 9.
export function freeSize(i) {
  return i < 15 ? 5 + Math.floor(i / 3) : 7 + Math.floor(mulberry32(2 * FREE_SEED + i)() * 3);
}
export const MAX_ATTEMPTS = 500; // por valor de K; cada tentativa custa menos de 1 ms
// ~0,1 s no desktop (~500 mil nós/s); o solver também roda no celular para a dica, e lá é umas 4x mais lento.
export const MAX_NODES = 50_000;

// Começa com uma célula por caminho e funde caminhos vizinhos pelas pontas, sempre o menor primeiro,
// proibindo que um caminho encoste em si mesmo (isso quase sempre abriria uma segunda solução).
// Retorna null quando trava antes de chegar a k caminhos ou sobra caminho curto demais.
export function generate(n, k, rng) {
  const nb = neighbors(n), owner = Int16Array.from({ length: n * n }, (_, i) => i);
  const paths = new Map(Array.from({ length: n * n }, (_, i) => [i, [i]]));
  const touches = (A, B, x, y) => {
    const inB = new Set(B);
    for (const u of A) for (const v of nb[u]) if (inB.has(v) && !(u === x && v === y)) return true;
    return false;
  };
  while (paths.size > k) {
    const byLength = [...paths.values()].sort((a, b) => a.length - b.length || rng() - 0.5);
    let merged = false;
    for (const A of byLength) {
      const options = [];
      for (const x of new Set([A[0], A[A.length - 1]])) {
        for (const y of nb[x]) {
          const B = paths.get(owner[y]);
          if (B === A || (y !== B[0] && y !== B[B.length - 1])) continue;
          if (!touches(A, B, x, y)) options.push([x, y, B]);
        }
      }
      if (!options.length) continue;
      const [x, y, B] = options[Math.floor(rng() * options.length)];
      const joined = (x === A[A.length - 1] ? A : [...A].reverse()).concat(y === B[0] ? B : [...B].reverse());
      const id = owner[A[0]];
      paths.delete(owner[B[0]]);
      paths.set(id, joined);
      for (const c of joined) owner[c] = id;
      merged = true;
      break;
    }
    if (!merged) return null;
  }
  const list = [...paths.values()];
  if (list.some((p) => p.length < MIN_PATH)) return null;
  return { n, paths: list, pairs: list.map((p) => [p[0], p[p.length - 1]]) };
}

// Puzzle aceito só com solução única. K preferido n-1 (mínimo 4); se não fechar, n, n+1 e n+2.
// Uma única sequência aleatória por semente, consumida pelas tentativas. Derivar a semente da tentativa
// (semente * 31 + tentativa) fazia o dia d na tentativa 32 repetir o dia d+1 na tentativa 1.
export function makePuzzle(seed, n) {
  const rng = mulberry32(seed);
  let attempt = 0;
  for (const k of [n - 1, n, n + 1, n + 2].map((v) => Math.max(4, v))) {
    for (let t = 0; t < MAX_ATTEMPTS; t++) {
      attempt++;
      const g = generate(n, k, rng);
      if (!g) continue;
      const s = solve(n, g.pairs, 2, MAX_NODES);
      if (s.unique) return { ...g, nodes: s.nodes, attempt };
    }
  }
  throw new Error(`nenhum puzzle com solução única para semente ${seed}, tamanho ${n}`);
}
