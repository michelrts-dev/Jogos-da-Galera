// Peças comuns dos testes de navegador: servidor estático local, solução pelo solver e coleta de erros.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const CHECKS = path.join(ROOT, 'checks');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.json': 'application/json' };

function serve() {
  const server = http.createServer((req, res) => {
    let file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (file.startsWith(ROOT) && fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) {
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(fs.readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, () => resolve(server)));
}

// Solução do puzzle aberto na página, como caminhos em ordem.
async function solutionPaths(page) {
  const { solve, pathsFrom } = await import(path.join(ROOT, 'src/puzzle/solver.js'));
  const { n, pairs } = await page.evaluate(() => ({ n: fio.n, pairs: fio.pairs }));
  const r = solve(n, pairs);
  if (!r.unique) throw new Error('puzzle sem solução única');
  return pathsFrom(n, pairs, r.solution);
}

// `frame` é onde o jogo está (a própria página ou um iframe na posição 0,0); o mouse é sempre o da página.
async function drawWithMouse(page, p, steps = 2, frame = page) {
  const pts = await frame.evaluate((cells) => cells.map(fio.center), p);
  await page.mouse.move(pts[0].x, pts[0].y);
  await page.mouse.down();
  for (const pt of pts.slice(1)) await page.mouse.move(pt.x, pt.y, { steps });
  await page.mouse.up();
}

function watchErrors(page) {
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

// Registro de verificações: imprime cada uma e diz no fim se todas passaram.
function checklist() {
  const results = [];
  const check = (ok, label) => { results.push(ok); console.log(`${ok ? 'ok    ' : 'FALHOU'}  ${label}`); };
  return { check, passed: () => results.every(Boolean) };
}

module.exports = { ROOT, CHECKS, serve, solutionPaths, drawWithMouse, watchErrors, checklist };
