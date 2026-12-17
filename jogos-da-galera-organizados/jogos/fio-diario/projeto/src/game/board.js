// Regras do tabuleiro, sem tela: dá para testar no Node.
// Um caminho sempre começa num ponto; desenhar sobre outro caminho corta esse caminho ali.
export function createBoard({ n, pairs }) {
  const dotColor = new Map();
  pairs.forEach(([a, b], c) => { dotColor.set(a, c); dotColor.set(b, c); });
  let paths = pairs.map(() => []);
  let active = -1;
  let cuts = 0; // vezes que o jogador cortou ou refez um caminho (✂️ no texto compartilhado)
  let order = []; // cores na ordem em que foram ligadas (a última ligação vale)

  const adjacent = (a, b) => Math.abs((a % n) - (b % n)) + Math.abs(Math.floor(a / n) - Math.floor(b / n)) === 1;
  const ownerOf = (cell) => paths.findIndex((p) => p.includes(cell));
  const isComplete = (c) => paths[c].length > 1 && dotColor.get(paths[c].at(-1)) === c;
  const noteComplete = (c) => { if (isComplete(c)) order = [...order.filter((x) => x !== c), c]; };
  const shorten = (c, length) => {
    if (length < paths[c].length && paths[c].length > 1) cuts++;
    paths[c].length = length;
  };

  // Pegar um ponto recomeça a cor; pegar o meio de um caminho continua dali.
  function begin(cell) {
    const c = dotColor.has(cell) ? dotColor.get(cell) : ownerOf(cell);
    if (c < 0) return false;
    if (dotColor.has(cell)) {
      shorten(c, 0);
      paths[c].push(cell);
    } else {
      shorten(c, paths[c].indexOf(cell) + 1);
    }
    active = c;
    return true;
  }

  // Estende o caminho ativo uma célula. Voltar por cima do próprio caminho durante o arrasto desfaz sem contar corte.
  function move(cell) {
    if (active < 0) return false;
    const p = paths[active], back = p.indexOf(cell);
    if (back >= 0) { p.length = back + 1; return true; }
    if (isComplete(active) || !adjacent(p.at(-1), cell)) return false;
    const dot = dotColor.get(cell);
    if (dot !== undefined && dot !== active) return false;
    const other = ownerOf(cell);
    if (other >= 0) shorten(other, paths[other].indexOf(cell));
    p.push(cell);
    noteComplete(active);
    return true;
  }

  // Dica: coloca o caminho certo de uma cor, cortando o que estiver no caminho (não conta como corte do jogador).
  function reveal(c, path) {
    active = -1;
    for (const cell of path) {
      const other = ownerOf(cell);
      if (other >= 0 && other !== c) paths[other].length = paths[other].indexOf(cell);
    }
    paths[c] = [...path];
    noteComplete(c);
  }

  const snapshot = () => ({ paths: paths.map((p) => [...p]), cuts, order: [...order] });

  // Volta um estado salvo. O localStorage pode ter lixo: qualquer coisa fora das regras é ignorada.
  function restore(saved) {
    const p = saved?.paths;
    if (!Array.isArray(p) || p.length !== pairs.length) return false;
    const used = new Set();
    for (let c = 0; c < p.length; c++) {
      if (!Array.isArray(p[c])) return false;
      for (let i = 0; i < p[c].length; i++) {
        const cell = p[c][i];
        if (!Number.isInteger(cell) || cell < 0 || cell >= n * n || used.has(cell)) return false;
        if (i === 0 ? dotColor.get(cell) !== c : !adjacent(p[c][i - 1], cell)) return false;
        if (i > 0 && dotColor.has(cell) && (dotColor.get(cell) !== c || i !== p[c].length - 1)) return false;
        used.add(cell);
      }
    }
    paths = p.map((x) => [...x]);
    cuts = Number.isInteger(saved.cuts) ? saved.cuts : 0;
    order = Array.isArray(saved.order) ? saved.order.filter((c) => Number.isInteger(c) && isComplete(c)) : [];
    paths.forEach((_, c) => { if (isComplete(c) && !order.includes(c)) order.push(c); });
    active = -1;
    return true;
  }

  const isSolved = () =>
    pairs.every((_, c) => isComplete(c)) && paths.reduce((sum, p) => sum + p.length, 0) === n * n;

  return {
    n, pairs, dotColor,
    get paths() { return paths; },
    get active() { return active; },
    get cuts() { return cuts; },
    get order() { return order; },
    begin, move, end: () => { active = -1; }, reveal, snapshot, restore, isComplete, isSolved,
  };
}
