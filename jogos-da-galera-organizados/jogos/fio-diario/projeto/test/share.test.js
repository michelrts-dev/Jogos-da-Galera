import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shareText, fmt } from '../src/share.js';
import { streakAfterSolve, currentStreak } from '../src/save.js';

const base = { title: 'Fio', number: 12, ms: 102000, cuts: 0, hints: 0, order: [3, 0, 1, 2], streak: 5, streakLabel: (n) => `${n} dias seguidos`, url: 'https://x.test/fio' };

test('texto compartilhado no formato do brief', () => {
  assert.equal(shareText(base), 'Fio #12 🧵 1:42 ✂️0\n🟨🟥🟦🟩\n🔥 5 dias seguidos\nhttps://x.test/fio');
  assert.equal(shareText({ ...base, hints: 2, streak: 1, url: '' }), 'Fio #12 🧵 1:42 ✂️0 💡x2\n🟨🟥🟦🟩');
});

test('texto compartilhado não carrega células da solução', () => {
  const text = shareText({ ...base, url: '' });
  const digits = text.match(/\d+/g).map(Number);
  assert.deepEqual(digits, [12, 1, 42, 0, 5]); // número, tempo, cortes, sequência e nada mais
});

test('relógio formatado', () => {
  assert.equal(fmt(0), '0:00');
  assert.equal(fmt(61999), '1:01');
  assert.equal(fmt(3600000), '60:00');
});

test('sequência de dias', () => {
  assert.equal(streakAfterSolve(0, 0, 1), 1);
  assert.equal(streakAfterSolve(4, 9, 10), 5);
  assert.equal(streakAfterSolve(4, 8, 10), 1);
  assert.equal(streakAfterSolve(4, 10, 10), 4);
  assert.equal(currentStreak(5, 9, 10), 5);
  assert.equal(currentStreak(5, 8, 10), 0);
});
