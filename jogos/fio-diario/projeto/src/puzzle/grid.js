const cache = new Map();

// Vizinhos ortogonais de cada célula de uma grade n x n (índice = linha * n + coluna).
export function neighbors(n) {
  if (!cache.has(n)) {
    const nb = [];
    for (let i = 0; i < n * n; i++) {
      const r = Math.floor(i / n), c = i % n, list = [];
      if (r > 0) list.push(i - n);
      if (r < n - 1) list.push(i + n);
      if (c > 0) list.push(i - 1);
      if (c < n - 1) list.push(i + 1);
      nb.push(list);
    }
    cache.set(n, nb);
  }
  return cache.get(n);
}
