import { puzzleNumber, dailyPuzzle, freePuzzle } from './puzzle/puzzles.js';
import { solve, pathsFrom } from './puzzle/solver.js';
import { createBoard } from './game/board.js';
import { lang, t } from './strings.js';
import { load, save, streakAfterSolve, currentStreak } from './save.js';
import { shareText, share, fmt } from './share.js';
import * as audio from './audio.js';
import * as platform from './platform.js';
import { SHARE_URL } from '../platform.config.js';

// As 8 primeiras casam com os quadrados coloridos do texto compartilhado; 8 e 9 (só no 9x9) viram ⬜.
// O símbolo de cada botão separa as cores para daltônicos.
const COLORS = ['#d62828', '#1d4ed8', '#2a9d3f', '#e9b200', '#7b2cbf', '#f77f00', '#8d5524', '#2b2b2b', '#8a94a0', '#e5488e'];
const MAT = '#1f4d43', CLOTH = '#efe7d6', CLOTH_GRID = '#d8cdb8', STITCH = '#b5a68a';
const HEADER = 56, BAR = 76 + 26, MARGIN = 16, MAX_HINTS = 3; // +26: linha #goal acima do botão de dica
const LIGHT_STEP = 120; // ms entre uma linha e a próxima acendendo na vitória

const $ = (s) => document.querySelector(s);
const canvas = $('#board');
const ctx = canvas.getContext('2d');
// shortcut: `today` é calculado na abertura; quem joga virando a meia-noite só vê o puzzle novo ao recarregar.
const today = Math.max(1, puzzleNumber()); // antes do lançamento mostra o #1

const S = load();
S.sessions = (S.sessions ?? 0) + 1;
save(S);

let game, layout, cloth, cursor = 0, showCursor = false, freeSolvedThisSession = 0, resultTimer = 0;

// ---------- partida ----------

function startGame(kind, number) {
  if (game) { pauseClock(); persist(); }
  clearTimeout(resultTimer);
  const board = createBoard(kind === 'free' ? freePuzzle(number) : dailyPuzzle(number) ?? freePuzzle(0));
  game = {
    kind, number, id: `${kind}-${number}`, board, solution: null, hints: 0, elapsed: 0, runningSince: null,
    started: false, solved: false, completed: new Set(), pulses: new Map(), winAt: -1e9,
  };
  const saved = S.daily;
  if (kind === 'daily' && saved?.number === number && board.restore(saved)) {
    game.elapsed = Number(saved.ms) || 0;
    game.hints = Number(saved.hints) || 0;
    game.started = game.elapsed > 0;
    game.solved = saved.solved === true && board.isSolved();
    board.pairs.forEach((_, c) => board.isComplete(c) && game.completed.add(c));
  }
  cursor = board.pairs[0][0];
  $('#result').hidden = true;
  resize();
  renderChrome();
  if (game.solved) showResult();
}

function persist() {
  if (game.kind === 'daily') {
    S.daily = { number: game.number, ...game.board.snapshot(), ms: Math.round(clockMs()), hints: game.hints, solved: game.solved };
  }
  save(S);
}

// Relógio: conta desde o primeiro toque, pausa com a aba escondida e durante anúncios.
const clockMs = () => game.elapsed + (game.runningSince === null ? 0 : performance.now() - game.runningSince);
function startClock() {
  if (game.runningSince !== null || !game.started || game.solved || document.hidden) return;
  game.runningSince = performance.now();
  platform.gameplayStart();
}
function pauseClock() {
  if (game.runningSince === null) return;
  game.elapsed += performance.now() - game.runningSince;
  game.runningSince = null;
  platform.gameplayStop();
}

function markStarted() {
  if (game.started) return;
  game.started = true;
  platform.track('level_start', { id: game.id });
  startClock();
}

function begin(cell) {
  if (game.solved || !game.board.begin(cell)) return;
  markStarted();
  afterChange();
}

// Tudo que muda o tabuleiro passa por aqui: som e pulso dos pares recém-ligados, e a vitória.
function afterChange() {
  const { board } = game, now = performance.now();
  board.pairs.forEach((_, c) => {
    if (!board.isComplete(c)) return game.completed.delete(c);
    if (game.completed.has(c)) return;
    game.completed.add(c);
    game.pulses.set(c, now);
    audio.connect(c);
    try { navigator.vibrate?.(20); } catch { /* sem vibração */ }
  });
  if (!game.solved && board.isSolved()) win();
  renderGoal();
}

// Linha acima da dica com o objetivo, para quem nunca resolveu um puzzle, até ligar o 1º par.
// (Não há aviso de "casas vazias": nestes puzzles, ligar todos os pares sem cruzar já enche o tabuleiro.)
const veteran = () => (S.lastSolved ?? 0) > 0 || (S.free?.level ?? 0) > 0;
function renderGoal() {
  $('#goal').hidden = game.solved || game.completed.size > 0 || veteran();
}

function win() {
  const { board, kind, number } = game;
  pauseClock();
  board.end();
  game.solved = true;
  game.winAt = performance.now();
  audio.win(board.order, LIGHT_STEP);
  platform.track('level_complete', { id: game.id, ms: Math.round(game.elapsed), hints: game.hints, cuts: board.cuts });
  if (kind === 'daily') {
    S.streak = streakAfterSolve(S.streak ?? 0, S.lastSolved ?? 0, number);
    S.lastSolved = Math.max(S.lastSolved ?? 0, number);
  }
  if (kind === 'free') {
    S.free = { level: number + 1 };
    freeSolvedThisSession++;
  }
  persist();
  renderChrome();
  resultTimer = setTimeout(showResult, board.pairs.length * LIGHT_STEP + 650);
}

function dragTo(target) {
  while (game.board.active >= 0) {
    const last = game.board.paths[game.board.active].at(-1);
    if (last === target || !game.board.move(step(last, target))) break;
  }
  afterChange();
}

// Próxima célula de a em direção a b (o arrasto rápido pode pular células).
function step(a, b) {
  const { n } = game.board, dr = Math.floor(b / n) - Math.floor(a / n), dc = (b % n) - (a % n);
  return Math.abs(dr) >= Math.abs(dc) ? a + Math.sign(dr) * n : a + Math.sign(dc);
}

// ---------- ações dos botões ----------

async function useHint() {
  if (game.solved || game.hints >= MAX_HINTS) return;
  pauseClock();
  const ok = await platform.showRewarded('hint');
  platform.track('ad_rewarded_shown', { placement: 'hint' });
  if (ok && !game.solved) {
    const { board } = game;
    game.solution ??= pathsFrom(board.n, board.pairs, solve(board.n, board.pairs).solution);
    // Primeira cor cujo caminho ainda não é o da solução (desenhado ao contrário também vale).
    const c = board.pairs.findIndex((_, i) => {
      const p = board.paths[i], s = game.solution[i];
      return p.length !== s.length || !s.every((x) => p.includes(x));
    });
    board.reveal(c, game.solution[c]);
    game.hints++;
    platform.track('hint_used', { count: game.hints });
    platform.track('booster_used', { type: 'hint' });
    markStarted();
    afterChange();
    persist();
  }
  startClock();
  renderChrome();
}

async function onShare() {
  platform.track('share_clicked', { id: game.id });
  const text = shareText({
    title: t.title, number: game.number, ms: game.elapsed, cuts: game.board.cuts, hints: game.hints,
    order: game.board.order, streak: currentStreak(S.streak ?? 0, S.lastSolved ?? 0, today), streakLabel: t.streak, url: SHARE_URL,
  });
  const how = await share(text);
  if (how === 'copied') toast(t.copied);
  if (how === 'manual') {
    const area = $('#manual textarea');
    area.value = text;
    $('#manual').showModal();
    area.select();
  }
}

async function onNext() {
  if (game.kind === 'archive') return openArchive();
  const placement = game.kind === 'daily' ? 'after_daily' : 'free_mode';
  const due = game.kind === 'daily' || freeSolvedThisSession % 3 === 0;
  if (S.sessions >= 3 && due) {
    platform.track('ad_interstitial_shown', { placement });
    await platform.showInterstitial(placement);
  }
  startGame('free', S.free?.level ?? 0);
}

function openArchive() {
  const list = $('#archive-list');
  list.replaceChildren();
  $('#archive-note').textContent = today <= 1 ? t.archiveEmpty : platform.hasAds ? t.archiveNote : t.archiveFree;
  for (let num = today - 1; num >= 1; num--) {
    const open = !platform.hasAds || (S.archive ?? []).includes(num);
    const b = document.createElement('button');
    b.textContent = open ? `#${num}` : `🔒 #${num}`;
    if (!open) b.setAttribute('aria-label', `#${num}, ${t.locked}`);
    b.onclick = async () => {
      if (!open) {
        const ok = await platform.showRewarded('archive_day');
        platform.track('ad_rewarded_shown', { placement: 'archive_day' });
        if (!ok) return;
        S.archive = [...(S.archive ?? []), num];
        save(S);
      }
      platform.track('archive_opened', { number: num });
      $('#archive').close();
      startGame('archive', num);
    };
    list.append(b);
  }
  if ($('#menu').open) $('#menu').close();
  $('#archive').showModal();
}

function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { el.hidden = true; }, 1600);
}

// ---------- interface em HTML ----------

function renderChrome() {
  const { kind, number, hints, solved } = game;
  $('#title').textContent = kind === 'free' ? `${t.freePlay} · ${t.level(number + 1)}` : `${t.title} #${number}`;
  const hint = $('#hint');
  hint.textContent = t.hintButton(MAX_HINTS - hints, platform.hasAds);
  hint.disabled = hints >= MAX_HINTS;
  $('#bar').hidden = solved;
  renderGoal();
  const mute = $('#mute');
  mute.textContent = S.muted ? '🔇' : '🔊';
  mute.setAttribute('aria-label', S.muted ? t.unmute : t.mute);
}

function showResult() {
  const { kind, number, board, hints } = game;
  const label = kind === 'free' ? t.level(number + 1) : `#${number}`;
  $('#r-stats').textContent = `${label} · ${fmt(game.elapsed)} · ✂️${board.cuts}${hints ? ` · 💡${hints}` : ''}`;
  const streak = currentStreak(S.streak ?? 0, S.lastSolved ?? 0, today);
  $('#r-streak').textContent = kind === 'daily' && streak ? `🔥 ${t.streak(streak)}` : '';
  $('#r-countdown').hidden = kind !== 'daily';
  $('#share').hidden = kind !== 'daily';
  $('#r-next').textContent = kind === 'archive' ? t.backArchive : kind === 'free' ? t.nextPuzzle : t.freePlay;
  $('#result').hidden = false;
}

function untilMidnight() {
  const now = new Date();
  const s = Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now) / 1000);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((v) => String(v).padStart(2, '0')).join(':');
}

// ---------- desenho ----------

function resize() {
  const dpr = devicePixelRatio || 1, w = innerWidth, h = innerHeight, n = game.board.n;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const room = h - HEADER - BAR - 2 * MARGIN;
  const size = Math.max(120, Math.min(w - 2 * MARGIN, room));
  // Em retrato o tabuleiro sobe e deixa o espaço de baixo para o painel de resultado.
  const oy = HEADER + MARGIN + (h > w ? 0 : (room - size) / 2);
  layout = { w, h, size, cell: size / n, ox: (w - size) / 2, oy };
  paintMat(w, h, dpr);
  cloth = paintCloth(size, n, dpr);
  layerKey = ''; // tecido novo: refaz a camada do tabuleiro
}

function offscreen(w, h, dpr) {
  const c = document.createElement('canvas');
  c.width = Math.round(w * dpr);
  c.height = Math.round(h * dpr);
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  return [c, g];
}

// Base de corte: verde com grade de medida, e a sombra do tecido. Fica num canvas próprio, atrás,
// desenhado só quando a tela muda de tamanho (redesenhar a tela inteira a cada quadro pesava no celular).
function paintMat(w, h, dpr) {
  const c = $('#mat'), g = c.getContext('2d'), GRID = 24;
  c.width = Math.round(w * dpr);
  c.height = Math.round(h * dpr);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = MAT;
  g.fillRect(0, 0, w, h);
  g.lineWidth = 1;
  for (let i = 0; i * GRID <= Math.max(w, h); i++) {
    g.strokeStyle = i % 5 ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.11)';
    g.beginPath();
    g.moveTo(i * GRID + 0.5, 0); g.lineTo(i * GRID + 0.5, h);
    g.moveTo(0, i * GRID + 0.5); g.lineTo(w, i * GRID + 0.5);
    g.stroke();
  }
  const { ox, oy, size } = layout;
  g.shadowColor = 'rgba(0,0,0,0.4)';
  g.shadowBlur = 18;
  g.shadowOffsetY = 6;
  g.fillStyle = MAT; // só a sombra aparece; no pulo da vitória, por baixo do tecido fica a base
  g.fillRect(ox, oy, size, size);
}

// Tecido cru: trama fina, grade das casas e pesponto na borda.
function paintCloth(size, n, dpr) {
  const [c, g] = offscreen(size, size, dpr), cell = size / n;
  g.fillStyle = CLOTH;
  g.fillRect(0, 0, size, size);
  g.strokeStyle = 'rgba(90,70,40,0.06)';
  g.lineWidth = 1;
  g.beginPath();
  for (let i = 0; i <= size; i += 3) { g.moveTo(i + 0.5, 0); g.lineTo(i + 0.5, size); g.moveTo(0, i + 0.5); g.lineTo(size, i + 0.5); }
  g.stroke();
  g.strokeStyle = CLOTH_GRID;
  g.beginPath();
  for (let i = 1; i < n; i++) { g.moveTo(i * cell, 0); g.lineTo(i * cell, size); g.moveTo(0, i * cell); g.lineTo(size, i * cell); }
  g.stroke();
  g.strokeStyle = STITCH;
  g.lineWidth = 1.5;
  g.setLineDash([6, 4]);
  g.strokeRect(5, 5, size - 10, size - 10);
  return c;
}

const center = (i) => ({
  x: layout.ox + ((i % game.board.n) + 0.5) * layout.cell,
  y: layout.oy + (Math.floor(i / game.board.n) + 0.5) * layout.cell,
});

function cellAt(x, y) {
  const n = game.board.n, c = Math.floor((x - layout.ox) / layout.cell), r = Math.floor((y - layout.oy) / layout.cell);
  return c >= 0 && c < n && r >= 0 && r < n ? r * n + c : -1;
}

// Formas desenhadas em código: não dependem de fonte nem viram emoji no celular.
function symbol(g, k, x, y, r) {
  g.beginPath();
  if (k === 0) g.arc(x, y, r, 0, Math.PI * 2);
  else if (k === 8) { g.rect(x - r, y - r * 0.35, r * 2, r * 0.7); g.rect(x - r * 0.35, y - r, r * 0.7, r * 2); }
  else if (k === 9) g.rect(x - r, y - r * 0.3, r * 2, r * 0.6);
  else {
    // [lados, rotação, raio interno]: triângulo, quadrado, losango, pentágono, hexágono, estrela, triângulo invertido
    const [sides, rot, inner] = [[3, 0, 0], [4, Math.PI / 4, 0], [4, 0, 0], [5, 0, 0], [6, 0, 0], [5, 0, 0.45], [3, Math.PI, 0]][k - 1];
    const count = inner ? sides * 2 : sides;
    for (let i = 0; i < count; i++) {
      const a = rot + (i * Math.PI * 2) / count - Math.PI / 2, rr = inner && i % 2 ? r * inner : r;
      g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.closePath();
  }
  g.fill();
}

const bump = (ms, dur) => (ms >= 0 && ms < dur ? Math.sin((Math.PI * ms) / dur) : 0);

// Daqui para baixo tudo é desenhado em coordenadas do tabuleiro (0,0 no canto do tecido).
const local = (i) => ({ x: ((i % game.board.n) + 0.5) * layout.cell, y: (Math.floor(i / game.board.n) + 0.5) * layout.cell });

// Fio com pesponto. k engrossa (pulso), lit deixa o pesponto mais forte, glow põe o halo da vitória por baixo.
function thread(g, c, k, lit, glow) {
  const { cell } = layout;
  g.beginPath();
  game.board.paths[c].forEach((i) => { const { x, y } = local(i); g.lineTo(x, y); });
  g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = COLORS[c];
  if (glow > 0) {
    g.globalAlpha = 0.35 * glow;
    g.lineWidth = cell * 0.62;
    g.stroke();
    g.globalAlpha = 1;
  }
  g.lineWidth = cell * 0.3 * k;
  g.stroke();
  g.setLineDash([cell * 0.16, cell * 0.14]);
  g.lineWidth = cell * 0.08 * k;
  g.strokeStyle = lit ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.4)';
  g.stroke();
  g.setLineDash([]);
}

// Os dois pontos da cor, como botões de roupa com o símbolo no meio.
function buttons(g, c, scale) {
  const r = layout.cell * 0.36 * scale;
  for (const i of game.board.pairs[c]) {
    const { x, y } = local(i);
    g.fillStyle = COLORS[c];
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.3)';
    g.lineWidth = 2;
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.4)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(x, y, r * 0.74, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#fff';
    symbol(g, c, x, y, r * 0.42);
  }
}

// Camada do tabuleiro parado, refeita só quando o estado muda. A cada quadro só os fios que estão
// animando (pulso de ligação, vitória acendendo) são desenhados de novo por cima dela.
let layer = null, layerKey = '';
function paintLayer(isLit) {
  const { size, cell } = layout, { board } = game, dpr = devicePixelRatio || 1;
  if (!layer || layer.width !== Math.round(size * dpr)) layer = offscreen(size, size, dpr)[0];
  const g = layer.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, size, size);
  g.drawImage(cloth, 0, 0, size, size);
  board.paths.forEach((p, c) => {
    if (!board.isComplete(c)) return;
    g.globalAlpha = 0.16;
    g.fillStyle = COLORS[c];
    g.beginPath();
    for (const i of p) g.rect((i % board.n) * cell, Math.floor(i / board.n) * cell, cell, cell);
    g.fill();
    g.globalAlpha = 1;
  });
  board.paths.forEach((p, c) => { if (p.length > 1) thread(g, c, 1, isLit(c), 0); });
  board.pairs.forEach((_, c) => buttons(g, c, 1));
}

function draw(now) {
  const { w, h, size, cell, ox, oy } = layout, { board } = game;
  const since = now - game.winAt;
  const lit = (c) => (game.solved ? since - board.order.indexOf(c) * LIGHT_STEP : -1);
  // Vitória: cada linha acende na ordem em que foi ligada; depois o tecido dá um pulinho.
  const jump = -bump(since - board.pairs.length * LIGHT_STEP - 80, 380) * cell * 0.4;

  const litCount = board.pairs.filter((_, c) => lit(c) >= 0).length;
  const key = `${size}|${litCount}|${board.paths.map((p) => p.join('.')).join('|')}`;
  if (key !== layerKey) {
    paintLayer((c) => lit(c) >= 0);
    layerKey = key;
  }

  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.translate(ox, oy + jump);
  ctx.drawImage(layer, 0, 0, size, size);
  board.pairs.forEach((_, c) => {
    const pulse = bump(now - (game.pulses.get(c) ?? -1e9), 400), l = lit(c), glow = bump(l, 600);
    if (pulse === 0 && glow === 0) return;
    if (board.paths[c].length > 1) thread(ctx, c, 1 + 0.35 * pulse + 0.5 * bump(l, 320), l >= 0, glow);
    buttons(ctx, c, 1 + 0.15 * pulse);
  });
  if (showCursor && !game.solved) {
    ctx.strokeStyle = '#1c2b27';
    ctx.lineWidth = 3;
    ctx.strokeRect((cursor % board.n) * cell + 2, Math.floor(cursor / board.n) * cell + 2, cell - 4, cell - 4);
  }
  ctx.restore();

  const clock = fmt(game.solved ? game.elapsed : clockMs());
  if ($('#clock').textContent !== clock) $('#clock').textContent = clock;
  if (!$('#result').hidden && game.kind === 'daily') $('#r-countdown').textContent = `${t.next} ${untilMidnight()}`;
  requestAnimationFrame(draw);
}

// ---------- entrada ----------

canvas.addEventListener('pointerdown', (e) => {
  showCursor = false;
  const cell = cellAt(e.offsetX, e.offsetY);
  if (cell < 0) return;
  canvas.setPointerCapture(e.pointerId);
  begin(cell);
});
canvas.addEventListener('pointermove', (e) => {
  const cell = cellAt(e.offsetX, e.offsetY);
  if (game.board.active >= 0 && cell >= 0) dragTo(cell);
});
const release = () => { if (game.board.active >= 0) { game.board.end(); persist(); } };
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);

const ARROWS = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
addEventListener('keydown', (e) => {
  audio.unlock();
  if (game.solved || document.querySelector('dialog[open]') || e.target.closest?.('button, textarea')) return;
  const n = game.board.n;
  if (ARROWS[e.key]) {
    e.preventDefault();
    showCursor = true;
    const [dr, dc] = ARROWS[e.key], r = Math.floor(cursor / n) + dr, c = (cursor % n) + dc;
    if (r < 0 || r >= n || c < 0 || c >= n) return;
    const next = r * n + c;
    if (game.board.active >= 0) {
      if (!game.board.move(next)) return;
      afterChange();
    }
    cursor = next;
  } else if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault();
    showCursor = true;
    if (game.board.active >= 0) release();
    else begin(cursor);
  } else if (e.key === 'Escape') {
    release();
  }
});
addEventListener('pointerdown', () => audio.unlock());

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pauseClock();
    audio.pause();
    persist();
  } else {
    audio.resume();
    startClock();
  }
});
addEventListener('resize', resize);
addEventListener('pagehide', () => { persist(); platform.track('session_end'); });

$('#hint').onclick = useHint;
$('#share').onclick = onShare;
$('#r-next').onclick = onNext;
$('#mute').onclick = () => { S.muted = !S.muted; audio.setMuted(S.muted); save(S); renderChrome(); };
$('#menu-btn').onclick = () => $('#menu').showModal();
document.querySelectorAll('#menu [data-go]').forEach((b) => {
  b.onclick = () => {
    const go = b.dataset.go;
    if (go === 'archive') return openArchive();
    $('#menu').close();
    startGame(go, go === 'daily' ? today : S.free?.level ?? 0);
  };
});
document.querySelectorAll('dialog .close').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });
document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t[el.dataset.t]; });
$('#menu-btn').setAttribute('aria-label', t.menu);
document.documentElement.lang = lang;
canvas.setAttribute('aria-label', t.boardLabel);
$('#goal').textContent = t.goal;

// Gancho para os testes automatizados (pasta e2e). Só expõe o que já está na tela.
window.fio = {
  get n() { return game.board.n; },
  get pairs() { return game.board.pairs; },
  get kind() { return game.kind; },
  get number() { return game.number; },
  get paths() { return game.board.paths; },
  center, solved: () => game.solved, cursor: () => cursor,
};

audio.setMuted(S.muted === true);
// Abre direto no puzzle do dia; se já foi resolvido hoje, no modo livre.
const doneToday = S.daily?.number === today && S.daily.solved === true;
startGame(doneToday ? 'free' : 'daily', doneToday ? S.free?.level ?? 0 : today);
await platform.init();
platform.track('session_start', { session: S.sessions });
requestAnimationFrame(draw);
