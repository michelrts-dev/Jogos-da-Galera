import { neighbors } from './grid.js';

// Resolve a partir só das pontas. Para na `limit`-ésima solução (2 basta para saber se é única).
// A cada passo estende a cor com menos movimentos possíveis, o que torna os lances forçados gratuitos.
// Acima de maxNodes desiste e devolve aborted: true (unique fica false).
export function solve(n, pairs, limit = 2, maxNodes = Infinity) {
  const size = n * n, K = pairs.length, nb = neighbors(n);
  const grid = new Int8Array(size).fill(-1);
  const head = pairs.map((p) => p[0]), target = pairs.map((p) => p[1]);
  pairs.forEach(([a, b], c) => { grid[a] = c; grid[b] = c; });
  const done = new Uint8Array(K);
  const region = new Int16Array(size);
  const queue = new Int16Array(size);
  let nodes = 0, count = 0, solution = null, left = K;

  // Célula que ainda pode receber ou continuar um caminho.
  const open = (x) => {
    const c = grid[x];
    return c === -1 || (!done[c] && (x === head[c] || x === target[c]));
  };

  function feasible() {
    // Toda célula vazia precisa de 2 vizinhos utilizáveis (vai ser meio de um caminho).
    for (let x = 0; x < size; x++) {
      if (grid[x] !== -1) continue;
      let k = 0;
      for (const y of nb[x]) if (open(y) && ++k === 2) break;
      if (k < 2) return false;
    }
    // Regiões de células vazias.
    region.fill(-1);
    let regions = 0;
    for (let s = 0; s < size; s++) {
      if (grid[s] !== -1 || region[s] !== -1) continue;
      let qh = 0, qt = 0;
      queue[qt++] = s; region[s] = regions;
      while (qh < qt) {
        const x = queue[qh++];
        for (const y of nb[x]) if (grid[y] === -1 && region[y] === -1) { region[y] = regions; queue[qt++] = y; }
      }
      regions++;
    }
    const served = new Uint8Array(regions);
    for (let c = 0; c < K; c++) {
      if (done[c]) continue;
      const h = head[c], t = target[c];
      let ok = nb[h].includes(t);
      for (const a of nb[h]) {
        if (grid[a] !== -1) continue;
        for (const b of nb[t]) if (grid[b] === -1 && region[b] === region[a]) { ok = true; served[region[a]] = 1; }
      }
      if (!ok) return false;
    }
    for (let r = 0; r < regions; r++) if (!served[r]) return false;
    return true;
  }

  function dfs() {
    if (++nodes > maxNodes) return;
    if (left === 0) {
      if (grid.includes(-1)) return;
      if (++count === 1) solution = grid.slice();
      return;
    }
    let best = -1, bestMoves = null;
    for (let c = 0; c < K; c++) {
      if (done[c]) continue;
      const moves = nb[head[c]].filter((y) => y === target[c] || grid[y] === -1);
      if (moves.length === 0) return;
      if (!bestMoves || moves.length < bestMoves.length) { best = c; bestMoves = moves; }
      if (moves.length === 1) break;
    }
    const c = best, h = head[c];
    for (const y of bestMoves) {
      if (count >= limit || nodes > maxNodes) return;
      if (y === target[c]) {
        done[c] = 1; left--;
        if (feasible()) dfs();
        done[c] = 0; left++;
      } else {
        grid[y] = c; head[c] = y;
        if (feasible()) dfs();
        grid[y] = -1; head[c] = h;
      }
    }
  }

  if (feasible()) dfs();
  const aborted = nodes > maxNodes;
  return { count, unique: !aborted && count === 1, aborted, nodes, solution };
}

// Caminhos em ordem, de pairs[c][0] até pairs[c][1], a partir da grade de cores da solução.
// Funciona porque nos puzzles gerados nenhum caminho encosta em si mesmo.
export function pathsFrom(n, pairs, solution) {
  const nb = neighbors(n);
  return pairs.map(([a, b], c) => {
    const p = [a];
    while (p.at(-1) !== b) {
      const next = nb[p.at(-1)].find((y) => solution[y] === c && !p.includes(y));
      if (next === undefined) throw new Error(`caminho da cor ${c} não fecha`);
      p.push(next);
    }
    return p;
  });
}
