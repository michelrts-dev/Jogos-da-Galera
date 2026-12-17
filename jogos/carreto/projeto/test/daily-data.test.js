import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DAILY } from '../src/data/daily.js';
import { makeDailyOrder, encodeOrder, ROUND } from '../src/sim/bot.js';
import { dayNumber } from '../src/daily.js';

test('rodadas gravadas: 20 móveis cada, robô entre 15% e 70%, nenhuma repetida', () => {
  for (const [order, pct] of DAILY) {
    assert.match(order, new RegExp(`^[0-9a-e]{${ROUND}}$`));
    assert.ok(pct >= 15 && pct <= 70, `${order}: ${pct}%`);
  }
  assert.equal(new Set(DAILY.map(([o]) => o)).size, DAILY.length);
});

test('dados cobrem pelo menos 180 dias a partir de hoje (falha quando for hora de gerar mais)', () => {
  assert.ok(DAILY.length - Math.max(0, dayNumber()) >= 180);
});

test('amostra: o robô refeito agora dá a mesma ordem e a mesma pontuação gravadas', () => {
  for (const n of [1, 2, DAILY.length]) {
    const { order, pct } = makeDailyOrder(n);
    assert.deepEqual([encodeOrder(order), Math.round(pct * 100)], DAILY[n - 1], `dia ${n}`);
  }
});
