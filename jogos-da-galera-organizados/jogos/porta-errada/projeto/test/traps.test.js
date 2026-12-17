import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSim, step, parseLevel, U, SIZE, SOLID, RIGHT, JUMP } from '../src/sim/sim.js';

// Chão inteiro, início na coluna 2, porta na 30, mais as mudanças e pegadinhas pedidas.
function level(traps, cells = []) {
  const map = Array.from({ length: 18 }, () => '.'.repeat(32).split(''));
  for (let c = 0; c < 32; c++) map[16][c] = map[17][c] = '#';
  map[15][2] = 'S';
  map[15][30] = 'D';
  for (const [c, r, ch] of cells) map[r][c] = ch;
  return parseLevel({ id: 0, map: map.map((r) => r.join('')), traps });
}
const run = (s, input, frames) => { for (let i = 0; i < frames && s.status === 'playing'; i++) step(s, input); return s; };

test('teto que desce esmaga quem está embaixo e diz qual pegadinha matou', () => {
  const s = run(createSim(level([{ type: 'ceilingDrop', trigger: { frame: 1 }, cells: [[2, 12], [3, 12]], rows: 3, every: 2 }], [[2, 12, '#'], [3, 12, '#']])), 0, 30);
  assert.equal(s.cause, 'crushed');
  assert.equal(s.killedBy, 'ceilingDrop');
});

test('porta falsa mata; a verdadeira, escondida, vence', () => {
  const trap = { type: 'fakeDoor', trigger: { frame: 1 }, real: [30, 15] };
  const map = [[30, 15, '.'], [10, 15, 'D']];
  assert.equal(run(createSim(level([trap], map)), RIGHT, 300).cause, 'fakeDoor');
  // Pulando por cima da falsa, chega à verdadeira.
  const s = createSim(level([trap], map));
  while (s.x < 8 * U) step(s, RIGHT); // decola em x = 8: cruza a porta (coluna 10) com mais de 2 blocos de altura
  run(s, RIGHT | JUMP, 30);
  run(s, RIGHT, 300);
  assert.equal(s.status, 'won');
});

test('gravidade invertida leva o jogador para o teto e devolve depois', () => {
  const roof = Array.from({ length: 32 }, (_, c) => [c, 2, '#']);
  const s = createSim(level([{ type: 'gravityFlip', trigger: { frame: 1 }, frames: 90 }], roof));
  run(s, 0, 60);
  assert.ok(s.flipped && s.onGround && s.y === 3 * U, 'em pé no teto');
  run(s, 0, 90);
  assert.ok(!s.flipped && s.onGround && s.y + SIZE === 16 * U, 'de volta ao chão');
});

test('bloco invisível aparece quando o jogador bate a cabeça e vira chão firme', () => {
  const s = run(createSim(level([{ type: 'invisibleBlock', cells: [[2, 13]] }])), JUMP, 20);
  assert.equal(s.tiles[13 * 32 + 2], SOLID);
  assert.ok(s.y >= 14 * U, 'ficou embaixo do bloco');
  assert.ok(s.traps[0].firedAt > 0);
});

test('legenda vira plataforma quando o jogador chega perto', () => {
  const trap = { type: 'captionBlock', trigger: { zone: [4, 14, 4, 15] }, cells: [[6, 13], [7, 13]], text: { en: 'Hi', 'pt-BR': 'Oi' } };
  const s = createSim(level([trap]));
  assert.notEqual(s.tiles[13 * 32 + 6], SOLID);
  run(s, RIGHT, 30);
  assert.equal(s.tiles[13 * 32 + 6], SOLID);
});
