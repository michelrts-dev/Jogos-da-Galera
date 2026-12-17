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

const OUT = path.join(ROOT, 'dist', 'media');
const TITLE = 'Wrong Door';
const COVERS = {
  'itch-capa-630x500.png': [630, 500],
  'newgrounds-miniatura-1920x1080.png': [1920, 1080],
  'crazygames-paisagem-1920x1080.png': [1920, 1080],
  'crazygames-retrato-800x1200.png': [800, 1200],
  'crazygames-quadrada-800x800.png': [800, 800],
};
const RIGHT = 2;
const solution = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'src/levels', `${String(id).padStart(2, '0')}.solution.json`))).runs;

// Capa desenhada com as peças do jogo: chão, espinhos, o quadradinho olhando para a porta, e o título.
// `scene: false` desenha só o fundo e o título (usado atrás do vídeo em retrato).
async function cover(browser, w, h, file, scene = true) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.setContent(`<body style="margin:0"><canvas width="${w}" height="${h}"></canvas></body>`);
  await page.evaluate(async ({ w, h, title, scene }) => {
    await document.fonts.load('900 100px "Inter Display"');
    const g = document.querySelector('canvas').getContext('2d');
    const wide = w / h > 1.5; // paisagem larga: cena menor, para o título ter espaço em cima
    g.fillStyle = '#1d2433';
    g.fillRect(0, 0, w, h);

    // Cena num quadro de 8 x 5 blocos.
    const s = wide ? h / 7.5 : Math.min(w / 8.6, h / 9);
    const x0 = (w - 8 * s) / 2, ground = h - 1.4 * s;
    if (scene) {
      g.fillStyle = '#3b4a66';
      g.fillRect(0, ground, w, h - ground);
      g.fillStyle = '#5a6d93';
      g.fillRect(0, ground, w, s * 0.18);
      // Espinhos brotando entre o jogador e a porta.
      g.fillStyle = '#ff5c5c';
      g.beginPath();
      for (let i = 0; i < 4; i++) {
        const sx = x0 + 3.2 * s + i * 0.5 * s;
        g.moveTo(sx, ground); g.lineTo(sx + 0.25 * s, ground - 0.62 * s); g.lineTo(sx + 0.5 * s, ground);
      }
      g.fill();
      // Porta (1 x 2 blocos) com brilho.
      const dx = x0 + 6 * s, dy = ground - 2 * s;
      g.shadowColor = 'rgba(255,176,0,0.55)';
      g.shadowBlur = s * 0.8;
      g.fillStyle = '#ffb000';
      g.fillRect(dx, dy, s, 2 * s);
      g.shadowBlur = 0;
      g.fillStyle = '#b87400';
      g.fillRect(dx + 0.2 * s, dy + 0.2 * s, 0.6 * s, 1.8 * s);
      g.fillStyle = '#ffb000';
      g.fillRect(dx + 0.6 * s, dy + 1.05 * s, 0.12 * s, 0.12 * s);
      // Jogador olhando para a porta.
      const px = x0 + 1.4 * s, size = 0.75 * s, py = ground - size;
      g.fillStyle = '#ffffff';
      g.fillRect(px, py, size, size);
      g.fillStyle = '#11151f';
      g.fillRect(px + 0.32 * size, py + 0.25 * size, 0.16 * size, 0.33 * size);
      g.fillRect(px + 0.65 * size, py + 0.25 * size, 0.16 * size, 0.33 * size);
    }

    // Título, com um sublinhado laranja da cor da porta.
    const [tx, ty] = [w / 2, h * (wide ? 0.2 : h > w * 1.2 ? 0.16 : 0.17)];
    const room = w * 0.86;
    let size = wide ? h * 0.2 : Math.min(w * 0.19, h * 0.13);
    g.font = `900 ${size}px "Inter Display", sans-serif`;
    size *= Math.min(1, room / g.measureText(title).width);
    g.font = `900 ${size}px "Inter Display", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = 'rgba(0,0,0,0.45)';
    g.shadowBlur = size * 0.12;
    g.shadowOffsetY = size * 0.05;
    g.fillStyle = '#ffffff';
    g.fillText(title, tx, ty);
    g.shadowColor = 'transparent';
    const half = g.measureText(title).width / 2;
    g.fillStyle = '#ffb000';
    g.fillRect(tx - half, ty + size * 0.58, half * 2, size * 0.1);
  }, { w, h, title: TITLE, scene });
  await page.locator('canvas').screenshot({ path: file });
  await page.close();
}

// Partida em tempo real com o piloto automático: porta falsa da 7 (morre), resolve a 7, gravidade da 8 (morre), resolve a 8.
async function record(browser, base) {
  const dir = fs.mkdtempSync(path.join(OUT, 'rec-'));
  const t0 = Date.now();
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, recordVideo: { dir, size: { width: 1920, height: 1080 } } });
  await context.addInitScript(() => localStorage.setItem('porta-errada:v1', JSON.stringify({ sessions: 1, level: 6, unlocked: 6, muted: true })));
  const page = await context.newPage();
  await page.goto(base);
  await page.waitForFunction(() => window.pe && pe.level === 7);
  await page.waitForTimeout(400);
  const start = (Date.now() - t0) / 1000 - 0.2;
  const runUntil = async (runs, fn) => {
    await page.evaluate((r) => pe.autoplay(r), runs);
    await page.waitForFunction(fn, null, { timeout: 20000 });
  };
  const marks = [];
  const mark = (label) => marks.push(`${label} ${((Date.now() - t0) / 1000 - start).toFixed(1)} s`);
  await runUntil([[RIGHT, 600]], () => pe.status === 'dead');
  mark('morreu na porta falsa');
  await page.waitForTimeout(600);
  await runUntil(solution(7), () => pe.level === 8);
  mark('fase 7 vencida');
  await page.waitForTimeout(200);
  await runUntil([[RIGHT, 600]], () => pe.status === 'dead');
  mark('gravidade matou');
  await page.waitForTimeout(600);
  await runUntil(solution(8), () => pe.level === 9);
  mark('fase 8 vencida');
  await page.waitForTimeout(300);
  const end = (Date.now() - t0) / 1000;
  console.log(`    partida: ${marks.join(', ')}; total ${(end - start).toFixed(1)} s (+1,5 s de capa)`);
  await context.close();
  return { webm: path.join(dir, fs.readdirSync(dir)[0]), start, end, dir };
}

const ffmpeg = (args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args]);
const duration = (file) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString());
const H264 = ['-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-movflags', '+faststart', '-t', '20'];

(async () => {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const server = await serve();
  const base = `http://localhost:${server.address().port}/dist/itch/`;
  const browser = await chromium.launch();
  let ok = true;
  try {
    for (const [name, [w, h]] of Object.entries(COVERS)) {
      await cover(browser, w, h, path.join(OUT, name));
      console.log(`ok  ${name}`);
    }
    const tmp = (n) => path.join(OUT, n);
    await cover(browser, 1920, 1080, tmp('capa-video-paisagem.png'));
    await cover(browser, 1080, 1620, tmp('capa-video-retrato.png'));
    await cover(browser, 1080, 1620, tmp('fundo-video-retrato.png'), false);
    const rec = await record(browser, base);
    const cut = ['-ss', String(rec.start), '-to', String(rec.end), '-i', rec.webm];

    // Paisagem: capa parada e depois a partida.
    const land = path.join(OUT, 'crazygames-video-paisagem-1920x1080.mp4');
    ffmpeg(['-loop', '1', '-framerate', '30', '-t', '1.5', '-i', tmp('capa-video-paisagem.png'), ...cut,
      '-filter_complex', '[0:v]scale=1920:1080,setsar=1,fps=30,format=yuv420p[c];[1:v]scale=1920:1080,setsar=1,fps=30,format=yuv420p[g];[c][g]concat=n=2:v=1:a=0[v]',
      '-map', '[v]', ...H264, land]);
    // Retrato: o jogo é deitado, então a partida fica no meio de um fundo com o título (o CrazyGames não aceita faixas pretas).
    const port = path.join(OUT, 'crazygames-video-retrato-1080x1620.mp4');
    ffmpeg(['-loop', '1', '-framerate', '30', '-t', '1.5', '-i', tmp('capa-video-retrato.png'), ...cut,
      '-loop', '1', '-framerate', '30', '-i', tmp('fundo-video-retrato.png'),
      '-filter_complex', '[0:v]scale=1080:1620,setsar=1,fps=30,format=yuv420p[c];[1:v]scale=1080:-2,fps=30[g];[2:v]scale=1080:1620,fps=30[b];[b][g]overlay=0:(H-h)/2+80:shortest=1,setsar=1,format=yuv420p[p];[c][p]concat=n=2:v=1:a=0[v]',
      '-map', '[v]', ...H264, port]);

    for (const file of [land, port]) {
      const seconds = duration(file), mb = fs.statSync(file).size / 1e6, fine = seconds >= 15 && seconds <= 20 && mb <= 50;
      ok &&= fine;
      console.log(`${fine ? 'ok ' : 'ERRO'} ${path.basename(file)}: ${seconds.toFixed(1)} s, ${mb.toFixed(1)} MB${fine ? '' : ' (precisa ter de 15 a 20 s e até 50 MB)'}`);
    }
    fs.rmSync(rec.dir, { recursive: true, force: true });
    for (const n of ['capa-video-paisagem.png', 'capa-video-retrato.png', 'fundo-video-retrato.png']) fs.rmSync(tmp(n));
  } finally {
    await browser.close();
    server.close();
  }
  process.exit(ok ? 0 : 1);
})();
