// Capas e vídeos de prévia dos portais. Uso: npm run media (empacota antes)
// Tamanhos conferidos nas páginas oficiais em 15/12/2026:
//   itch.io: capa 630x500 (proporção 315:250).
//   CrazyGames: capas 1920x1080, 800x1200 e 800x800, só com o título; vídeos de 15 a 20 s, sem som,
//   1080p em paisagem (16:9) e em retrato (2:3), começando pela capa parada, sem faixas pretas.
//   Newgrounds: a página oficial não diz; os fóruns falam em 16:9, 1920x1080 (conferir no formulário).
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, serve } = require('../e2e/helpers.cjs');
const { fridgeScene, seedRandom, loadScene } = require('../e2e/stage.cjs');

const OUT = path.join(ROOT, 'dist', 'media');
const TITLE = 'Impossible Move';
const COVERS = {
  'itch-capa-630x500.png': [630, 500],
  'newgrounds-miniatura-1920x1080.png': [1920, 1080],
  'crazygames-paisagem-1920x1080.png': [1920, 1080],
  'crazygames-retrato-800x1200.png': [800, 1200],
  'crazygames-quadrada-800x800.png': [800, 800],
};
// Capa: 16 quadros depois do 1º quebra-molas (3 s), quando a pilha sobe junta e a geladeira começa a tombar.
const COVER_FRAME = 3 * 60 + 16;
const SKIP = 90; // o vídeo pula o arranque da caminhonete (1,5 s) para o quebra-molas chegar logo

// Página do jogo com a cena do clipe carregada (geladeira no alto da pilha), sem som.
async function stagedPage(browser, scene, w, h, video) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, ...(video && { recordVideo: { dir: video, size: { width: w, height: h } } }) });
  await seedRandom(context, scene.seed);
  await context.addInitScript(() => localStorage.setItem('carreto:v1', JSON.stringify({ muted: true })));
  const page = await context.newPage();
  await page.goto(BASE);
  await loadScene(page, scene);
  return { page, context };
}

// Esconde os botões e põe o título em letra grossa no céu, acima da pilha.
const TITLE_CSS = (w, h) => {
  const size = Math.round(Math.min(w * (w > h ? 0.11 : 0.15), h * 0.13));
  return `#hud,#hint,#actions,#next3,#score,#toast{display:none!important}
    #cover-title{position:fixed;left:0;right:0;top:${Math.round(h * (w > h ? 0.06 : 0.08))}px;text-align:center;
      font:900 ${size}px "Inter Display",system-ui,sans-serif;line-height:1.02;color:#fff;letter-spacing:-0.01em;
      -webkit-text-stroke:${Math.max(2, Math.round(size / 18))}px #1d2a33;paint-order:stroke fill;
      text-shadow:0 ${Math.round(size / 14)}px 0 #1d2a33;padding:0 4%}`;
};
async function addTitle(page, w, h) {
  await page.addStyleTag({ content: TITLE_CSS(w, h) });
  await page.evaluate(async (title) => {
    await document.fonts.load('900 100px "Inter Display"');
    const el = document.createElement('div');
    el.id = 'cover-title';
    el.textContent = title;
    document.body.append(el);
  }, TITLE);
}

async function cover(browser, scene, w, h, file) {
  const { page, context } = await stagedPage(browser, scene, w, h);
  await page.click('#go');
  await page.evaluate((n) => cm.advance(n), COVER_FRAME);
  await addTitle(page, w, h);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.screenshot({ path: file });
  await context.close();
}

// Trajeto em tempo real a partir do arranque; termina 3,5 s depois da pontuação aparecer.
async function record(browser, scene, w, h) {
  const dir = fs.mkdtempSync(path.join(OUT, 'rec-'));
  const t0 = Date.now();
  const { page, context } = await stagedPage(browser, scene, w, h, dir);
  await page.click('#go');
  await page.evaluate((n) => cm.advance(n), SKIP);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const start = (Date.now() - t0) / 1000;
  await page.evaluate(() => cm.manual(false));
  const fell = await page.waitForFunction((n) => cm.onBed < n, scene.plays.length, { timeout: 20000 }).then(() => (Date.now() - t0) / 1000 - start);
  await page.waitForFunction(() => cm.phase === 'score', null, { timeout: 30000 });
  await page.waitForTimeout(3500);
  const end = (Date.now() - t0) / 1000;
  await context.close();
  console.log(`    ${w}x${h}: geladeira cai ${(fell + 1.5).toFixed(1)} s depois do começo do vídeo; partida de ${(end - start).toFixed(1)} s (+1,5 s de capa)`);
  return { webm: path.join(dir, fs.readdirSync(dir)[0]), start, end, dir };
}

const ffmpeg = (args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args]);
const duration = (file) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString());
const H264 = ['-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-movflags', '+faststart', '-t', '20'];

let BASE;
(async () => {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const server = await serve();
  BASE = `http://localhost:${server.address().port}/dist/itch/`;
  const browser = await chromium.launch();
  const scene = await fridgeScene();
  let ok = true;
  try {
    for (const [name, [w, h]] of Object.entries(COVERS)) {
      await cover(browser, scene, w, h, path.join(OUT, name));
      console.log(`ok  ${name}`);
    }
    // Capa parada e depois o trajeto, nos dois formatos (o jogo funciona deitado e em pé, então não há faixa).
    for (const [w, h, name] of [[1920, 1080, 'crazygames-video-paisagem-1920x1080.mp4'], [1080, 1620, 'crazygames-video-retrato-1080x1620.mp4']]) {
      const still = path.join(OUT, `capa-video-${w}x${h}.png`), file = path.join(OUT, name);
      await cover(browser, scene, w, h, still);
      const rec = await record(browser, scene, w, h);
      ffmpeg(['-loop', '1', '-framerate', '30', '-t', '1.5', '-i', still, '-ss', String(rec.start), '-to', String(rec.end), '-i', rec.webm,
        '-filter_complex', `[0:v]scale=${w}:${h},setsar=1,fps=30,format=yuv420p[c];[1:v]scale=${w}:${h},setsar=1,fps=30,format=yuv420p[g];[c][g]concat=n=2:v=1:a=0[v]`,
        '-map', '[v]', ...H264, file]);
      const seconds = duration(file), mb = fs.statSync(file).size / 1e6, fine = seconds >= 15 && seconds <= 20 && mb <= 50;
      ok &&= fine;
      console.log(`${fine ? 'ok ' : 'ERRO'} ${name}: ${seconds.toFixed(1)} s, ${mb.toFixed(1)} MB${fine ? '' : ' (precisa ter de 15 a 20 s e até 50 MB)'}`);
      fs.rmSync(rec.dir, { recursive: true, force: true });
      fs.rmSync(still);
    }
  } finally {
    await browser.close();
    server.close();
  }
  process.exit(ok ? 0 : 1);
})();
