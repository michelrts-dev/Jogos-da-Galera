// Robô que encontra a solução de cada fase e grava src/levels/NN.solution.json.
// Uso: npm run solve            (todas as fases sem solução gravada)
//      npm run solve -- 02 05   (só essas, regravando)
// Busca guiada (A* com peso) sobre ações de 4 quadros: tenta primeiro os estados mais perto da porta.
// Estados parecidos (mesmo pixel, velocidade e pegadinhas) contam uma vez.
// A solução gravada é conferida por replay exato, então juntar estados parecidos nunca produz solução errada.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { createSim, clone, step, replay, parseLevel, PX, U, SIZE, PHYS, LEFT, RIGHT, JUMP } from '../src/sim/sim.js';
import { settledAge } from '../src/sim/traps.js';
import { validateLevel } from '../src/levels/validate.js';

const DIR = new URL('../src/levels/', import.meta.url);
const ACTIONS = [RIGHT, RIGHT | JUMP, 0, JUMP, LEFT, LEFT | JUMP];
const MACRO = 4, LIMIT_MS = 60_000;

const key = (s) => [
  Math.floor(s.x / PX), Math.floor(s.y / PX), s.vx, s.vy >> 5, s.onGround, s.coyote, s.buffer, s.jumping, s.prevJump,
  ...s.traps.map((t) => `${t.firedAt < 0 ? (t.trigger?.frame ? `w${s.frame}` : -1) : Math.min(s.frame - t.firedAt, settledAge(t))}${t.revealed ?? ''}`),
].join();

// Junta ações iguais seguidas: [[entrada, quadros], ...].
function toRuns(node) {
  const list = [];
  for (let n = node; n; n = n.parent) list.push([n.action, n.frames]);
  const runs = [];
  for (const [a, f] of list.reverse()) {
    if (runs.length && runs.at(-1)[0] === a) runs.at(-1)[1] += f;
    else runs.push([a, f]);
  }
  return runs;
}

// Estimativa de quadros até a porta: o jogador nunca anda mais rápido que isso.
const WEIGHT = 2; // acima de 1 acha mais rápido, com solução às vezes um pouco mais longa
function estimate(s) {
  const dx = Math.abs(s.x + SIZE / 2 - (s.door.x + U / 2)), dy = Math.abs(s.y + SIZE / 2 - (s.door.y + U));
  return Math.max(dx / PHYS.MAX_SPEED, dy / PHYS.MAX_FALL);
}

// Fila de prioridade (heap binário) pela menor prioridade.
function heap() {
  const a = [];
  return {
    get size() { return a.length; },
    push(item) {
      a.push(item);
      for (let i = a.length - 1; i > 0;) {
        const p = (i - 1) >> 1;
        if (a[p].f <= a[i].f) break;
        [a[p], a[i]] = [a[i], a[p]];
        i = p;
      }
    },
    pop() {
      const top = a[0], last = a.pop();
      if (a.length) {
        a[0] = last;
        for (let i = 0; ;) {
          const l = 2 * i + 1, r = l + 1;
          let m = i;
          if (l < a.length && a[l].f < a[m].f) m = l;
          if (r < a.length && a[r].f < a[m].f) m = r;
          if (m === i) break;
          [a[m], a[i]] = [a[i], a[m]];
          i = m;
        }
      }
      return top;
    },
  };
}

function findSolution(parsed, limitMs = LIMIT_MS) {
  const t0 = Date.now(), first = createSim(parsed), seen = new Set([key(first)]), open = heap();
  open.push({ sim: first, node: null, f: 0 });
  let explored = 0, rounds = 0;
  while (open.size) {
    const { sim, node } = open.pop();
    for (const action of ACTIONS) {
      const s = clone(sim);
      for (let i = 0; i < MACRO && s.status === 'playing'; i++) step(s, action);
      explored++;
      const n = { parent: node, action, frames: s.frame - sim.frame };
      if (s.status === 'won') return { runs: toRuns(n), explored, ms: Date.now() - t0 };
      if (s.status === 'dead') continue;
      const k = key(s);
      if (seen.has(k)) continue;
      seen.add(k);
      open.push({ sim: s, node: n, f: s.frame + WEIGHT * estimate(s) });
    }
    if (++rounds % 512 === 0 && Date.now() - t0 > limitMs) break;
  }
  return { runs: null, explored, ms: Date.now() - t0 };
}

const wanted = process.argv.slice(2).map((a) => a.padStart(2, '0'));
const files = readdirSync(DIR).filter((f) => /^\d\d\.json$/.test(f)).sort()
  .filter((f) => (wanted.length ? wanted.includes(f.slice(0, 2)) : !existsSync(new URL(f.replace('.json', '.solution.json'), DIR))));
if (!files.length) console.log('nada para resolver (passe os números das fases para regravar)');

let failed = false;
for (const f of files) {
  const level = JSON.parse(readFileSync(new URL(f, DIR)));
  const errors = validateLevel(level);
  if (errors.length) { console.log(`ERRO  ${f}: fase inválida: ${errors.join('; ')}`); failed = true; continue; }
  const parsed = parseLevel(level);
  const { runs, explored, ms } = findSolution(parsed);
  if (!runs) {
    console.log(`ERRO  ${f}: sem solução em ${(ms / 1000).toFixed(0)} s (${explored} tentativas). A fase pode ser impossível; se não for, grave a solução jogando (?dev=1, tecla R).`);
    failed = true;
    continue;
  }
  const check = replay(parsed, runs);
  if (check.status !== 'won') { console.log(`ERRO  ${f}: a solução não confere no replay (${check.status})`); failed = true; continue; }
  const frames = runs.reduce((sum, [, n]) => sum + n, 0);
  writeFileSync(new URL(f.replace('.json', '.solution.json'), DIR), `${JSON.stringify({ level: level.id, frames, runs })}\n`);
  console.log(`ok    ${f}: ${(frames / 60).toFixed(1)} s de jogo, achada em ${(ms / 1000).toFixed(1)} s (${explored} tentativas)`);
}
process.exit(failed ? 1 : 0);
