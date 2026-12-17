import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSim, step, clone, parseLevel, PHYS, U, SIZE, LEFT, RIGHT, JUMP } from '../src/sim/sim.js';

// Fase de teste sem pegadinha: chão inteiro, início à esquerda, porta à direita.
function flat(cells = []) {
  const map = Array.from({ length: 18 }, () => '.'.repeat(32).split(''));
  for (let c = 0; c < 32; c++) map[16][c] = map[17][c] = '#';
  map[15][2] = 'S';
  map[15][30] = 'D';
  for (const [c, r, ch] of cells) map[r][c] = ch;
  return parseLevel({ id: 0, map: map.map((r) => r.join('')), traps: [] });
}
const run = (s, input, frames) => { for (let i = 0; i < frames; i++) step(s, input); return s; };
const snapshot = (s) => ({ frame: s.frame, x: s.x, y: s.y, vx: s.vx, vy: s.vy, status: s.status });

test('constantes congeladas (mudar uma invalida todos os replays)', () => {
  assert.ok(Object.isFrozen(PHYS));
  assert.deepEqual({ ...PHYS }, { MAX_SPEED: 384, ACCEL: 64, GRAVITY: 64, JUMP_V: 1286, MAX_FALL: 1920, COYOTE: 5, BUFFER: 6 });
});

test('a mesma entrada dá a mesma posição depois de 600 quadros', () => {
  // Sequência variada e fixa: anda, pula, para, volta.
  const inputs = Array.from({ length: 600 }, (_, i) => [RIGHT, RIGHT | JUMP, 0, LEFT, LEFT | JUMP, JUMP][Math.floor(i / 17) % 6]);
  const go = () => { const s = createSim(flat()); inputs.forEach((k) => step(s, k)); return snapshot(s); };
  const a = go();
  assert.deepEqual(go(), a);
  assert.equal(a.frame, 600);
  assert.ok(Number.isInteger(a.x) && Number.isInteger(a.y));
});

test('velocidade máxima de 6 blocos/s, alcançada em 0,1 s, e parada em 0,1 s', () => {
  const s = createSim(flat());
  run(s, RIGHT, 6);
  assert.equal(s.vx, PHYS.MAX_SPEED);
  const x0 = s.x;
  run(s, RIGHT, 60);
  assert.equal((s.x - x0) / U, 6);
  run(s, 0, 6);
  assert.equal(s.vx, 0);
});

test('pulo segurado sobe 3,2 blocos; soltar cedo sobe bem menos', () => {
  const peak = (hold) => {
    const s = createSim(flat()), y0 = s.y;
    let top = y0;
    for (let i = 0; i < 60; i++) { step(s, i < hold ? JUMP : 0); top = Math.min(top, s.y); }
    return (y0 - top) / U;
  };
  assert.ok(Math.abs(peak(60) - 3.2) < 0.01, `subiu ${peak(60)}`);
  // Soltar corta a velocidade de subida pela metade: soltando no 3º quadro, sobe menos da metade do pulo cheio.
  assert.ok(peak(3) < peak(60) / 2, `pulo curto subiu ${peak(3)}`);
});

test('pulo vale até 0,08 s depois de sair da beirada, e não depois', () => {
  // Buraco a partir da coluna 6: o jogador sai do chão e aperta o pulo atrasado.
  const hole = [];
  for (let c = 6; c < 32; c++) hole.push([c, 16, '.'], [c, 17, '.']);
  const level = flat([...hole, [30, 15, '.'], [0, 15, 'D']]);
  // Quantos quadros no chão antes de sair da beirada correndo.
  const probe = createSim(level);
  let ground = 0;
  while (probe.onGround) { step(probe, RIGHT); ground++; }
  // Aperta o pulo no n-ésimo quadro já no ar.
  const jumpsAt = (n) => {
    const s = run(createSim(level), RIGHT, ground - 1 + n - 1);
    step(s, RIGHT | JUMP);
    return s.vy < 0;
  };
  assert.ok(jumpsAt(1));
  assert.ok(jumpsAt(PHYS.COYOTE));
  assert.ok(!jumpsAt(PHYS.COYOTE + 1));
});

test('pulo apertado até 0,1 s antes de tocar o chão sai quando toca', () => {
  // Sobe e começa a cair; aperta o pulo `early` quadros antes do pouso e segura.
  const jumpsWhenEarly = (early) => {
    const s = createSim(flat());
    run(s, JUMP, 25);
    run(s, 0, 1);
    const probe = clone(s);
    let toLand = 0;
    while (!probe.onGround) { step(probe, 0); toLand++; }
    run(s, 0, toLand - early);
    run(s, JUMP, early + 2);
    return s.vy < 0;
  };
  assert.ok(jumpsWhenEarly(1));
  assert.ok(jumpsWhenEarly(PHYS.BUFFER - 1));
  assert.ok(!jumpsWhenEarly(PHYS.BUFFER + 3));
});

test('espinho mata, cair da tela mata, porta vence', () => {
  const spike = run(createSim(flat([[5, 15, '^']])), RIGHT, 60);
  assert.equal(spike.status, 'dead');
  assert.equal(spike.cause, 'spike');

  const fall = run(createSim(flat([[8, 16, '.'], [8, 17, '.'], [9, 16, '.'], [9, 17, '.']])), RIGHT, 200);
  assert.equal(fall.cause, 'fall');

  assert.equal(run(createSim(flat()), RIGHT, 400).status, 'won');
});

test('parede segura o jogador e o chão também', () => {
  const s = run(createSim(flat([[6, 15, '#'], [6, 14, '#'], [6, 13, '#'], [6, 12, '#']])), RIGHT, 120);
  assert.equal(s.x, 6 * U - SIZE);
  assert.equal(s.status, 'playing');
  assert.ok(s.onGround);
});
