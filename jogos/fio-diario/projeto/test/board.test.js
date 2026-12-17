import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBoard } from '../src/game/board.js';
import { makePuzzle } from '../src/puzzle/generator.js';

const draw = (board, path) => {
  assert.ok(board.begin(path[0]));
  for (const cell of path.slice(1)) assert.ok(board.move(cell), `célula ${cell}`);
  board.end();
};

test('desenhar a solução resolve o puzzle', () => {
  for (const [seed, n] of [[21, 5], [22, 7], [23, 9]]) {
    const p = makePuzzle(seed, n);
    const board = createBoard(p);
    p.paths.forEach((path, c) => {
      assert.equal(board.isSolved(), false);
      draw(board, path);
      assert.ok(board.isComplete(c));
    });
    assert.ok(board.isSolved());
  }
});

// Grade 3x3 usada abaixo:
// 0 1 2
// 3 4 5
// 6 7 8
test('todos os pares ligados mas célula vazia não é vitória', () => {
  const board = createBoard({ n: 3, pairs: [[0, 2]] });
  draw(board, [0, 1, 2]);
  assert.ok(board.isComplete(0));
  assert.equal(board.isSolved(), false);
});

test('não passa por ponto de outra cor nem pula célula', () => {
  const board = createBoard({ n: 3, pairs: [[0, 8], [1, 7]] });
  board.begin(0);
  assert.equal(board.move(1), false); // ponto da cor 1
  assert.equal(board.move(4), false); // não é vizinho
  assert.ok(board.move(3));
});

test('desenhar sobre outro caminho corta esse caminho', () => {
  const board = createBoard({ n: 3, pairs: [[0, 6], [2, 8]] });
  draw(board, [2, 1, 4, 5]);
  board.begin(0);
  board.move(3);
  assert.ok(board.move(4));
  assert.deepEqual(board.paths[1], [2, 1]);
  assert.deepEqual(board.paths[0], [0, 3, 4]);
});

test('voltar pelo próprio caminho desfaz, e pegar o meio continua dali', () => {
  const board = createBoard({ n: 3, pairs: [[0, 8]] });
  draw(board, [0, 1, 2, 5]);
  board.begin(1);
  assert.deepEqual(board.paths[0], [0, 1]);
  board.move(4);
  board.move(1);
  assert.deepEqual(board.paths[0], [0, 1]);
});

test('caminho completo não segue além do ponto final', () => {
  const board = createBoard({ n: 3, pairs: [[0, 2]] });
  draw(board, [0, 1, 2]);
  board.begin(1);
  board.move(2);
  assert.equal(board.move(5), false);
});

test('corte conta só quando o jogador perde células já desenhadas', () => {
  const board = createBoard({ n: 3, pairs: [[0, 6], [2, 8]] });
  draw(board, [2, 1, 4]);
  assert.equal(board.cuts, 0);
  board.begin(0); board.move(3); board.move(4); // corta a cor 1
  assert.equal(board.cuts, 1);
  board.move(3); // voltar no mesmo arrasto não conta
  assert.equal(board.cuts, 1);
  board.end();
  board.begin(0); // recomeçar um caminho existente conta
  assert.equal(board.cuts, 2);
  board.begin(1); // continuar da ponta do caminho não perde nada
  assert.equal(board.cuts, 2);
});

test('ordem de ligação segue a última vez que cada cor foi ligada', () => {
  const board = createBoard({ n: 3, pairs: [[0, 6], [2, 8]] });
  draw(board, [2, 5, 8]);
  draw(board, [0, 3, 6]);
  assert.deepEqual(board.order, [1, 0]);
  draw(board, [8, 5, 2]);
  assert.deepEqual(board.order, [0, 1]);
});

test('dica coloca o caminho e corta o que estiver na frente, sem contar corte', () => {
  const board = createBoard({ n: 3, pairs: [[0, 6], [2, 8]] });
  draw(board, [0, 1, 4]);
  board.reveal(1, [2, 5, 8]);
  assert.ok(board.isComplete(1));
  board.reveal(0, [0, 3, 6]);
  assert.deepEqual(board.paths[0], [0, 3, 6]);
  assert.equal(board.cuts, 0);
  assert.deepEqual(board.order, [1, 0]);
});

test('salvar e restaurar, recusando estados inválidos', () => {
  const p = makePuzzle(31, 6);
  const board = createBoard(p);
  draw(board, p.paths[0]);
  draw(board, p.paths[1].slice(0, 2));
  const copy = createBoard(p);
  assert.ok(copy.restore(JSON.parse(JSON.stringify(board.snapshot()))));
  assert.deepEqual(copy.snapshot(), board.snapshot());
  for (const bad of [null, {}, { paths: [] }, { paths: p.pairs.map(() => [999]) }, { paths: p.pairs.map((_, c) => (c === 0 ? [p.pairs[0][0], p.pairs[0][1]] : [])) }]) {
    assert.equal(createBoard(p).restore(bad), false);
  }
});
