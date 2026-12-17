import { DAILY, FREE } from './data.js';
import { LAUNCH_DATE } from '../config.js';
import { decode } from './codec.js';
import { DAY_MS } from './generator.js';

// Número do puzzle do dia pela data do calendário local do jogador (#1 = LAUNCH_DATE).
export function puzzleNumber(now = new Date()) {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((today - Date.parse(LAUNCH_DATE)) / DAY_MS) + 1;
}

// null antes do lançamento ou depois do fim dos dados (o teste avisa um ano antes).
export const dailyPuzzle = (number) => (DAILY[number - 1] ? decode(DAILY[number - 1]) : null);

export const freePuzzle = (i) => decode(FREE[i % FREE.length]);
