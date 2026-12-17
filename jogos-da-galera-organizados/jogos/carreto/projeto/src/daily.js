// Número da rodada do dia pela data do calendário local do jogador (#1 = LAUNCH_DATE).
import { LAUNCH_DATE } from './config.js';

export const DAY_MS = 86400000;

export function dayNumber(now = new Date()) {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((today - Date.parse(LAUNCH_DATE)) / DAY_MS) + 1;
}
