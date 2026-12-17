// Catálogo de pegadinhas, dirigido pelos dados das fases. Cada uma recebe a idade em quadros desde que disparou.
// As 10 do brief. `update` roda todo quadro depois do gatilho; `touch` (sem gatilho) reage ao contato.
// sim.js importa este arquivo e este importa as constantes de lá: seguro, porque elas só são lidas dentro das funções.
import { U, COLS, ROWS, SIZE, EMPTY, SOLID, SPIKE } from './sim.js';

const inGrid = ([c, r]) => Number.isInteger(c) && Number.isInteger(r) && c >= 0 && c < COLS && r >= 0 && r < ROWS;
const cellsError = (t, want, tiles) => {
  if (!Array.isArray(t.cells) || !t.cells.length) return 'precisa de "cells"';
  const bad = t.cells.find((cell) => !inGrid(cell) || tiles[cell[1] * COLS + cell[0]] !== want);
  return bad ? `célula ${JSON.stringify(bad)} fora da grade ou de tipo errado` : null;
};

export const TRAPS = {
  // 1. Blocos do chão que caem: somem `delay` quadros depois de disparar.
  fallingFloor: {
    validate: (t, lvl) => cellsError(t, SOLID, lvl.tiles),
    update(s, t, age) {
      if (age === (t.delay ?? 12)) for (const [c, r] of t.cells) s.tiles[r * COLS + c] = EMPTY;
    },
  },
  // 2. Porta que foge: anda dx, dy blocos em `frames` quadros.
  doorFlee: {
    validate(t, lvl) {
      if (!Number.isInteger(t.dx) || !Number.isInteger(t.dy ?? 0)) return 'precisa de "dx" (e "dy") inteiros';
      const c = lvl.door.c + t.dx, r = lvl.door.r + (t.dy ?? 0);
      if (!inGrid([c, r]) || !inGrid([c, r - 1])) return 'a porta sairia da tela';
      if (lvl.tiles[r * COLS + c] !== EMPTY || lvl.tiles[(r - 1) * COLS + c] !== EMPTY) return 'a porta terminaria dentro de um bloco';
      return null;
    },
    update(s, t, age) {
      const k = Math.min(age, t.frames ?? 20), n = t.frames ?? 20;
      s.door.x = s.level.door.c * U + Math.trunc((t.dx * U * k) / n);
      s.door.y = (s.level.door.r - 1) * U + Math.trunc(((t.dy ?? 0) * U * k) / n);
    },
  },
  // 5. Esquerda e direita trocadas a partir do ponto do gatilho.
  invertControls: {
    validate: () => null,
    update(s) { s.inverted = true; },
  },
  // 7. Plataforma que some meio segundo depois que o jogador pisa (gatilho em cima dela).
  vanishPlatform: {
    validate: (t, lvl) => cellsError(t, SOLID, lvl.tiles),
    update(s, t, age) {
      if (age === (t.delay ?? 30)) for (const [c, r] of t.cells) s.tiles[r * COLS + c] = EMPTY;
    },
  },
  // 4. Teto que desce `rows` blocos, um a cada `every` quadros. Quem estiver embaixo é esmagado.
  ceilingDrop: {
    validate(t, lvl) {
      const e = cellsError(t, SOLID, lvl.tiles);
      if (e) return e;
      if (!Number.isInteger(t.rows) || t.rows < 1) return 'precisa de "rows" >= 1';
      const moving = new Set(t.cells.map(([c, r]) => r * COLS + c));
      for (const [c, r] of t.cells) for (let k = 1; k <= t.rows; k++) {
        const i = (r + k) * COLS + c;
        if (r + k >= ROWS || (lvl.tiles[i] !== EMPTY && !moving.has(i))) return `o teto bateria em algo em ${c},${r + k}`;
      }
      return null;
    },
    update(s, t, age) {
      const k = Math.min(t.rows, Math.floor(age / (t.every ?? 4))), was = t.k ?? 0;
      if (k === was) return;
      for (const [c, r] of t.cells) s.tiles[(r + was) * COLS + c] = EMPTY;
      for (const [c, r] of t.cells) s.tiles[(r + k) * COLS + c] = SOLID;
      t.k = k;
    },
  },
  // 6. A porta do mapa ("D") é falsa e mata; a verdadeira fica quase invisível em `real` [coluna, linha da base].
  fakeDoor: {
    validate(t, lvl) {
      const [c, r] = t.real ?? [];
      if (!inGrid([c, r]) || !inGrid([c, r - 1])) return 'precisa de "real" [coluna, linha] dentro da grade';
      if (lvl.tiles[r * COLS + c] !== EMPTY || lvl.tiles[(r - 1) * COLS + c] !== EMPTY) return 'a porta verdadeira cairia dentro de um bloco';
      if (c === lvl.door.c && r === lvl.door.r) return 'a porta verdadeira não pode ser a falsa';
      if (t.trigger?.frame !== 1) return 'use "trigger": {"frame": 1} (vale desde o começo)';
      return null;
    },
    update(s, t, age) {
      if (age !== 0) return;
      s.fakeDoor = { ...s.door };
      s.door = { x: t.real[0] * U, y: (t.real[1] - 1) * U };
    },
  },
  // 8. Gravidade invertida por `frames` quadros.
  gravityFlip: {
    validate: (t) => (Number.isInteger(t.frames) && t.frames > 0 ? null : 'precisa de "frames" > 0'),
    update(s, t, age) { s.flipped = age < t.frames; },
  },
  // 9. Blocos invisíveis que aparecem quando o jogador bate neles (sem gatilho: é o próprio contato).
  invisibleBlock: {
    contact: true,
    validate: (t, lvl) => cellsError(t, EMPTY, lvl.tiles),
    touch(s, t) {
      for (const [c, r] of t.cells) {
        const i = r * COLS + c;
        if (s.tiles[i] === SOLID || !(s.x < (c + 1) * U && c * U < s.x + SIZE && s.y < (r + 1) * U && r * U < s.y + SIZE)) continue;
        s.tiles[i] = SOLID;
        t.revealed = `${t.revealed ?? ''}${i},`;
        if (t.firedAt < 0) t.firedAt = s.frame;
        s.lastTrap = t.type;
        // Bateu subindo: fica embaixo do bloco. Caiu nele: fica em cima.
        if (s.vy < 0) s.y = (r + 1) * U;
        else { s.y = r * U - SIZE; s.onGround = !s.flipped; }
        s.vy = 0;
      }
    },
  },
  // 10. A legenda escrita na fase vira plataforma quando o jogador chega perto.
  captionBlock: {
    validate(t, lvl) {
      const e = cellsError(t, EMPTY, lvl.tiles);
      if (e) return e;
      return typeof t.text?.en === 'string' && typeof t.text?.['pt-BR'] === 'string' ? null : 'precisa de "text" com "en" e "pt-BR"';
    },
    update(s, t, age) {
      if (age === 0) for (const [c, r] of t.cells) s.tiles[r * COLS + c] = SOLID;
    },
  },
  // 3. Espinhos que brotam do chão `delay` quadros depois de disparar.
  spikesUp: {
    validate: (t, lvl) => cellsError(t, EMPTY, lvl.tiles),
    update(s, t, age) {
      if (age === (t.delay ?? 6)) for (const [c, r] of t.cells) s.tiles[r * COLS + c] = SPIKE;
    },
  },
};

// Idade a partir da qual a pegadinha não muda mais nada (o robô usa isso para juntar estados iguais).
export const settledAge = (t) => ({
  fallingFloor: t.delay ?? 12, doorFlee: t.frames ?? 20, spikesUp: t.delay ?? 6, vanishPlatform: t.delay ?? 30,
  ceilingDrop: (t.rows ?? 0) * (t.every ?? 4), gravityFlip: t.frames ?? 0,
})[t.type] ?? 0;
