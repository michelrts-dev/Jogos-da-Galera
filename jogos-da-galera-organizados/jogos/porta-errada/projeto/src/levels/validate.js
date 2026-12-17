// Confere uma fase antes de ela entrar no jogo: formato, início, porta, pegadinhas e legendas.
// Devolve a lista de erros (vazia quando está tudo certo).
import { COLS, ROWS, CHAR, EMPTY, SOLID, parseLevel } from '../sim/sim.js';
import { TRAPS } from '../sim/traps.js';

const LANGS = ['en', 'pt-BR'];

export function validateLevel(level) {
  const errors = [];
  if (!Number.isInteger(level?.id)) errors.push('falta "id" inteiro');
  const map = level?.map;
  if (!Array.isArray(map) || map.length !== ROWS) return [...errors, `"map" precisa ter ${ROWS} linhas`];
  map.forEach((row, r) => {
    if (typeof row !== 'string' || [...row].length !== COLS) errors.push(`linha ${r} do mapa precisa ter ${COLS} letras`);
    else [...row].forEach((ch, c) => { if (!(ch in CHAR)) errors.push(`letra "${ch}" desconhecida em ${c},${r}`); });
  });
  if (errors.length) return errors;

  const count = (ch) => map.join('').split(ch).length - 1;
  if (count('S') !== 1) errors.push('precisa de exatamente um início "S"');
  if (count('D') !== 1) errors.push('precisa de exatamente uma porta "D"');
  if (errors.length) return errors;

  const lvl = parseLevel({ traps: [], ...level });
  const tile = (c, r) => (r >= 0 && r < ROWS ? lvl.tiles[r * COLS + c] : EMPTY);
  if (tile(lvl.start.c, lvl.start.r + 1) !== SOLID) errors.push('o início precisa estar em cima de um bloco');
  if (lvl.door.r < 1 || tile(lvl.door.c, lvl.door.r - 1) !== EMPTY) errors.push('a porta tem 2 blocos de altura: o bloco acima de "D" precisa estar livre');

  if (!Array.isArray(level.traps)) errors.push('falta a lista "traps"');
  else level.traps.forEach((t, i) => {
    const where = `pegadinha ${i} (${t?.type})`;
    if (!TRAPS[t?.type]) return errors.push(`${where}: tipo desconhecido`);
    const z = t.trigger?.zone, f = t.trigger?.frame;
    if (TRAPS[t.type].contact) {
      if (t.trigger) errors.push(`${where}: dispara pelo contato, sem "trigger"`);
    } else if (z) {
      const ok = Array.isArray(z) && z.length === 4 && z.every(Number.isInteger) && z[0] >= 0 && z[1] >= 0 && z[2] < COLS && z[3] < ROWS && z[0] <= z[2] && z[1] <= z[3];
      if (!ok) errors.push(`${where}: zona do gatilho fora da grade`);
    } else if (!(Number.isInteger(f) && f > 0)) {
      errors.push(`${where}: gatilho precisa de "zone" [c0, r0, c1, r1] ou "frame" > 0`);
    }
    const problem = TRAPS[t.type].validate(t, lvl);
    if (problem) errors.push(`${where}: ${problem}`);
  });

  if (level.checkpoint !== undefined) {
    const [c, r] = Array.isArray(level.checkpoint) ? level.checkpoint : [];
    if (!(Number.isInteger(c) && Number.isInteger(r) && tile(c, r) === EMPTY && tile(c, r + 1) === SOLID)) errors.push('checkpoint precisa ser uma casa livre em cima de um bloco');
  }

  for (const lang of LANGS) {
    const list = level.captions?.[lang];
    if (!Array.isArray(list) || list.filter((s) => typeof s === 'string' && s.trim()).length < 2) errors.push(`precisa de pelo menos 2 legendas em ${lang}`);
  }
  return errors;
}
