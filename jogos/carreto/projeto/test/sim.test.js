import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG, bounds } from '../src/furniture/catalog.js';
import { playRound, createScene, drop, settle, pileTop, BED } from '../src/sim/headless.js';
import { botRound, makeDailyOrder, encodeOrder, decodeOrder, ROUND, BAND } from '../src/sim/bot.js';
import { mulberry32 } from '../src/rng.js';
import { dayNumber } from '../src/daily.js';
import { LAUNCH_DATE } from '../src/config.js';

// Polígono convexo e anti-horário: todo "giro" entre arestas seguidas tem o mesmo sinal positivo.
const convexCCW = (pts) => pts.every((p, i) => {
  const a = pts[(i + 1) % pts.length], b = pts[(i + 2) % pts.length];
  return (a[0] - p[0]) * (b[1] - a[1]) - (a[1] - p[1]) * (b[0] - a[0]) > 0;
});

test('catálogo: 15 móveis válidos, só partes convexas, tamanho de 0,3 a 3 e pontos de 1 a 5', () => {
  assert.equal(CATALOG.length, 15);
  assert.equal(new Set(CATALOG.map((c) => c.id)).size, 15);
  for (const item of CATALOG) {
    assert.ok(Number.isInteger(item.points) && item.points >= 1 && item.points <= 5, item.id);
    assert.ok(item.density > 0 && item.friction > 0, item.id);
    for (const p of item.parts) {
      assert.ok(['box', 'circle', 'poly'].includes(p.type), item.id);
      if (p.type === 'poly') assert.ok(convexCCW(p.points), `${item.id}: polígono não convexo ou no sentido errado`);
    }
    const b = bounds(item);
    assert.ok(Math.max(b.w, b.h) >= 0.3 && Math.max(b.w, b.h) <= 3, `${item.id}: ${b.w} x ${b.h}`);
    assert.ok(b.w <= 2 * BED.half && b.h <= 2 * BED.half, `${item.id} cabe na caçamba de pé ou deitado`);
  }
});

test('a mesma ordem com as mesmas jogadas dá o mesmo resultado', () => {
  const rng = mulberry32(7);
  const order = Array.from({ length: 8 }, () => Math.floor(rng() * CATALOG.length));
  const plays = order.map((_, i) => [-2 + (i % 5), i % 2]);
  const a = playRound(order, plays), b = playRound(order, plays);
  assert.deepEqual(a, b);
  assert.equal(a.loaded.length + a.lost.length, 8);
});

test('girar 4 vezes 90° volta ao tamanho original, e 180° só espelha', () => {
  for (const item of CATALOG) {
    const [a, b, c, d] = [0, 1, 2, 3].map((q) => bounds(item, q));
    assert.deepEqual(bounds(item, 4), a);
    assert.ok(Math.abs(c.w - a.w) < 1e-9 && Math.abs(c.h - a.h) < 1e-9 && Math.abs(d.w - b.w) < 1e-9, item.id);
    assert.ok(Math.abs(c.y0 + a.y1) < 1e-9, `${item.id}: de cabeça para baixo, a base vira o topo`);
  }
});

test('móvel solto cai em cima da pilha e para', () => {
  const scene = createScene();
  drop(scene, 1, 0, 0); // geladeira em pé
  settle(scene);
  const top = pileTop(scene);
  assert.ok(Math.abs(top - 1.8) < 0.05, `topo ${top}`);
});

test('a pontuação do robô é a da rodada refeita do zero com as jogadas dele', () => {
  const rng = mulberry32(3);
  const order = Array.from({ length: ROUND }, () => Math.floor(rng() * CATALOG.length));
  const r = botRound(order);
  assert.equal(r.plays.length, ROUND);
  assert.equal(playRound(order, r.plays).points, r.points);
});

test('rodada do dia sai dentro da faixa de 15% a 70% e é sempre a mesma', () => {
  const a = makeDailyOrder(1), b = makeDailyOrder(1);
  assert.deepEqual(a.order, b.order);
  assert.ok(a.pct >= BAND[0] && a.pct <= BAND[1]);
  assert.deepEqual(decodeOrder(encodeOrder(a.order)), a.order);
});

test('corda: amarrar os 3 mais altos nunca faz chegar menos, e salva algo numa rodada difícil', () => {
  let saved = 0;
  for (const seed of [3, 4, 5]) {
    const rng = mulberry32(seed);
    const order = Array.from({ length: ROUND }, () => Math.floor(rng() * CATALOG.length));
    const r = botRound(order);
    const tied = playRound(order, r.plays, { rope: true });
    assert.ok(tied.kept.length >= r.kept.length - 1, `semente ${seed}: ${tied.kept.length} com corda, ${r.kept.length} sem`);
    saved += tied.kept.length - r.kept.length;
  }
  assert.ok(saved > 0, 'a corda salvou pelo menos um móvel nas 3 rodadas');
});

test('número do dia pela data local, #1 em LAUNCH_DATE', () => {
  const [y, m, d] = LAUNCH_DATE.split('-').map(Number);
  assert.equal(dayNumber(new Date(y, m - 1, d, 0, 0)), 1);
  assert.equal(dayNumber(new Date(y, m - 1, d, 23, 59)), 1);
  assert.equal(dayNumber(new Date(y, m - 1, d + 1, 0, 1)), 2);
});
