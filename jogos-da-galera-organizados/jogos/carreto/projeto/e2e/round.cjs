// Teste do M1: uma rodada inteira no navegador, da carga à pontuação. Uso: npm run e2e
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, CHECKS, serve, watchErrors, checklist } = require('./helpers.cjs');

const DROPS = [-2, 0, 2, -1, 1]; // posições fixas (centro do móvel, em unidades)
const until = (page, fn, timeout = 20000) => page.waitForFunction(fn, null, { timeout }).then(() => true, () => false);

(async () => {
  fs.mkdirSync(CHECKS, { recursive: true });
  const server = await serve();
  const base = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  const { check, passed } = checklist();
  const { playRound } = await import(path.join(ROOT, 'src/sim/headless.js'));
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    const errors = watchErrors(page);
    await page.goto(base);
    await page.waitForFunction(() => window.cm && cm.phase === 'aim');
    await page.screenshot({ path: path.join(CHECKS, 'm1-carga-inicio.png') });

    // Toque curto gira; R gira; setas movem.
    const [cx, cy] = await page.evaluate(() => cm.toScreen(0, 3));
    await page.mouse.click(cx, cy);
    check(await page.evaluate(() => cm.held.q === 1), 'toque curto gira o móvel 90°');
    await page.keyboard.press('KeyR');
    await page.keyboard.press('KeyR');
    await page.keyboard.press('KeyR');
    check(await page.evaluate(() => cm.held.q === 0), 'tecla R gira (4 vezes volta ao começo)');
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(200);
    await page.keyboard.up('ArrowRight');
    check(await page.evaluate(() => cm.held.x > 0), 'seta move o móvel');

    // 5 móveis arrastados até posições fixas e soltos.
    const plays = [];
    for (const x of DROPS) {
      const [sx, sy] = await page.evaluate((v) => cm.toScreen(v, 3), x);
      await page.mouse.move(sx - 60, sy);
      await page.mouse.down();
      await page.mouse.move(sx, sy, { steps: 5 });
      const held = await page.evaluate(() => cm.held);
      plays.push([held.x, held.q]);
      await page.mouse.up();
      if (!(await until(page, () => cm.phase === 'aim', 5000))) break;
    }
    check(plays.length === 5 && (await page.evaluate(() => cm.next === 5)), '5 móveis soltos arrastando com o mouse');
    await page.screenshot({ path: path.join(CHECKS, 'm1-carga-5-moveis.png') });

    await page.click('#go');
    check(await until(page, () => cm.phase === 'trip', 3000), '"Partiu!" começa o trajeto');
    await page.waitForTimeout(3100); // perto do primeiro quebra-molas
    await page.screenshot({ path: path.join(CHECKS, 'm1-trajeto.png') });
    check(await until(page, () => cm.phase === 'score'), 'depois do trajeto, tela de pontuação');
    check(await page.isVisible('#score'), 'pontuação visível');
    await page.screenshot({ path: path.join(CHECKS, 'm1-pontuacao.png') });

    // Pontuação coerente. Igualdade exata com o Node não vale para todo dia: os dois motores JavaScript
    // diferem na 16ª casa decimal e os quebra-molas ampliam isso (o brief aceita; ver e2e/m2.cjs).
    const order = await page.evaluate(() => cm.order);
    const browserResult = await page.evaluate(() => cm.result);
    const { CATALOG } = await import(path.join(ROOT, 'src/furniture/catalog.js'));
    const node = playRound(order, plays);
    check(browserResult.points === browserResult.kept.reduce((s, i) => s + CATALOG[i].points, 0) && browserResult.kept.length <= browserResult.loaded,
      `pontuação = soma dos móveis que chegaram (${browserResult.points} pontos, ${browserResult.kept.length} de ${browserResult.loaded}; no Node, ${node.points})`);
    check(errors.length === 0, `sem erro no console${errors.length ? `: ${errors.join(' | ')}` : ''}`);

    // Celular em pé: a caçamba e o móvel segurado aparecem inteiros.
    const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
    await phone.goto(base);
    await phone.waitForFunction(() => window.cm && cm.phase === 'aim');
    await phone.screenshot({ path: path.join(CHECKS, 'm1-celular.png') });
  } finally {
    await browser.close();
    server.close();
  }
  process.exit(passed() ? 0 : 1);
})();
