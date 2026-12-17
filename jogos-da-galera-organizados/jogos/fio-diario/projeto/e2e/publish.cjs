// Verificação antes de publicar (PUBLICAR.md §6), rodando sobre o build empacotado dist/itch.
// Uso: npm run check:publish   (empacota antes)
const { chromium } = require('playwright');
const http = require('node:http');
const path = require('node:path');
const { ROOT, CHECKS, serve, solutionPaths, drawWithMouse, watchErrors, checklist } = require('./helpers.cjs');

const until = (target, fn) => target.waitForFunction(fn, null, { timeout: 4000 }).then(() => true, () => false);

async function open(browser, options = {}) {
  const page = await (await browser.newContext(options)).newPage();
  return { page, errors: watchErrors(page) };
}

// Canvas desenhado: muitas cores diferentes numa amostra de pixels.
const canvasDrawn = (page) => page.evaluate(() => {
  const c = document.querySelector('#board'), g = c.getContext('2d');
  const data = g.getImageData(0, 0, c.width, c.height).data, colors = new Set();
  for (let i = 0; i < data.length; i += 4 * 97) colors.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
  return colors.size;
});

const anyComplete = () => fio.paths.some((p, c) => p.length > 1 && fio.pairs[c].includes(p.at(-1)) && p[0] !== p.at(-1));

async function viewports(browser, base, check) {
  for (const [name, viewport] of [['desktop', { width: 1280, height: 720 }], ['celular', { width: 390, height: 844 }]]) {
    const { page, errors } = await open(browser, { viewport });
    await page.goto(base);
    await page.waitForFunction(() => window.fio);
    await page.waitForTimeout(300);
    check((await canvasDrawn(page)) > 20, `${name}: canvas desenhado`);
    const dot = await page.evaluate(() => fio.center(fio.pairs[0][0]));
    await page.mouse.click(dot.x, dot.y);
    check(await page.evaluate(() => fio.paths[0].length === 1), `${name}: um clique começa o jogo`);
    const hint = await page.textContent('#hint');
    check(!/\bad\b|anúncio/i.test(hint), `${name}: botão de dica sem falar em anúncio no build ("${hint}")`);
    await page.click('#hint');
    check((await until(page, anyComplete)) && !(await page.$('dialog.fake-ad')), `${name}: dica sai na hora, sem diálogo de anúncio`);
    await page.screenshot({ path: path.join(CHECKS, `m3-itch-${name}.png`) });
    check(errors.length === 0, `${name}: sem erro no console${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  }
}

// "Portal" falso: outro servidor local (outra origem) que embute o jogo num iframe.
// Precisa ser um servidor de verdade: página interceptada pelo Playwright conta como site público,
// e o Chromium bloqueia site público embutindo localhost.
function portal(base) {
  const server = http.createServer((req, res) => {
    const sandbox = req.url.startsWith('/sandbox') ? ' sandbox="allow-scripts"' : '';
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(`<body style="margin:0"><iframe${sandbox} src="${base}" style="border:0;width:1280px;height:720px"></iframe></body>`);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// Dentro de um iframe de outra origem, sem permissões, com localStorage bloqueado.
async function iframe(browser, base, check) {
  const host = await portal(base);
  const hostUrl = `http://127.0.0.1:${host.address().port}`;
  const { page, errors } = await open(browser, { viewport: { width: 1280, height: 720 } });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('bloqueado no teste', 'SecurityError'); } });
  });
  await page.goto(`${hostUrl}/`);
  const frame = page.frames().find((f) => f.url().startsWith(base));
  await frame.waitForFunction(() => window.fio);
  for (const p of await solutionPaths(frame)) await drawWithMouse(page, p, 2, frame);
  check(await until(frame, () => fio.solved()), 'iframe sem armazenamento: dá para jogar até o fim');
  await frame.locator('#result').waitFor();
  await frame.click('#share');
  const manual = await until(frame, () => document.querySelector('#manual').open);
  const text = manual ? await frame.inputValue('#manual textarea') : '';
  check(manual && text.includes('🧵'), 'iframe sem permissões: compartilhar cai na caixa de texto para copiar');
  await page.screenshot({ path: path.join(CHECKS, 'm3-iframe-compartilhar.png') });
  check(errors.length === 0, `iframe: sem erro no console${errors.length ? `: ${errors.join(' | ')}` : ''}`);

  // Informativo: iframe com sandbox sem allow-same-origin (origem opaca). Módulos ES precisariam de CORS.
  const { page: opaque } = await open(browser);
  await opaque.goto(`${hostUrl}/sandbox`);
  const f2 = opaque.frames().find((f) => f.url().startsWith(base));
  const boots = await until(f2, () => window.fio);
  console.log(`info    iframe com sandbox="allow-scripts" (sem allow-same-origin): o jogo ${boots ? 'abre' : 'NÃO abre'}`);
  host.close();
}

// Pior momento: vitória num 9x9 com 10 fios acendendo, CPU 4x mais lenta.
async function performance(browser, base, check) {
  const { page } = await open(browser, { viewport: { width: 1280, height: 720 } });
  // Primeiro domingo depois do lançamento: o dia do 9x9.
  const { LAUNCH_DATE } = await import(path.join(ROOT, 'src/config.js'));
  const { dailySize } = await import(path.join(ROOT, 'src/puzzle/generator.js'));
  const [y, m, d] = LAUNCH_DATE.split('-').map(Number);
  let n = 1;
  while (dailySize(n, LAUNCH_DATE) !== 9) n++;
  await page.clock.setFixedTime(new Date(y, m - 1, d + n - 1, 12));
  // Mede o trabalho do jogo em cada quadro (desenho e animação). O intervalo entre quadros fica só como
  // informação: ele nunca cai abaixo do ritmo da tela (16,67 ms), então um soluço da máquina de teste o reprovaria.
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
  await page.waitForFunction(() => window.fio);
  const paths = await solutionPaths(page);
  for (const p of paths.slice(0, -1)) await drawWithMouse(page, p, 1);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.waitForTimeout(500);
  await drawWithMouse(page, paths.at(-1), 1);
  await page.evaluate(() => { window.work.length = 0; window.gaps.length = 0; });
  await page.waitForTimeout(2000); // fios acendendo, pulo e painel entrando
  const { work, gaps } = await page.evaluate(() => ({ work: window.work.slice(), gaps: window.gaps.slice() }));
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  console.log(`info    intervalo entre quadros no mesmo trecho: média ${avg(gaps).toFixed(1)} ms (o ritmo da tela é 16,7)`);
  check(avg(work) <= 16.7, `desempenho, CPU 4x mais lenta, vitória no 9x9: trabalho médio de ${avg(work).toFixed(1)} ms por quadro (pior ${Math.max(...work).toFixed(1)} ms, ${work.length} quadros)`);
}

(async () => {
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
