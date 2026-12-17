// Vitória pela interface (M1), mais o que o M2 pede em volta dela:
// sequência de quadros e vídeo do momento da vitória, compartilhar, progresso salvo e abertura no modo livre.
// Uso: npm run e2e
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { CHECKS, serve, solutionPaths, drawWithMouse, watchErrors, checklist } = require('./helpers.cjs');

async function desktop(browser, base, check) {
  const video = path.join(CHECKS, 'video');
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    permissions: ['clipboard-read', 'clipboard-write'],
    recordVideo: { dir: video, size: { width: 1280, height: 720 } },
  });
  const page = await context.newPage();
  const errors = watchErrors(page);
  await page.goto(base);
  await page.waitForFunction(() => window.fio);
  await page.waitForTimeout(800);
  const paths = await solutionPaths(page);
  for (const p of paths.slice(0, -1)) await drawWithMouse(page, p, 6);

  // Último fio devagar, depois um quadro a cada 100 ms durante a vitória.
  await drawWithMouse(page, paths.at(-1), 12);
  const frames = path.join(CHECKS, 'm2-vitoria');
  fs.rmSync(frames, { recursive: true, force: true });
  fs.mkdirSync(frames, { recursive: true });
  for (let i = 0; i < 25; i++) {
    await page.screenshot({ path: path.join(frames, `${String(i).padStart(2, '0')}.png`) });
    await page.waitForTimeout(100);
  }
  check(await page.evaluate(() => fio.solved()), 'desktop, mouse: puzzle do dia resolvido');
  await page.locator('#result').waitFor();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(CHECKS, 'm2-resultado-desktop.png') });

  await page.click('#share');
  await page.locator('#toast').waitFor();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  const number = await page.evaluate(() => fio.number);
  console.log(text.split('\n').map((l) => `        | ${l}`).join('\n'));
  check(text.includes(`#${number} `), 'compartilhar: texto copiado tem o número do puzzle');
  check(!/\d+\s*,\s*\d+|\[/.test(text) && (text.match(/[🟥🟦🟩🟨🟪🟧🟫⬛⬜]/gu) ?? []).length === paths.length, 'compartilhar: só uma cor por par, sem células');

  await page.reload();
  await page.waitForFunction(() => window.fio);
  check(await page.evaluate(() => fio.kind === 'free'), 'recarregar depois de resolver o dia abre o modo livre');
  check(errors.length === 0, `desktop sem erro no console${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await context.close();
  // O Playwright grava um .webm por página; renomeia para um nome fixo.
  for (const f of fs.readdirSync(video)) if (f !== 'm2-vitoria.webm') fs.renameSync(path.join(video, f), path.join(video, 'm2-vitoria.webm'));
}

async function phone(browser, base, check) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors = watchErrors(page);
  await page.goto(base);
  await page.waitForFunction(() => window.fio);
  const paths = await solutionPaths(page);
  const n = await page.evaluate(() => fio.n);
  const arrows = (from, to) => {
    const keys = [], dr = Math.floor(to / n) - Math.floor(from / n), dc = (to % n) - (from % n);
    for (let i = 0; i < Math.abs(dr); i++) keys.push(dr > 0 ? 'ArrowDown' : 'ArrowUp');
    for (let i = 0; i < Math.abs(dc); i++) keys.push(dc > 0 ? 'ArrowRight' : 'ArrowLeft');
    return keys;
  };
  const drawWithKeys = async (p) => {
    for (const k of arrows(await page.evaluate(() => fio.cursor()), p[0])) await page.keyboard.press(k);
    await page.keyboard.press('Space');
    for (let i = 1; i < p.length; i++) for (const k of arrows(p[i - 1], p[i])) await page.keyboard.press(k);
    await page.keyboard.press('Space');
  };

  await drawWithKeys(paths[0]);
  await page.reload();
  await page.waitForFunction(() => window.fio);
  const kept = await page.evaluate(() => fio.paths[0].length);
  check(kept === paths[0].length, 'celular: caminho desenhado continua lá depois de recarregar');
  for (const p of paths.slice(1)) await drawWithKeys(p);
  check(await page.evaluate(() => fio.solved()), 'celular, teclado: puzzle do dia resolvido');
  await page.locator('#result').waitFor();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(CHECKS, 'm2-resultado-celular.png') });
  check(errors.length === 0, `celular sem erro no console${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await context.close();
}

// Jogador novo: o objetivo aparece e some no 1º par.
async function goalLine(browser, base, check) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'pt-BR' });
  const page = await context.newPage();
  await page.goto(base);
  await page.waitForFunction(() => window.fio);
  const goal = await page.textContent('#goal');
  check((await page.isVisible('#goal')) && goal.startsWith('Ligue cada par'), `jogador novo vê o objetivo: "${goal}"`);
  await page.screenshot({ path: path.join(CHECKS, 'melhoria-objetivo.png') });
  const [first] = await solutionPaths(page);
  await drawWithMouse(page, first, 2);
  check(await page.isHidden('#goal'), 'o objetivo some depois de ligar o 1º par');
  await context.close();
}

(async () => {
  fs.mkdirSync(CHECKS, { recursive: true });
  const server = await serve();
  const base = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  const { check, passed } = checklist();
  try {
    await goalLine(browser, base, check);
    await desktop(browser, base, check);
    await phone(browser, base, check);
  } finally {
    await browser.close();
    server.close();
  }
  process.exit(passed() ? 0 : 1);
})();
