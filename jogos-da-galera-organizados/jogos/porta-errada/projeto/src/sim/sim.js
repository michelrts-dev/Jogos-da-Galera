// Simulação de uma fase, sem tela: dá para rodar no Node (testes, replays e o robô que acha soluções).
// Tudo em números inteiros: o mesmo comando dá exatamente o mesmo resultado em qualquer navegador.
import { TRAPS } from './traps.js';

export const U = 3840; // unidades por bloco (divisível pelas contas abaixo, sem sobra)
export const PX = U / 16; // unidades por pixel lógico (bloco de 16 px)
export const COLS = 32, ROWS = 18;
export const SIZE = 12 * PX; // jogador: quadrado de 12 px

// Constantes congeladas ao fim do M0: mudar qualquer uma invalida todos os replays de solução.
export const PHYS = Object.freeze({
  MAX_SPEED: U / 10, // 6 blocos/s a 60 quadros/s
  ACCEL: U / 60, // chega à velocidade máxima (e para) em 0,1 s
  GRAVITY: U / 60, // 60 blocos/s²
  JUMP_V: 1286, // pulo segurado sobe 3,2 blocos (3,198 com a integração por quadro)
  MAX_FALL: U / 2, // meio bloco por quadro: nunca atravessa um bloco
  COYOTE: 5, // 0,08 s para ainda pular depois de sair da beirada
  BUFFER: 6, // 0,1 s em que um pulo apertado antes de tocar o chão ainda vale
});

export const LEFT = 1, RIGHT = 2, JUMP = 4;
export const EMPTY = 0, SOLID = 1, SPIKE = 2;
export const CHAR = { '.': EMPTY, '#': SOLID, '^': SPIKE, S: EMPTY, D: EMPTY };

// Mapa em texto (uma letra por bloco) para dados. 'S' é onde o jogador nasce; 'D' é a base da porta (2 blocos de altura).
export function parseLevel(level) {
  const tiles = new Uint8Array(COLS * ROWS);
  let start = null, door = null;
  level.map.forEach((row, r) => [...row].forEach((ch, c) => {
    tiles[r * COLS + c] = CHAR[ch];
    if (ch === 'S') start = { c, r };
    if (ch === 'D') door = { c, r };
  }));
  return { ...level, tiles, start, door };
}

// `start` muda o ponto de nascimento (checkpoint comprado); as pegadinhas começam do zero do mesmo jeito.
export function createSim(parsed, start = parsed.start) {
  const { door } = parsed;
  return {
    level: parsed,
    frame: 0,
    x: start.c * U + (U - SIZE) / 2,
    y: (start.r + 1) * U - SIZE,
    vx: 0, vy: 0,
    onGround: true, coyote: PHYS.COYOTE, buffer: 0, jumping: false, prevJump: false, inverted: false, flipped: false,
    fakeDoor: null, lastTrap: null,
    tiles: parsed.tiles.slice(),
    door: { x: door.c * U, y: (door.r - 1) * U }, // retângulo de 1x2 blocos
    traps: parsed.traps.map((t) => ({ ...t, firedAt: -1 })),
    status: 'playing', cause: null, killedBy: null,
  };
}

export const clone = (s) => ({ ...s, tiles: s.tiles.slice(), door: { ...s.door }, fakeDoor: s.fakeDoor && { ...s.fakeDoor }, traps: s.traps.map((t) => ({ ...t })) });

const tileAt = (s, c, r) => (c < 0 || c >= COLS ? SOLID : r < 0 || r >= ROWS ? EMPTY : s.tiles[r * COLS + c]);
const overlaps = (ax, ay, aw, ah, bx, by, bw, bh) => ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah;

// Algum bloco do tipo `kind` encostando na caixa (x, y, w, h)?
function touches(s, x, y, w, h, kind) {
  for (let r = Math.floor(y / U); r <= Math.floor((y + h - 1) / U); r++) {
    for (let c = Math.floor(x / U); c <= Math.floor((x + w - 1) / U); c++) if (tileAt(s, c, r) === kind) return true;
  }
  return false;
}

function die(s, cause, killedBy = null) {
  s.status = 'dead';
  s.cause = cause;
  s.killedBy = killedBy;
  return s;
}

// Um quadro (1/60 s). `input` é uma combinação de LEFT, RIGHT e JUMP.
export function step(s, input) {
  if (s.status !== 'playing') return s;
  s.frame++;

  // Pegadinhas: disparam por posição ou por tempo e mudam o mapa ou a porta.
  for (const t of s.traps) {
    if (t.firedAt < 0 && t.trigger) {
      const z = t.trigger.zone;
      const hit = z ? overlaps(s.x, s.y, SIZE, SIZE, z[0] * U, z[1] * U, (z[2] - z[0] + 1) * U, (z[3] - z[1] + 1) * U) : s.frame >= t.trigger.frame;
      if (hit) { t.firedAt = s.frame; s.lastTrap = t.type; }
    }
    if (t.firedAt >= 0) TRAPS[t.type].update?.(s, t, s.frame - t.firedAt);
  }
  // Pegadinha que fecha o espaço onde o jogador está (teto descendo) esmaga.
  if (touches(s, s.x, s.y, SIZE, SIZE, SOLID)) return die(s, 'crushed', s.lastTrap);

  // Andar: acelera na direção apertada, desacelera sem nada apertado.
  const dir = ((input & RIGHT ? 1 : 0) - (input & LEFT ? 1 : 0)) * (s.inverted ? -1 : 1);
  const target = dir * PHYS.MAX_SPEED;
  s.vx = s.vx < target ? Math.min(s.vx + PHYS.ACCEL, target) : Math.max(s.vx - PHYS.ACCEL, target);

  // Pulo com tolerâncias: vale apertar um pouco antes de tocar o chão e um pouco depois de sair da beirada.
  // Com a gravidade invertida tudo vale espelhado: "chão" é o teto, pular é para baixo.
  const g = s.flipped ? -1 : 1;
  const jumpHeld = (input & JUMP) !== 0;
  if (jumpHeld && !s.prevJump) s.buffer = PHYS.BUFFER;
  s.prevJump = jumpHeld;
  if (s.buffer > 0 && s.coyote > 0) {
    s.vy = -g * PHYS.JUMP_V;
    s.buffer = 0;
    s.coyote = 0;
    s.jumping = true;
  }
  if (s.jumping && !jumpHeld && s.vy * g < 0) {
    s.vy = Math.trunc(s.vy / 2); // soltar cedo corta a subida pela metade
    s.jumping = false;
  }
  if (s.buffer > 0) s.buffer--;
  s.vy = Math.max(-PHYS.MAX_FALL, Math.min(s.vy + g * PHYS.GRAVITY, PHYS.MAX_FALL));

  // Move um eixo por vez e encosta na parede.
  s.x += s.vx;
  if (touches(s, s.x, s.y, SIZE, SIZE, SOLID)) {
    s.x = s.vx > 0 ? Math.floor((s.x + SIZE) / U) * U - SIZE : (Math.floor(s.x / U) + 1) * U;
    s.vx = 0;
  }
  s.y += s.vy;
  s.onGround = false;
  if (touches(s, s.x, s.y, SIZE, SIZE, SOLID)) {
    s.y = s.vy > 0 ? Math.floor((s.y + SIZE) / U) * U - SIZE : (Math.floor(s.y / U) + 1) * U;
    if (s.vy * g > 0) { s.onGround = true; s.jumping = false; }
    s.vy = 0;
  }
  // Pegadinhas de contato (bloco invisível) reagem a onde o jogador foi parar.
  for (const t of s.traps) TRAPS[t.type].touch?.(s, t);
  s.coyote = s.onGround ? PHYS.COYOTE : Math.max(0, s.coyote - 1);

  // Fim do quadro: morte ou vitória.
  if (touches(s, s.x, s.y, SIZE, SIZE, SOLID)) return die(s, 'crushed', s.lastTrap);
  if (s.y >= ROWS * U || s.y + SIZE <= 0) return die(s, 'fall', s.lastTrap);
  if (s.fakeDoor && overlaps(s.x, s.y, SIZE, SIZE, s.fakeDoor.x, s.fakeDoor.y, U, 2 * U)) return die(s, 'fakeDoor', 'fakeDoor');
  // Espinho machuca só na parte de baixo do bloco (60%), para não matar quem passou raspando.
  for (let r = Math.floor(s.y / U); r <= Math.floor((s.y + SIZE - 1) / U); r++) {
    for (let c = Math.floor(s.x / U); c <= Math.floor((s.x + SIZE - 1) / U); c++) {
      if (tileAt(s, c, r) === SPIKE && overlaps(s.x, s.y, SIZE, SIZE, c * U + U / 5, r * U + (2 * U) / 5, (3 * U) / 5, (3 * U) / 5)) {
        // Para a métrica level_fail: qual pegadinha pôs esse espinho ali (nenhuma, se já estava no mapa).
        const trap = s.traps.find((t) => t.firedAt >= 0 && t.cells?.some(([tc, tr]) => tc === c && tr === r));
        return die(s, 'spike', trap?.type ?? null);
      }
    }
  }
  if (overlaps(s.x, s.y, SIZE, SIZE, s.door.x, s.door.y, U, 2 * U)) s.status = 'won';
  return s;
}

// Replays: [[entrada, quadros], ...] em sequência (cada entrada repetida por tantos quadros).
export function* expand(runs) {
  for (const [input, count] of runs) for (let i = 0; i < count; i++) yield input;
}

export function replay(parsed, runs) {
  const s = createSim(parsed);
  for (const input of expand(runs)) {
    step(s, input);
    if (s.status !== 'playing') break;
  }
  return s;
}
