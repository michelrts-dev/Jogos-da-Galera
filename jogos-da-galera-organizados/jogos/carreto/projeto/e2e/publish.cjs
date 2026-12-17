// Verificação antes de publicar (PUBLICAR.md §6), rodando sobre o build empacotado dist/itch.
// Uso: npm run check:publish   (empacota antes)
const { chromium } = require('playwright');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, CHECKS, serve, watchErrors, checklist } = require('./helpers.cjs');
const { place } = require('./stage.cjs');

const until = (target, fn, arg, timeout = 6000) => target.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);

async function open(browser, url, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'pt-BR', ...options });
  const page = await context.newPage();
  const errors = watchErrors(page);
  if (url) {
    await page.goto(url);
    await page.waitForFunction(() => window.cm && cm.phase === 'aim');
  }
  return { page, errors, context };
}

// Canvas desenhado: várias cores diferentes numa amostra de pixels.
const canvasDrawn = (page) => page.evaluate(() => {
  const c = document.querySelector('canvas'), data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, colors = new Set();
  for (let i = 0; i < data.length; i += 4 * 97) colors.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
  return colors.size;
});

// Termina a rodada do dia num instante: um móvel e "Partiu!".
async function quickRound(target) {
  await target.evaluate(() => cm.manual());
  await target.evaluate(() => cm.aim(0, 0));
  await target.press('canvas', 'Space');
  await target.evaluate(() => { while (cm.phase === 'settle') cm.advance(1); });
  await target.click('#go');
  await target.evaluate(() => { while (cm.phase === 'trip') cm.advance(1); });
}

async function viewports(browser, base, check) {
  // Desktop: abre já na carga; arrastar e soltar larga o móvel.
  {
    const { page, errors, context } = await open(browser, base);
    await page.waitForTimeout(300); // primeiro quadro pintado
    check((await canvasDrawn(page)) >= 4, 'desktop: canvas desenhado');
    const [sx, sy] = await page.evaluate(() => cm.toScreen(1, 3));
    await page.mouse.move(sx - 60, sy);
    await page.mouse.down();
    await page.mouse.move(sx, sy, { steps: 5 });
    await page.mouse.up();
    check(await until(page, () => cm.next === 1 && cm.phase === 'aim'), 'desktop: abre jogando, e arrastar e soltar larga o móvel');
    await page.screenshot({ path: path.join(CHECKS, 'm3-itch-desktop.png') });
    check(errors.length === 0, `desktop: sem erro no console${errors.length ? `: ${errors.join(' | ')}` : ''}`);
    await context.close();
  }
  // Celular em pé: toque gira, arrastar com o dedo larga.
  {
    const { page, errors, context } = await open(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const [sx, sy] = await page.evaluate(() => cm.toScreen(0, 3));
    await page.touchscreen.tap(sx, sy);
    check((await canvasDrawn(page)) >= 4 && (await until(page, () => cm.held.q === 1)), 'celular em pé: canvas desenhado e o toque gira o móvel');
    await page.screenshot({ path: path.join(CHECKS, 'm3-itch-celular.png') });
    check(errors.length === 0, `celular: sem erro no console${errors.length ? `: ${errors.join(' | ')}` : ''}`);
    await context.close();
  }
  // Ajudas sem falar em anúncio no build (o portal não tem anúncio) e sem diálogo.
  {
    const { page, context } = await open(browser, base);
    const texts = await page.evaluate(() => [...document.querySelectorAll('#rope, #preview')].map((b) => b.textContent));
    check(!texts.some((t) => /\(ad\)|anúncio/i.test(t)), `build: corda e prévia sem falar em anúncio (${texts.join(', ')})`);
    await page.click('#preview');
    check(await until(page, () => !document.querySelector('#next3').hidden) && !(await page.$('dialog.fake-ad')), 'build: prévia sai na hora, sem diálogo de anúncio');
    await context.close();
  }
}

// "Portal" falso: outro servidor local (outra origem) que embute o jogo num iframe.
function portal(base) {
  const server = http.createServer((req, res) => {
    const sandbox = req.url.startsWith('/sandbox') ? ' sandbox="allow-scripts"' : '';
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(`<body style="margin:0"><iframe${sandbox} src="${base}" style="border:0;width:1280px;height:720px"></iframe></body>`);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function iframe(browser, base, check) {
  const host = await portal(base), hostUrl = `http://127.0.0.1:${host.address().port}`;
  const { page, errors, context } = await open(browser, null);
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('bloqueado no teste', 'SecurityError'); } });
  });
  await page.goto(`${hostUrl}/`);
  const frame = page.frames().find((f) => f.url().startsWith(base));
  await frame.waitForFunction(() => window.cm && cm.phase === 'aim');
  await quickRound(frame);
  check(await frame.isVisible('#score'), 'iframe sem armazenamento: a rodada termina e mostra a pontuação');
  await frame.click('#share');
  const manual = await until(frame, () => document.querySelector('#manual').open);
  check(manual && (await frame.inputValue('#manual textarea')).includes('🛻'), 'iframe sem permissões: compartilhar cai na caixa de texto para copiar');
  await page.screenshot({ path: path.join(CHECKS, 'm3-iframe-compartilhar.png') });
  check(errors.length === 0, `iframe: sem erro no console${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await context.close();

  const { page: opaque, context: c2 } = await open(browser, null);
  await opaque.goto(`${hostUrl}/sandbox`);
  const f2 = opaque.frames().find((f) => f.url().startsWith(base));
  const boots = await until(f2, () => window.cm, null, 4000);
  console.log(`info    iframe com sandbox="allow-scripts" (sem allow-same-origin): o jogo ${boots ? 'abre' : 'NÃO abre'}`);
  await c2.close();
  host.close();
}

// Pior momento do brief: pilha cheia (os 20 móveis do robô) passando pelos quebra-molas, CPU 4x mais lenta.
// Mede o trabalho do jogo em cada quadro (física e desenho); o intervalo entre quadros fica só como informação,
// porque nunca cai abaixo do ritmo da tela (16,67 ms) e um soluço da máquina de teste já o reprovaria.
async function performance(browser, base, check) {
  const { botPlays } = await import(path.join(ROOT, 'src/sim/bot.js'));
  const { page, context } = await open(browser, null);
  await page.addInitScript(() => {
    localStorage.setItem('carreto:v1', JSON.stringify({ muted: true }));
    window.work = [];
    window.gaps = [];
    const raf = window.requestAnimationFrame.bind(window);
    let last = 0;
    window.requestAnimationFrame = (cb) => raf((now) => {
      if (last) window.gaps.push(now - last);
      last = now;
      const t0 = performance.now();
      cb(now);
      window.work.push(performance.now() - t0);
    });
  });
  await page.goto(base);
  await page.waitForFunction(() => window.cm && cm.phase === 'aim');
  await page.evaluate(() => cm.manual());
  const plays = botPlays(await page.evaluate(() => cm.order));
  for (const p of plays.slice(0, -1)) await place(page, p);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.waitForTimeout(500);
  // Último móvel em tempo real: ao assentar, o trajeto começa sozinho.
  await page.evaluate(([x, q]) => { cm.aim(x, q); cm.manual(false); }, plays.at(-1));
  await page.press('canvas', 'Space');
  await page.waitForFunction(() => cm.phase === 'trip', null, { timeout: 15000 });
  const loaded = await page.evaluate(() => cm.onBed);
  await page.evaluate(() => { window.work.length = 0; window.gaps.length = 0; });
  const done = await until(page, () => cm.phase === 'score', null, 40000);
  const { work, gaps } = await page.evaluate(() => ({ work: window.work.slice(), gaps: window.gaps.slice() }));
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await page.screenshot({ path: path.join(CHECKS, 'm3-pilha-cheia.png') });
  const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  console.log(`info    intervalo entre quadros no trajeto: média ${avg(gaps).toFixed(1)} ms (o ritmo da tela é 16,7)`);
  check(done && loaded >= 15 && avg(work) <= 16.7, `desempenho, CPU 4x mais lenta, ${loaded} móveis no trajeto inteiro (3 quebra-molas): trabalho médio de ${avg(work).toFixed(1)} ms por quadro (pior ${Math.max(...work).toFixed(1)} ms, ${work.length} quadros)`);
  await context.close();
}

(async () => {
  fs.mkdirSync(CHECKS, { recursive: true });
  const server = await serve();
  const base = `http://localhost:${server.address().port}/dist/itch/`;
  const browser = await chromium.launch();
  const { check, passed } = checklist();
  try {
    await viewports(browser, base, check);
    await iframe(browser, base, check);
    await performance(browser, base, check);
  } finally {
    await browser.close();
    server.close();
  }
  console.log(passed() ? '\nverificação de publicação: tudo ok' : '\nverificação de publicação: FALHOU');
  process.exit(passed() ? 0 : 1);
})();
