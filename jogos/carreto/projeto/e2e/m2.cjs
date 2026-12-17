// Teste do M2: ajudas, móvel caindo no trajeto, compartilhar, recorde, modo livre, intersticial. Uso: npm run e2e
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, CHECKS, serve, watchErrors, checklist } = require('./helpers.cjs');
const { fridgeScene, seedRandom, loadScene } = require('./stage.cjs');

const frame = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const shot = async (page, name) => { await frame(page); await page.screenshot({ path: path.join(CHECKS, name) }); };
// Responde o diálogo de anúncio simulado ('yes' assiste, 'no' cancela).
const answerAd = async (page, value) => { await page.waitForSelector('dialog.fake-ad[open]'); await page.click(`dialog.fake-ad button[value="${value}"]`); };
// Solta um móvel na posição exata e avança a física até ele assentar.
async function place(page, [x, q]) {
  await page.evaluate(([x, q]) => cm.aim(x, q), [x, q]);
  await page.keyboard.press('Space');
  await page.evaluate(() => { while (cm.phase === 'settle') cm.advance(1); });
}

(async () => {
  fs.mkdirSync(CHECKS, { recursive: true });
  const server = await serve();
  const base = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  const { check, passed } = checklist();
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'pt-BR', permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await context.newPage();
    const errors = watchErrors(page);
    const debug = [];
    page.on('console', (m) => m.type() === 'debug' && debug.push(m.text()));
    await page.goto(base);
    await page.waitForFunction(() => window.cm && cm.phase === 'aim');
    await page.evaluate(() => cm.manual()); // daqui em diante a física só anda quando o teste manda

    // Prévia: cancelar o anúncio não dá nada; assistir mostra os próximos 3.
    await page.click('#preview');
    await answerAd(page, 'no');
    check(await page.isHidden('#next3'), 'prévia: cancelar o anúncio não mostra os próximos');
    await page.click('#preview');
    await answerAd(page, 'yes');
    await page.waitForSelector('#next3:not([hidden])');
    const next3 = await page.textContent('#next3');
    check(await page.isVisible('#next3') && next3.split(' ').length === 3 && (await page.isHidden('#preview')), `prévia: assistir mostra os próximos 3 (${next3}) e o botão some`);

    // Rodada do dia com jogadas fixas. O resultado exato muda com o dia (a física diverge do Node na
    // 16ª casa decimal e os quebra-molas ampliam isso), então aqui só vale o que é certo em qualquer dia.
    const plays = [[-1.5, 0], [0, 0], [1.5, 0], [-0.5, 1], [0.5, 1], [0, 0]];
    for (const p of plays) await place(page, p);
    check(await page.evaluate((n) => cm.next === n, plays.length), `${plays.length} móveis carregados`);
    await page.click('#go');
    check(await page.evaluate(() => cm.phase === 'trip'), '"Partiu!" começa o trajeto');
    await page.evaluate(() => { while (cm.phase === 'trip') cm.advance(1); });
    check(await page.isVisible('#score'), 'pontuação no fim do trajeto');
    await shot(page, 'm2-pontuacao.png');

    const result = await page.evaluate(() => cm.result);
    const countdown = await page.textContent('#countdown');
    check((await page.isVisible('#countdown')) && /^Próximo carreto em \d\d:\d\d:\d\d$/.test(countdown), `rodada do dia: contagem para o próximo ("${countdown}")`);
    const best = await page.textContent('#best');
    check(best === `Recorde: ${result.points} pts`, `recorde mostrado: "${best}"`);

    // Compartilhar: primeira linha do brief, emojis do que chegou e o móvel mais valioso que caiu (ou "não caiu nada").
    await page.click('#share');
    await page.waitForSelector('#toast:not([hidden]), #manual[open]');
    const text = (await page.isVisible('#manual')) ? await page.inputValue('#manual textarea') : await page.evaluate(() => navigator.clipboard.readText());
    console.log(`        texto:\n${text.replace(/^/gm, '        | ')}`);
    const lines = text.split('\n');
    check(/^🛻 Carreto #\d+: cheguei com \d+ de 20 móveis \(\d+ pts\)$/.test(lines[0]) && (result.fallen.length ? /ficou na rua$/ : /não caiu nada!$/).test(lines[1]), 'texto de compartilhar no formato do brief');

    // Queda no trajeto, na cena fixa da geladeira (modo livre com semente: não depende da data).
    {
      const scene = await fridgeScene();
      const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'pt-BR' });
      await seedRandom(ctx2, scene.seed);
      const p2 = await ctx2.newPage();
      await p2.goto(base);
      await loadScene(p2, scene);
      await p2.click('#go');
      const n = scene.plays.length;
      const [left, frames] = await p2.evaluate((n) => { let f = 0; while (cm.phase === 'trip' && cm.onBed === n) { cm.advance(1); f++; } return [cm.onBed, f]; }, n);
      check(left === n - 1, `um móvel sai da caçamba no trajeto (${n} carregados)`);
      const counter = await p2.textContent('#left');
      check(counter === `🛻 ${n - 1} na caçamba`, `contador desce para "${counter}"`);
      await p2.evaluate(() => cm.advance(12)); // meio do zoom
      await shot(p2, 'm2-caiu-no-quebra-molas.png');
      await p2.evaluate(() => cm.advance(30));
      await shot(p2, 'm2-caiu-depois.png');
      await p2.evaluate(() => { while (cm.phase === 'trip') cm.advance(1); });
      // Até a 1ª queda os dois batem (é o clipe do vídeo); depois disso a diferença de arredondamento cresce.
      check(Math.abs(frames - 1 - scene.fallFrame) <= 5, `a geladeira cai no mesmo quadro que o Node previu (${frames - 1} no navegador, ${scene.fallFrame} no Node)`);
      await ctx2.close();
    }

    // Recorde sobrevive a recarregar a página; rodada do dia não tem intersticial.
    await page.click('#again');
    check(!debug.some((d) => d.includes('between_runs')), 'rodada do dia: sem intersticial ao jogar de novo');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('carreto:v1')));
    check(Object.values(saved.best).includes(result.points), 'recorde salvo no localStorage');

    // Som: botão alterna e fica salvo.
    await page.click('#mute');
    check(await page.evaluate(() => JSON.parse(localStorage.getItem('carreto:v1')).muted === true && document.querySelector('#mute').getAttribute('aria-label') === 'Ligar som'), 'botão de som desliga e salva');

    // Modo livre a partir da 3ª sessão: corda e intersticial entre rodadas.
    await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('carreto:v1')); s.sessions = 2; localStorage.setItem('carreto:v1', JSON.stringify(s)); });
    await page.reload();
    await page.waitForFunction(() => window.cm && cm.phase === 'aim');
    await page.evaluate(() => cm.manual());
    debug.length = 0;
    const finishFree = async () => {
      await place(page, [0, 0]);
      await place(page, [1, 0]);
      await page.click('#go');
      await page.evaluate(() => { while (cm.phase === 'trip') cm.advance(1); });
    };
    await place(page, [0, 0]);
    await page.click('#go');
    await page.evaluate(() => { while (cm.phase === 'trip') cm.advance(1); });
    await page.click('#switch');
    check(await page.evaluate(() => cm.mode === 'free') && (await page.textContent('#title')) === 'Modo livre', 'troca para o modo livre');
    await place(page, [-1, 0]);
    await place(page, [1, 0]);
    await place(page, [0, 0]);
    await page.click('#rope');
    await answerAd(page, 'yes');
    await page.waitForSelector('#rope[hidden]', { state: 'attached' });
    check(await page.evaluate(() => cm.ropes === 6) && (await page.isHidden('#rope')), 'corda amarra os 3 mais altos (6 cordas) e o botão some');
    await shot(page, 'm2-corda.png');
    await page.click('#go');
    await page.evaluate(() => { while (cm.phase === 'trip') cm.advance(1); });
    check((await page.isHidden('#share')) && (await page.isHidden('#countdown')), 'modo livre não tem compartilhar nem contagem');
    const interstitials = [];
    for (let run = 1; run <= 3; run++) {
      await page.click('#again');
      interstitials.push(debug.filter((d) => d.includes('[interstitial]')).length);
      await finishFree();
    }
    check(interstitials.join() === '0,0,1', `intersticial só a partir da 3ª rodada livre da sessão (contagem ${interstitials.join(', ')})`);
    check(errors.length === 0, `sem erro no console${errors.length ? `: ${errors.join(' | ')}` : ''}`);

    // Meia-noite com a pontuação do dia aberta: a página recarrega no carreto seguinte.
    {
      const ctx3 = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
      const p3 = await ctx3.newPage();
      await p3.clock.install({ time: new Date('2026-12-20T23:59:57-03:00') });
      await p3.goto(base);
      await p3.waitForFunction(() => window.cm && cm.phase === 'aim', null, { polling: 100 });
      const before = await p3.textContent('#title');
      await p3.evaluate(() => { cm.manual(); cm.aim(0, 0); });
      await p3.keyboard.press('Space');
      await p3.evaluate(() => { while (cm.phase === 'settle') cm.advance(1); });
      await p3.click('#go');
      await p3.evaluate(() => { while (cm.phase === 'trip') cm.advance(1); });
      await p3.clock.runFor(4000);
      await p3.waitForFunction((t) => window.cm && document.querySelector('#title').textContent !== t, before, { polling: 100, timeout: 10000 }).catch(() => {});
      const after = await p3.textContent('#title');
      check(before === 'Carreto #6' && after === 'Carreto #7', `meia-noite com a pontuação aberta: abre o carreto seguinte (${before} → ${after})`);
      await ctx3.close();
    }

    // Celular em pé, com a prévia aberta.
    const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'pt-BR' })).newPage();
    await phone.goto(base);
    await phone.waitForFunction(() => window.cm && cm.phase === 'aim');
    await phone.tap('#preview');
    await answerAd(phone, 'yes');
    await phone.waitForSelector('#next3:not([hidden])');
    await shot(phone, 'm2-celular.png');

    // Arrastar com o dedo (toque de verdade, pelo protocolo do Chrome): o móvel fica 80 px acima do dedo.
    const cdp = await phone.context().newCDPSession(phone);
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const dropBottom = await phone.evaluate(() => cm.heldBottom);
    const [bx] = await phone.evaluate(() => cm.toScreen(0, 0));
    await touch('touchStart', bx, 300);
    for (let i = 1; i <= 5; i++) await touch('touchMove', bx + i * 8, 300);
    await frame(phone);
    const lifted = await phone.evaluate(() => cm.heldBottom);
    check(Math.abs(lifted - (300 - 80)) < 2, `dedo: o móvel fica 80 px acima do dedo (pé do móvel em y=${lifted.toFixed(0)}, dedo em 300)`);
    await shot(phone, 'm2-celular-dedo.png');
    for (let i = 1; i <= 5; i++) await touch('touchMove', bx + 40, 300 + i * 80);
    await frame(phone); // o navegador entrega o último movimento de toque no quadro seguinte
    const low = await phone.evaluate(() => cm.heldBottom);
    check(Math.abs(low - dropBottom) < 2, 'dedo lá embaixo: o móvel fica na altura de soltar, sem afundar na pilha');
    await touch('touchEnd');
    check(await phone.waitForFunction(() => cm.next === 1, null, { timeout: 5000 }).then(() => true, () => false), 'soltar o dedo larga o móvel');
  } finally {
    await browser.close();
    server.close();
  }
  process.exit(passed() ? 0 : 1);
})();
