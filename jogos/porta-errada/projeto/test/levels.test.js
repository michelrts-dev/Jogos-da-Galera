import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { parseLevel, replay, createSim, step, RIGHT } from '../src/sim/sim.js';
import { validateLevel } from '../src/levels/validate.js';

const DIR = new URL('../src/levels/', import.meta.url);
const ids = readdirSync(DIR).filter((f) => /^\d\d\.json$/.test(f)).map((f) => f.slice(0, 2)).sort();
const level = (id) => JSON.parse(readFileSync(new URL(`${id}.json`, DIR)));

test('existem fases', () => assert.ok(ids.length >= 3));

for (const id of ids) {
  test(`fase ${id}: válida`, () => assert.deepEqual(validateLevel(level(id)), []));

  test(`fase ${id}: o replay da solução termina na porta`, () => {
    const file = new URL(`${id}.solution.json`, DIR);
    assert.ok(existsSync(file), `falta ${id}.solution.json (rode npm run solve)`);
    const { runs, frames } = JSON.parse(readFileSync(file));
    const s = replay(parseLevel(level(id)), runs);
    assert.equal(s.status, 'won', `terminou ${s.status} (${s.cause}) no quadro ${s.frame}`);
    assert.equal(s.frame, frames);
  });

  test(`fase ${id}: só correr para a direita não vence (a pegadinha existe)`, () => {
    const s = createSim(parseLevel(level(id)));
    for (let i = 0; i < 900 && s.status === 'playing'; i++) step(s, RIGHT);
    assert.notEqual(s.status, 'won');
  });
}

test('validador pega fase quebrada', () => {
  const good = level(ids[0]);
  const broken = (change) => validateLevel(change(structuredClone(good)));
  assert.match(broken((l) => { l.map[15] = l.map[15].replace('S', '.'); return l; }).join(), /início/);
  assert.match(broken((l) => { l.map[3] = l.map[3].slice(1); return l; }).join(), /32 letras/);
  assert.match(broken((l) => { l.map[3] = `x${l.map[3].slice(1)}`; return l; }).join(), /desconhecida/);
  assert.match(broken((l) => { l.traps = [{ type: 'teleporte', trigger: { frame: 1 } }]; return l; }).join(), /tipo desconhecido/);
  assert.match(broken((l) => { l.traps = [{ type: 'fallingFloor', trigger: { zone: [0, 0, 40, 1] }, cells: [[1, 1]] }]; return l; }).join(), /zona.*fora|célula/);
  assert.match(broken((l) => { l.traps = [{ type: 'spikesUp', trigger: { frame: 5 }, cells: [[3, 16]] }]; return l; }).join(), /tipo errado/);
  assert.match(broken((l) => { l.traps = [{ type: 'doorFlee', trigger: { frame: 5 }, dx: 40 }]; return l; }).join(), /sairia da tela/);
  assert.match(broken((l) => { l.captions.en = ['só uma']; return l; }).join(), /legendas em en/);
});
