// Robô validador: empilha uma ordem de móveis de forma simples e mede quanto chega.
// Para cada móvel testa 8 posições x 2 rotações numa cópia da cena e fica com a que deixa a pilha mais baixa
// sem derrubar nada. A pontuação dele é a régua de dificuldade da rodada do dia.
import { CATALOG, bounds } from '../furniture/catalog.js';
import { mulberry32 } from '../rng.js';
import { BED, createScene, drop, settle, removeLost, snapshot, sceneFrom, pileTop, playRound } from './headless.js';

const POSITIONS = 8, TURNS = [0, 1];

function candidates(item) {
  const list = [];
  for (const q of TURNS) {
    const b = bounds(CATALOG[item], q);
    const lo = -BED.half - b.x0 + 0.02, hi = BED.half - b.x1 - 0.02; // centro tal que o móvel caiba entre as paredes
    if (lo > hi) continue;
    for (let i = 0; i < POSITIONS; i++) list.push([lo + ((hi - lo) * i) / (POSITIONS - 1), q]);
  }
  return list;
}

export function botPlays(order) {
  const scene = createScene();
  const plays = [];
  for (const item of order) {
    const shot = snapshot(scene);
    let best = null;
    for (const [x, q] of candidates(item)) {
      const trial = sceneFrom(shot);
      drop(trial, item, x, q);
      settle(trial);
      const cost = removeLost(trial).length * 100 + pileTop(trial); // derrubar pesa muito mais que empilhar alto
      if (!best || cost < best.cost) best = { cost, play: [x, q] };
    }
    plays.push(best.play);
    drop(scene, item, ...best.play);
    settle(scene);
    removeLost(scene);
  }
  return plays;
}

// Rodada do robô: jogadas escolhidas e o resultado delas rodado de novo do zero (o mesmo que o jogo calcularia).
export function botRound(order) {
  const plays = botPlays(order);
  const result = playRound(order, plays);
  return { plays, ...result, pct: result.points / result.possible };
}

export const ROUND = 20, BAND = [0.15, 0.7], MAX_ATTEMPTS = 50;

// Ordem da rodada do dia `number`: tenta ordens da sequência aleatória daquele dia até o robô cair na faixa
// (abaixo de 15% seria injusta; acima de 70%, fácil demais). Uma sequência por dia: dias vizinhos nunca se repetem.
export function makeDailyOrder(number) {
  const rng = mulberry32(number);
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const order = Array.from({ length: ROUND }, () => Math.floor(rng() * CATALOG.length));
    const result = botRound(order);
    if (result.pct >= BAND[0] && result.pct <= BAND[1]) return { order, pct: result.pct, attempt };
  }
  throw new Error(`nenhuma ordem dentro da faixa para o dia ${number}`);
}

export const encodeOrder = (order) => order.map((i) => i.toString(16)).join('');
export const decodeOrder = (s) => [...s].map((c) => parseInt(c, 16));
