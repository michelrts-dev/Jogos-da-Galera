// Verificação antes de publicar (PUBLICAR.md §6), rodando sobre o build empacotado dist/itch.
// Uso: npm run check:publish   (empacota antes)
const { chromium } = require('playwright');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, CHECKS, serve, watchErrors, checklist } = require('./helpers.cjs');

const SAVE_KEY = 'porta-errada:v1';
const RIGHT = 2;
const solution = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'src/levels', `${String(id).padStart(2, '0')}.solution.json`))).runs;
const until = (target, fn, arg, timeout = 6000) => target.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);

async function open(browser, url, { storage, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, ...options });
  if (storage) await context.addInitScript(([k, v]) => localStorage.setItem(k, v), [SAVE_KEY, JSON.stringify(storage)]);
  const page = await context.newPage();
  const errors = watchErrors(page);
  if (url) {
    await page.goto(url);
    await page.waitForFunction(() => window.pe && pe.level);
  }
  return { page, errors, context };
}

// Canvas desenhado: várias cores diferentes numa amostra de pixels.
const canvasDrawn = (page) => page.evaluate(() => {
  const c = document.querySelector('canvas'), data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, colors = new Set();
  for (let i = 0; i < data.length; i += 4 * 97) colors.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
  return colors.size;
});

async function viewports(browser, base, check) {
  // Desktop: o jogo abre direto na fase 1 e anda com o teclado.
  {
    const { page, errors, context } = await open(browser, base);
    await page.waitForTimeout(300); // primeiro quadro pintado
    check((await canvasDrawn(page)) >= 4, 'desktop: canvas desenhado');
    const x0 = await page.evaluate(() => pe.x);
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(500);
    await page.keyboard.up('ArrowRight');
    check(await page.evaluate((x) => pe.x > x, x0), 'desktop: abre jogando, e a seta move o jogador');
    await page.screenshot({ path: path.join(CHECKS, 'm3-itch-desktop.png') });
    check(errors.length === 0, `desktop: sem erro no console${errors.length ? `: ${errors.join(' | ')}` : ''}`);
    await context.close();
  }
  // Celular deitado: primeiro toque mostra os botões, que movem o jogador.
  {
    const { page, errors, context } = await open(browser, base, { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
    await page.touchscreen.tap(422, 195);
    const x0 = await page.evaluate(() => pe.x);
    await page.locator('#t-right').dispatchEvent('pointerdown', { pointerType: 'touch', pointerId: 3, isPrimary: true });
    await page.waitForTimeout(500);
    await page.locator('#t-right').dispatchEvent('pointerup', { pointerType: 'touch', pointerId: 3 });
    check((await canvasDrawn(page)) >= 4 && (await page.evaluate((x) => pe.x > x, x0)), 'celular deitado: canvas desenhado e o toque move o jogador');
    await page.screenshot({ path: path.join(CHECKS, 'm3-itch-celular.png') });
    check(errors.length === 0, `celular: sem erro no console${errors.length ? `: ${errors.join(' | ')}` : ''}`);
    await context.close();
  }
  // Celular em pé (390x844): pede para girar, como o brief manda.
  {
    const { page, context } = await open(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    check(await page.isVisible('#rotate'), 'celular em pé: aviso para girar o celular');
    await context.close();
  }
  // Botões recompensados sem falar em anúncio no build (o portal não tem anúncio).
  {
    const { page, context } = await open(browser, base, { storage: { level: 14, unlocked: 14 } });
    const text = await page.textContent('#checkpoint');
    check(!/\(ad\)|anúncio/i.test(text), `build: checkpoint sem falar em anúncio ("${text}")`);
    await page.click('#checkpoint');
    check(await until(page, () => document.querySelector('#checkpoint').hidden) && !(await page.$('dialog.fake-ad')), 'build: checkpoint sai na hora, sem diálogo de anúncio');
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
  await frame.waitForFunction(() => window.pe && pe.level === 1);
  await frame.evaluate((runs) => pe.autoplay(runs), solution(1));
  check(await until(frame, () => pe.level === 2), 'iframe sem armazenamento: a fase 1 vence e a 2 carrega');
  await frame.click('#menu-btn');
  await frame.click('#menu .share');
  const manual = await until(frame, () => document.querySelector('#manual').open);
  check(manual && (await frame.inputValue('#manual textarea')).includes('🚪'), 'iframe sem permissões: compartilhar cai na caixa de texto para copiar');
  await page.screenshot({ path: path.join(CHECKS, 'm3-iframe-compartilhar.png') });
  check(errors.length === 0, `iframe: sem erro no console${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await context.close();

  const { page: opaque, context: c2 } = await open(browser, null);
  await opaque.goto(`${hostUrl}/sandbox`);
  const f2 = opaque.frames().find((f) => f.url().startsWith(base));
  const boots = await until(f2, () => window.pe, null, 4000);
  console.log(`info    iframe com sandbox="allow-scripts" (sem allow-same-origin): o jogo ${boots ? 'abre' : 'NÃO abre'}`);
  await c2.close();
  host.close();
}

// Pior momento: explosão com tremor numa fase com duas pegadinhas (14: teto + chão), CPU 4x mais lenta.
// Mede o trabalho do jogo em cada quadro (atualizar e desenhar). O intervalo entre quadros fica só como
// informação: ele nunca cai abaixo do ritmo da tela (16,67 ms), então um soluço da máquina de teste já o reprova.
async function performance(browser, base, check) {
  const { page, context } = await open(browser, null, { storage: { level: 13, unlocked: 13, muted: true } });
  await page.addInitScript(() => {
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
  await page.waitForFunction(() => window.pe && pe.level === 14);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.waitForTimeout(1000);
  await page.evaluate((r) => pe.autoplay([[r, 600]]), RIGHT);
  const died = await until(page, () => pe.status === 'dead', null, 15000);
  await page.evaluate(() => { window.work.length = 0; window.gaps.length = 0; });
  await page.waitForTimeout(1000); // partículas, tremor, legenda e reinício
  const { work, gaps } = await page.evaluate(() => ({ work: window.work.slice(), gaps: window.gaps.slice() }));
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  console.log(`info    intervalo entre quadros no mesmo trecho: média ${avg(gaps).toFixed(1)} ms (o ritmo da tela é 16,7)`);
  check(died && avg(work) <= 16.7, `desempenho, CPU 4x mais lenta, explosão com tremor na fase 14: trabalho médio de ${avg(work).toFixed(1)} ms por quadro (pior ${Math.max(...work).toFixed(1)} ms, ${work.length} quadros)`);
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
