// Capas e vídeos de prévia dos portais, gerados do próprio jogo. Uso: npm run media (empacota antes)
// Tamanhos conferidos nas páginas oficiais em 15/12/2026:
//   itch.io: capa 630x500 (proporção 315:250).
//   CrazyGames: capas 1920x1080, 800x1200 e 800x800, só com o título; vídeos de 15 a 20 s, sem som,
//   1080p em paisagem (16:9) e em retrato (2:3), começando pela capa parada.
//   Newgrounds: a página oficial não diz; os fóruns falam em 16:9, 1920x1080 (conferir no formulário).
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, serve, solutionPaths } = require('../e2e/helpers.cjs');

const OUT = path.join(ROOT, 'dist', 'media');
const TITLE = 'Thread Link';
const COVERS = {
  'itch-capa-630x500.png': [630, 500],
  'newgrounds-miniatura-1920x1080.png': [1920, 1080],
  'crazygames-paisagem-1920x1080.png': [1920, 1080],
  'crazygames-retrato-800x1200.png': [800, 1200],
  'crazygames-quadrada-800x800.png': [800, 800],
};
const VIDEOS = { 'crazygames-video-paisagem-1920x1080.mp4': [1920, 1080], 'crazygames-video-retrato-1080x1620.mp4': [1080, 1620] };

// Progresso inicial: modo livre no nível escolhido (aberto pelo menu depois de carregar).
const storage = (level) => JSON.stringify({ sessions: 5, free: { level }, muted: true });

async function openGame(browser, base, viewport, level, scale = 1) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: scale, recordVideo: scale === 1 && viewport.record ? { dir: viewport.record, size: { width: viewport.width, height: viewport.height } } : undefined });
  await context.addInitScript((s) => localStorage.setItem('fio:v1', s), storage(level));
  const page = await context.newPage();
  await page.goto(base);
  await page.waitForFunction(() => window.fio);
  await page.click('#menu-btn');
  await page.click('#menu [data-go=free]');
  return { context, page };
}

// Arrasta um caminho célula por célula, no ritmo de quem joga.
async function drawPaced(page, p, msPerCell) {
  const pts = await page.evaluate((cells) => cells.map(fio.center), p);
  await page.mouse.move(pts[0].x, pts[0].y);
  await page.mouse.down();
  for (const pt of pts.slice(1)) {
    await page.mouse.move(pt.x, pt.y, { steps: 3 });
    if (msPerCell) await page.waitForTimeout(msPerCell);
  }
  await page.mouse.up();
}

// Tabuleiro 7x7 resolvido, recortado sem a interface em volta.
async function boardArt(browser, base) {
  const { context, page } = await openGame(browser, base, { width: 900, height: 900 }, 6, 2);
  for (const p of await solutionPaths(page)) await drawPaced(page, p, 0);
  await page.waitForTimeout(2500);
  await page.addStyleTag({ content: 'header, #bar, #result { display: none !important; }' });
  const clip = await page.evaluate(() => {
    const a = fio.center(0), b = fio.center(fio.n * fio.n - 1), half = (b.x - a.x) / (fio.n - 1) / 2;
    return { x: a.x - half, y: a.y - half, width: b.x - a.x + 2 * half, height: b.y - a.y + 2 * half };
  });
  const png = await page.screenshot({ clip });
  await context.close();
  return `data:image/png;base64,${png.toString('base64')}`;
}

// Capa: base de corte verde, tecido inclinado com sombra e o título com um fio pespontado embaixo.
async function cover(browser, art, w, h, file) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.setContent(`<body style="margin:0"><canvas width="${w}" height="${h}"></canvas><img src="${art}"></body>`);
  await page.evaluate(async ({ w, h, title }) => {
    await document.fonts.load('900 100px "Inter Display"');
    const img = document.querySelector('img');
    await img.decode();
    const g = document.querySelector('canvas').getContext('2d');
    const wide = w / h > 1.5, grid = Math.round(Math.min(w, h) / 26);
    g.fillStyle = '#1f4d43';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i * grid <= Math.max(w, h); i++) {
      g.strokeStyle = i % 5 ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.12)';
      g.lineWidth = Math.max(1, grid / 24);
      g.beginPath();
      g.moveTo(i * grid, 0); g.lineTo(i * grid, h);
      g.moveTo(0, i * grid); g.lineTo(w, i * grid);
      g.stroke();
    }
    const side = wide ? h * 0.72 : Math.min(w * 0.8, h * 0.6);
    const [bx, by] = wide ? [w * 0.7, h * 0.53] : [w / 2, h * (h > w * 1.2 ? 0.64 : 0.62)];
    // Borda esquerda do tecido inclinado: o título em paisagem tem que caber antes dela.
    const boardLeft = bx - (side / 2) * (Math.cos(0.1) + Math.sin(0.1));
    g.save();
    g.translate(bx, by);
    g.rotate(-0.1);
    g.shadowColor = 'rgba(0,0,0,0.45)';
    g.shadowBlur = side * 0.06;
    g.shadowOffsetY = side * 0.025;
    g.drawImage(img, -side / 2, -side / 2, side, side);
    g.restore();
    const [tx, ty] = wide ? [(w * 0.05 + boardLeft - w * 0.04) / 2, h * 0.47] : [w / 2, h * (h > w * 1.2 ? 0.17 : 0.15)];
    const room = wide ? boardLeft - w * 0.09 : w * 0.86;
    let size = wide ? h * 0.24 : Math.min(w * 0.22, h * 0.14);
    g.font = `900 ${size}px "Inter Display", sans-serif`;
    size *= Math.min(1, room / g.measureText(title).width);
    g.font = `900 ${size}px "Inter Display", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = 'rgba(0,0,0,0.35)';
    g.shadowBlur = size * 0.12;
    g.shadowOffsetY = size * 0.04;
    g.fillStyle = '#ffffff';
    g.fillText(title, tx, ty);
    g.shadowColor = 'transparent';
    const half = g.measureText(title).width / 2, y = ty + size * 0.62;
    g.lineCap = 'round';
    g.strokeStyle = '#e9b200';
    g.lineWidth = size * 0.11;
    g.beginPath(); g.moveTo(tx - half, y); g.lineTo(tx + half, y); g.stroke();
    g.setLineDash([size * 0.09, size * 0.08]);
    g.strokeStyle = 'rgba(255,255,255,0.8)';
    g.lineWidth = size * 0.03;
    g.stroke();
  }, { w, h, title: TITLE });
  await page.locator('canvas').screenshot({ path: file });
  await page.close();
}

// Vídeo: final de um puzzle com a vitória (o momento do clipe), depois um puzzle inteiro e outra vitória.
async function record(browser, base, w, h, coverFile, file) {
  const dir = fs.mkdtempSync(path.join(OUT, 'rec-'));
  const t0 = Date.now();
  const { context, page } = await openGame(browser, base, { width: w, height: h, record: dir }, 5);
  const first = await solutionPaths(page);
  for (const p of first.slice(0, -1)) await drawPaced(page, p, 0);
  const start = (Date.now() - t0) / 1000;
  await drawPaced(page, first.at(-1), 110);
  await page.waitForTimeout(2600);
  await page.click('#r-next');
  await page.waitForTimeout(500);
  for (const p of await solutionPaths(page)) await drawPaced(page, p, 120);
  await page.waitForTimeout(2600);
  const end = (Date.now() - t0) / 1000;
  await context.close();
  const webm = path.join(dir, fs.readdirSync(dir)[0]);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error',
    '-loop', '1', '-framerate', '30', '-t', '1.5', '-i', coverFile,
    '-ss', String(start), '-to', String(end), '-i', webm,
    '-filter_complex', `[0:v]scale=${w}:${h},setsar=1,fps=30,format=yuv420p[c];[1:v]scale=${w}:${h},setsar=1,fps=30,format=yuv420p[g];[c][g]concat=n=2:v=1:a=0[v]`,
    '-map', '[v]', '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-movflags', '+faststart', '-t', '20', file]);
  fs.rmSync(dir, { recursive: true, force: true });
  return Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString());
}

(async () => {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const server = await serve();
  const base = `http://localhost:${server.address().port}/dist/itch/`;
  const browser = await chromium.launch();
  let ok = true;
  try {
    const art = await boardArt(browser, base);
    for (const [name, [w, h]] of Object.entries(COVERS)) {
      await cover(browser, art, w, h, path.join(OUT, name));
      console.log(`ok  ${name}`);
    }
    for (const [name, [w, h]] of Object.entries(VIDEOS)) {
      const coverFile = path.join(OUT, `capa-do-video-${w}x${h}.png`);
      await cover(browser, art, w, h, coverFile);
      const seconds = await record(browser, base, w, h, coverFile, path.join(OUT, name));
      const mb = fs.statSync(path.join(OUT, name)).size / 1e6;
      const fine = seconds >= 15 && seconds <= 20 && mb <= 50;
      ok &&= fine;
      console.log(`${fine ? 'ok ' : 'ERRO'} ${name}: ${seconds.toFixed(1)} s, ${mb.toFixed(1)} MB${fine ? '' : ' (precisa ter de 15 a 20 s e até 50 MB)'}`);
      fs.rmSync(coverFile);
    }
  } finally {
    await browser.close();
    server.close();
  }
  process.exit(ok ? 0 : 1);
})();
