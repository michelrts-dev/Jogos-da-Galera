// Teste do jogo no navegador (M1 e M2). Uso: npm run e2e
// O jogo roda em passo manual (pe.manual): o teclado muda as teclas e o teste avança quadro a quadro,
// então as soluções gravadas pelo robô batem exatamente.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, CHECKS, serve, watchErrors, checklist } = require('./helpers.cjs');

const LEFT = 1, RIGHT = 2, JUMP = 4;
const KEY = { [LEFT]: 'ArrowLeft', [RIGHT]: 'ArrowRight', [JUMP]: 'Space' };
const WIN_FRAMES = 18, RESTART_FRAMES = 12, LEVELS = 20;
const SAVE_KEY = 'porta-errada:v1';
const pad = (id) => String(id).padStart(2, '0');
const solution = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'src/levels', `${pad(id)}.solution.json`)));

// Toca uma solução pelo teclado: aperta e solta as teclas que mudam, depois avança os quadros daquele trecho.
async function playRuns(page, runs) {
  let held = 0;
  for (const [mask, count] of runs) {
    for (const bit of [LEFT, RIGHT, JUMP]) {
      if (mask & bit && !(held & bit)) await page.keyboard.down(KEY[bit]);
      if (!(mask & bit) && held & bit) await page.keyboard.up(KEY[bit]);
    }
    held = mask;
    await page.evaluate((n) => pe.advance(n), count);
  }
  for (const bit of [LEFT, RIGHT, JUMP]) if (held & bit) await page.keyboard.up(KEY[bit]);
}

// Morre segurando a direita (nas fases usadas aqui, isso sempre mata).
async function dieRunningRight(page) {
  await page.keyboard.down('ArrowRight');
  for (let i = 0; i < 600 && (await page.evaluate(() => pe.status)) === 'playing'; i += 10) await page.evaluate(() => pe.advance(10));
  await page.keyboard.up('ArrowRight');
}

// `storage` preenche o progresso salvo só na primeira carga (recarregar mantém o que o jogo salvou).
async function open(browser, url, { storage, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'], ...options });
  if (storage) await context.addInitScript(([k, v]) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem(k, v); sessionStorage.setItem('seeded', '1'); } }, [SAVE_KEY, JSON.stringify(storage)]);
  const page = await context.newPage();
  const errors = watchErrors(page);
  await page.goto(url);
  await page.waitForFunction(() => window.pe && pe.level);
  await page.evaluate(() => pe.manual());
  return { page, errors, context };
}
const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 3000 }).then(() => true, () => false);

(async () => {
  fs.mkdirSync(CHECKS, { recursive: true });
  const server = await serve();
  const base = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  const { check, passed } = checklist();
  const { replay, parseLevel } = await import(path.join(ROOT, 'src/sim/sim.js'));
  const errorsAll = [];
  try {
    // 1. As 20 fases pelo teclado, tela final e compartilhar.
    {
      const { page, errors, context } = await open(browser, base);
      errorsAll.push(errors);
      for (let id = 1; id <= LEVELS; id++) {
        if ([1, 6, 8, 10, 16, 20].includes(id)) await page.screenshot({ path: path.join(CHECKS, `m2-fase-${pad(id)}.png`) });
        await playRuns(page, solution(id).runs);
        const won = await page.evaluate(() => pe.status === 'won');
        await page.evaluate((n) => pe.advance(n), WIN_FRAMES);
        const next = id < LEVELS ? await page.evaluate((n) => pe.level === n, id + 1) : await page.evaluate(() => pe.ended);
        check(won && next, `fase ${id}: solução pelo teclado chega à porta e ${id < LEVELS ? `a fase ${id + 1} carrega` : 'a tela final aparece'}`);
      }
      await page.click('#end .share');
      await until(page, () => !document.querySelector('#toast').hidden);
      const text = await page.evaluate(() => navigator.clipboard.readText());
      check(/beat it with 0 deaths/.test(text), `compartilhar no fim: "${text.split('\n')[0]}"`);
      await page.screenshot({ path: path.join(CHECKS, 'm2-fim.png') });
      await context.close();
    }

    // 2. Morte: contador, legenda, partículas, reinício rápido; e o progresso fica salvo ao recarregar.
    {
      const { page, errors, context } = await open(browser, base);
      errorsAll.push(errors);
      await dieRunningRight(page);
      await page.evaluate(() => pe.advance(3));
      await page.screenshot({ path: path.join(CHECKS, 'm2-morte.png') });
      const caption = await page.textContent('#caption');
      check(await page.evaluate(() => pe.deaths === 1) && caption.length > 0, `morte conta no canto e mostra legenda ("${caption}")`);
      await page.evaluate((n) => pe.advance(n), RESTART_FRAMES - 3); // 3 quadros já passaram desde a morte
      check(await page.evaluate(() => pe.status === 'playing' && pe.frame === 0), `fase recomeça em ${RESTART_FRAMES} quadros (200 ms)`);
      await dieRunningRight(page);
      await page.reload();
      await page.waitForFunction(() => window.pe && pe.level);
      check(await page.evaluate(() => pe.deaths === 2 && pe.level === 1), 'recarregar mantém as mortes salvas');
      await context.close();
    }

    // 3. Pular fase: depois de 10 mortes seguidas aparece; o anúncio simulado leva para a próxima.
    {
      const { page, errors, context } = await open(browser, base);
      errorsAll.push(errors);
      for (let i = 0; i < 10; i++) { await dieRunningRight(page); await page.evaluate((n) => pe.advance(n), RESTART_FRAMES); }
      check(await page.isVisible('#skip'), 'botão de pular fase aparece depois de 10 mortes seguidas');
      await page.screenshot({ path: path.join(CHECKS, 'm2-pular-fase.png') });
      await page.click('#skip');
      await page.click('dialog.fake-ad button[value=yes]');
      check(await until(page, () => pe.level === 2), 'pular fase leva à fase 2');
      // Depois do clique, o teclado volta a controlar o jogo.
      await page.keyboard.down('ArrowRight');
      await page.evaluate(() => pe.advance(20));
      await page.keyboard.up('ArrowRight');
      check(await page.evaluate(() => pe.x > 2 * 3840 + 1000), 'depois de clicar num botão, as setas continuam movendo o jogador');
      await context.close();
    }

    // 4. Checkpoint na fase 15, compartilhar progresso pelo menu e seleção de fases.
    {
      const { page, errors, context } = await open(browser, base, { storage: { sessions: 1, level: 14, unlocked: 19, deaths: { 7: 31, 15: 3 } } });
      errorsAll.push(errors);
      check(await page.evaluate(() => pe.level === 15) && (await page.isVisible('#checkpoint')), 'fase 15 oferece checkpoint');
      const x0 = await page.evaluate(() => pe.x);
      await page.click('#checkpoint');
      await page.click('dialog.fake-ad button[value=yes]');
      check(await until(page, (x) => pe.x > x + 10 * 3840, x0), 'checkpoint comprado: o jogador renasce no meio da fase');
      await page.click('#menu-btn');
      await page.click('#menu .share');
      await until(page, () => !document.querySelector('#toast').hidden);
      const text = await page.evaluate(() => navigator.clipboard.readText());
      check(text.includes('reached level 20') && text.includes('Worst level: 7 (31 deaths)'), `compartilhar no meio: "${text.replace('\n', ' / ')}"`);
      await page.click('#menu .open-levels'); // o menu continua aberto depois de compartilhar
      check((await page.locator('#level-list button').count()) === 20, 'seleção de fases mostra as 20 liberadas');
      await page.screenshot({ path: path.join(CHECKS, 'm2-fases.png') });
      await page.click('#level-list button >> nth=6');
      check(await page.evaluate(() => pe.level === 7 && !pe.paused), 'escolher a fase 7 abre a fase 7');
      await context.close();
    }

    // 5. Intersticial depois da fase 5 a partir da 3ª sessão: passa por ele e segue para a 6.
    {
      const { page, errors, context } = await open(browser, base, { storage: { sessions: 4, level: 4, unlocked: 4 } });
      errorsAll.push(errors);
      await playRuns(page, solution(5).runs);
      await page.evaluate((n) => pe.advance(n), WIN_FRAMES);
      check(await until(page, () => pe.level === 6), 'intersticial depois da fase 5 e a fase 6 carrega');
      await context.close();
    }

    // 6. Sequência de quadros de uma pegadinha acontecendo: o teto da fase 6 descendo.
    {
      const { page, context } = await open(browser, base, { storage: { sessions: 1, level: 5, unlocked: 5 } });
      const dir = path.join(CHECKS, 'm2-pegadinha');
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir, { recursive: true });
      await page.keyboard.down('ArrowRight');
      await page.evaluate(() => pe.advance(100)); // corre até perto do teto
      for (let i = 0; i < 30; i++) {
        await page.evaluate(() => pe.advance(3));
        await page.screenshot({ path: path.join(dir, `${pad(i)}.png`) });
        if ((await page.evaluate(() => pe.status)) === 'dead') break;
      }
      await page.keyboard.up('ArrowRight');
      check(await page.evaluate(() => pe.status === 'dead'), 'sequência de quadros do teto descendo salva em checks/m2-pegadinha');
      await context.close();
    }

    // 7. Gravação manual (?dev=1).
    {
      const { page, context } = await open(browser, `${base}?dev=1`);
      await playRuns(page, solution(1).runs);
      const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('KeyR')]);
      const file = JSON.parse(fs.readFileSync(await download.path()));
      const level = parseLevel(JSON.parse(fs.readFileSync(path.join(ROOT, 'src/levels/01.json'))));
      check(replay(level, file.runs).status === 'won', 'dev: tecla R baixa a solução, e o replay dela vence');
      await context.close();
    }

    // 8. Celular deitado (toque) e em pé (aviso para girar).
    {
      const { page, errors, context } = await open(browser, base, { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
      errorsAll.push(errors);
      await page.touchscreen.tap(422, 195);
      const x0 = await page.evaluate(() => pe.x);
      await page.locator('#t-right').dispatchEvent('pointerdown', { pointerType: 'touch', pointerId: 7, isPrimary: true });
      await page.evaluate(() => pe.advance(30));
      await page.locator('#t-right').dispatchEvent('pointerup', { pointerType: 'touch', pointerId: 7 });
      check((await page.isVisible('#t-jump')) && (await page.evaluate((x) => pe.x > x, x0)), 'celular deitado: botões aparecem e o de andar funciona');
      await page.screenshot({ path: path.join(CHECKS, 'm2-celular-deitado.png') });
      await context.close();
      const portrait = await open(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      check(await portrait.page.isVisible('#rotate'), 'celular em pé: aviso para girar');
      await portrait.context.close();
    }

    // Melhorias: controles na fase 1 (somem na 1ª tecla) e legenda especial na 10ª morte.
    {
      const { page, errors, context } = await open(browser, base, { locale: 'pt-BR' });
      errorsAll.push(errors);
      check((await page.isVisible('#keys-hint')) && (await page.textContent('#keys-hint')).includes('Espaço'), 'fase 1: os controles aparecem na tela');
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await page.screenshot({ path: path.join(CHECKS, 'melhoria-controles.png') });
      await page.keyboard.press('ArrowRight');
      check(await page.isHidden('#keys-hint'), 'a 1ª tecla de movimento esconde os controles');
      await context.close();
      const phone = await open(browser, base, { locale: 'pt-BR', viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
      check(await phone.page.isHidden('#keys-hint'), 'celular: a dica de teclado não aparece nem antes do 1º toque');
      await phone.context.close();
      const m = await open(browser, base, { locale: 'pt-BR', storage: { sessions: 1, level: 6, unlocked: 6, deaths: { 7: 9 } } });
      errorsAll.push(m.errors);
      check(await m.page.isHidden('#keys-hint'), 'fora da fase 1 os controles não aparecem');
      await dieRunningRight(m.page);
      const caption = await m.page.textContent('#caption');
      check(caption === '10 mortes. Agora você aqueceu!', `na 10ª morte, legenda especial ("${caption}")`);
      await m.page.waitForTimeout(400); // a legenda entra com animação a partir de opacidade 0
      await m.page.screenshot({ path: path.join(CHECKS, 'melhoria-10-mortes.png') });
      await m.context.close();
    }

    const errors = errorsAll.flat();
    check(errors.length === 0, `sem erro no console${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  } finally {
    await browser.close();
    server.close();
  }
  process.exit(passed() ? 0 : 1);
})();
