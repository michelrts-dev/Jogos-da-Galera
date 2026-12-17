// Cena do clipe do brief ("a caminhonete passa no quebra-molas, a pilha balança e a geladeira cai"),
// achada no Node e montada no navegador. Usada pelas capas, pelo vídeo e pelo teste de desempenho.
const path = require('node:path');
const { ROOT } = require('./helpers.cjs');

const imp = (f) => import(path.join(ROOT, f));

// Procura uma semente para o Math.random da página (a ordem do modo livre sai dele) e jogadas em que a
// geladeira é o primeiro móvel a cair, no 1º ou 2º quebra-molas, sem nada perdido na carga.
async function fridgeScene() {
  const { CATALOG } = await imp('src/furniture/catalog.js');
  const { mulberry32 } = await imp('src/rng.js');
  const H = await imp('src/sim/headless.js');
  const FRIDGE = CATALOG.findIndex((c) => c.id === 'fridge');
  const lastBump = Math.round((H.TRIP.bumps[1] + 0.5) / H.DT);
  for (let seed = 1; seed < 500; seed++) {
    const rng = mulberry32(seed);
    const order = Array.from({ length: 20 }, () => Math.floor(rng() * CATALOG.length));
    const k = order.indexOf(FRIDGE);
    if (k < 5 || k > 9) continue; // geladeira no alto de uma pilha de 6 a 10 móveis
    for (let attempt = 0; attempt < 60; attempt++) {
      const r = mulberry32(seed * 1000 + attempt);
      const plays = Array.from({ length: k + 1 }, () => [Math.round((r() * 3 - 1.5) * 10) / 10, r() < 0.5 ? 0 : 1]);
      const scene = H.createScene();
      let lost = 0;
      plays.forEach(([x, q], i) => { H.drop(scene, order[i], x, q); H.settle(scene); lost += H.removeLost(scene).length; });
      if (lost) continue;
      H.startTrip(scene);
      const fridge = scene.items.find((it) => it.item === FRIDGE).body;
      for (let f = 0; f < lastBump; f++) {
        H.tripFrame(scene, f);
        const off = scene.items.filter(({ body }) => !H.onBed(scene, body));
        if (off.length) {
          if (off.length === 1 && off[0].body === fridge && f > H.TRIP.bumps[0] / H.DT) return { seed, order, plays, fallFrame: f };
          break;
        }
      }
    }
  }
  throw new Error('nenhuma cena com a geladeira caindo no quebra-molas');
}

// Math.random da página vira a sequência da semente (só a ordem do modo livre usa). Mesma conta do src/rng.js.
async function seedRandom(context, seed) {
  await context.addInitScript((s) => {
    let a = s >>> 0;
    Math.random = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }, seed);
}

// Solta um móvel na posição exata e avança a física até ele assentar (modo manual).
async function place(page, [x, q]) {
  await page.evaluate(([x, q]) => cm.aim(x, q), [x, q]);
  await page.keyboard.press('Space');
  await page.evaluate(() => { while (cm.phase === 'settle') cm.advance(1); });
}

// Termina a rodada do dia num instante, passa para o modo livre e carrega as jogadas da cena.
// Volta com a carga pronta e o jogo ainda em modo manual.
async function loadScene(page, scene) {
  await page.waitForFunction(() => window.cm && cm.phase === 'aim');
  await page.evaluate(() => cm.manual());
  await place(page, [0, 0]);
  await page.click('#go');
  await page.evaluate(() => { while (cm.phase === 'trip') cm.advance(1); });
  await page.click('#switch');
  const order = await page.evaluate(() => cm.order);
  if (order.join() !== scene.order.join()) throw new Error('a ordem do modo livre não bate com a semente');
  for (const p of scene.plays) await place(page, p);
}

module.exports = { fridgeScene, seedRandom, place, loadScene };
