// Dica, arquivo e modo livre pela interface, no sétimo dia depois do lançamento (puzzle #7).
// Uso: npm run e2e
const { chromium } = require('playwright');
const path = require('node:path');
const { ROOT, CHECKS, serve, solutionPaths, drawWithMouse, watchErrors, checklist } = require('./helpers.cjs');

(async () => {
  const server = await serve();
  const browser = await chromium.launch();
  const { check, passed } = checklist();
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    const errors = watchErrors(page);
    const { LAUNCH_DATE } = await import(path.join(ROOT, 'src/config.js'));
    const [y, m, d] = LAUNCH_DATE.split('-').map(Number);
    await page.clock.setFixedTime(new Date(y, m - 1, d + 6, 12));
    await page.goto(`http://localhost:${server.address().port}/`);
    await page.waitForFunction(() => window.fio);
    const complete = () => page.evaluate(() => fio.paths.filter((p, c) => p.length > 1 && fio.pairs[c].includes(p.at(-1)) && p[0] !== p.at(-1)).length);
    // Depois do anúncio a ação segue de forma assíncrona: espera até 3 s pela condição.
    const until = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 3000 }).then(() => true, () => false);

    check(await page.evaluate(() => fio.kind === 'daily' && fio.number === 7), 'abre direto no puzzle do dia (#7)');

    // Dica recusada não gasta nada; aceita revela um caminho inteiro.
    await page.click('#hint');
    await page.click('dialog.fake-ad button[value=no]');
    check((await complete()) === 0, 'dica: cancelar o anúncio não revela nada');
    await page.click('#hint');
    await page.screenshot({ path: path.join(CHECKS, 'm2-anuncio-simulado.png') });
    await page.click('dialog.fake-ad button[value=yes]');
    check(await until(() => fio.paths.some((p, c) => p.length > 1 && fio.pairs[c].includes(p.at(-1)) && p[0] !== p.at(-1))) && (await complete()) === 1, 'dica: assistir o anúncio revela um caminho');
    check(await until(() => /\b2\b/.test(document.querySelector('#hint').textContent)), 'dica: botão mostra que restam 2');
    await page.screenshot({ path: path.join(CHECKS, 'm2-dica.png') });

    // Arquivo: 6 dias anteriores trancados; abrir um passa pelo anúncio.
    await page.click('#menu-btn');
    await page.click('#menu [data-go=archive]');
    check((await page.locator('#archive-list button').count()) === 6, 'arquivo: lista os 6 dias anteriores');
    await page.screenshot({ path: path.join(CHECKS, 'm2-arquivo.png') });
    await page.click('#archive-list button >> text=#6');
    await page.click('dialog.fake-ad button[value=yes]');
    check(await until(() => fio.kind === 'archive' && fio.number === 6), 'arquivo: dia #6 aberto depois do anúncio');

    // Modo livre: resolve o primeiro e segue para o segundo.
    await page.click('#menu-btn');
    await page.click('#menu [data-go=free]');
    check(await page.evaluate(() => fio.kind === 'free' && fio.number === 0), 'modo livre: começa no puzzle 1');
    for (const p of await solutionPaths(page)) await drawWithMouse(page, p);
    await page.locator('#result').waitFor();
    check(await page.isHidden('#share'), 'modo livre: sem botão de compartilhar');
    await page.click('#r-next');
    check(await page.evaluate(() => fio.kind === 'free' && fio.number === 1), 'modo livre: próximo puzzle é o 2');

    // Mudo.
    await page.click('#mute');
    check((await page.getAttribute('#mute', 'aria-label')).length > 0 && (await page.textContent('#mute')) === '🔇', 'som: botão de mudo alterna');
    check(errors.length === 0, `sem erro no console${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  } finally {
    await browser.close();
    server.close();
  }
  process.exit(passed() ? 0 : 1);
})();
