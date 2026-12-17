import { parseLevel, createSim, step, PX, COLS, ROWS, SOLID, SPIKE, LEFT, RIGHT, JUMP } from './sim/sim.js';
import { validateLevel } from './levels/validate.js';
import { lang, t } from './strings.js';
import { GENERIC } from './captions.js';
import { load, save, deathStats } from './save.js';
import { shareText, share } from './share.js';
import * as audio from './audio.js';
import * as platform from './platform.js';
import { SHARE_URL } from '../platform.config.js';

const LEVEL_COUNT = 20;
const STEP_MS = 1000 / 60;
const RESTART_FRAMES = 12; // 0,2 s entre morrer e recomeçar (o brief pede menos de 0,3 s)
const WIN_FRAMES = 18; // 0,3 s na porta antes da próxima fase
const SHAKE_FRAMES = 9; // 0,15 s de tremor na morte
const SKIP_AFTER = 10; // mortes seguidas na mesma fase antes de oferecer pular
const INTERSTITIAL_AFTER = [5, 10, 15];
const W = COLS * 16, H = ROWS * 16; // mundo em pixels lógicos
const SIDE = 136; // faixa para os botões de toque de cada lado, quando eles aparecem
const GROUP_BG = ['#1d2433', '#2a1f33', '#1f3330', '#33291f']; // uma cor de fundo por grupo de 5 fases
const BLOCK = '#3b4a66', BLOCK_TOP = '#5a6d93', SPIKE_RED = '#ff5c5c', DOOR = '#ffb000', DOOR_IN = '#b87400';
const DEV = new URLSearchParams(location.search).has('dev');

const $ = (s) => document.querySelector(s);
const canvas = $('canvas');
const ctx = canvas.getContext('2d');

// Fases em JSON, conferidas antes de jogar.
const levels = await Promise.all(Array.from({ length: LEVEL_COUNT }, async (_, i) => {
  const id = String(i + 1).padStart(2, '0');
  const json = await (await fetch(new URL(`./levels/${id}.json`, import.meta.url))).json();
  const errors = validateLevel(json);
  if (errors.length) throw new Error(`fase ${id} inválida: ${errors.join('; ')}`);
  return parseLevel(json);
}));

const S = load();
S.sessions = (Number(S.sessions) || 0) + 1;
if (!S.deaths || typeof S.deaths !== 'object') S.deaths = {};
save(S);

let index = 0, sim, timer = 0, facing = 1, startedAt = 0, attempt = [], lastWin = null;
let manual = false, paused = false, streak = 0, checkpointOn = false, shake = 0, particles = [];
const keys = new Set(), touch = new Set();
const current = () => levels[index];
const total = () => deathStats(S.deaths).total;

// ---------- partida ----------

function startLevel(i) {
  index = i;
  if (i !== 0) $('#keys-hint').hidden = true; // controles só na fase 1
  S.level = i;
  S.unlocked = Math.max(Number(S.unlocked) || 0, i);
  save(S);
  streak = 0;
  checkpointOn = false;
  newAttempt();
  platform.track('level_start', { id: current().id });
  platform.gameplayStart();
  renderHud();
}

function newAttempt() {
  const cp = current().checkpoint;
  sim = createSim(current(), checkpointOn && cp ? { c: cp[0], r: cp[1] } : undefined);
  attempt = [];
  startedAt = performance.now();
  renderOffers();
}

// Piloto automático só para testes e vídeos (pe.autoplay): entradas prontas, uma por quadro, no relógio normal.
let script = null;

function input() {
  if (script) {
    if (script.i < script.list.length) return script.list[script.i++];
    script = null;
  }
  let m = 0;
  for (const set of [keys, touch]) for (const k of set) m |= k;
  return m;
}

// Um quadro de jogo (1/60 s).
function tick() {
  if (paused || index >= levels.length) return;
  for (const p of particles) { p.x += p.vx; p.y += p.vy; p.vy += 0.25; p.life--; }
  particles = particles.filter((p) => p.life > 0);
  if (shake > 0) shake--;

  if (sim.status === 'playing') {
    const k = input(), wasJumping = sim.jumping;
    attempt.push(k);
    step(sim, k);
    if (!wasJumping && sim.jumping) audio.jump();
    if (sim.traps.some((tr) => tr.firedAt === sim.frame)) audio.trap();
    if (sim.vx) facing = Math.sign(sim.vx);
    if (sim.status === 'dead') onDeath();
    else if (sim.status === 'won') onWin();
    return;
  }
  if (sim.status === 'leaving' || --timer > 0) return;
  if (sim.status === 'dead') return newAttempt();
  sim.status = 'leaving';
  nextLevel();
}

function onDeath() {
  script = null;
  const id = current().id;
  S.deaths[id] = (Number(S.deaths[id]) || 0) + 1;
  save(S);
  streak++;
  timer = RESTART_FRAMES;
  shake = SHAKE_FRAMES;
  // 12 quadradinhos saindo do jogador.
  const cx = sim.x / PX + 6, cy = sim.y / PX + 6;
  particles = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2, v = 2 + (i % 3);
    return { x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1.5, life: 24 };
  });
  audio.plop();
  showCaption();
  const counter = $('#deaths');
  counter.classList.remove('blink');
  void counter.offsetWidth; // reinicia a animação
  counter.classList.add('blink');
  platform.track('level_fail', { id, ms: Math.round(performance.now() - startedAt), cause: sim.cause, trap: sim.killedBy });
  renderHud();
  renderOffers();
}

function onWin() {
  script = null;
  timer = WIN_FRAMES;
  lastWin = { level: current().id, runs: toRuns(attempt) };
  audio.door();
  platform.track('level_complete', { id: current().id, ms: Math.round(performance.now() - startedAt), deaths: S.deaths[current().id] || 0 });
}

// Próxima fase, com intersticial depois das fases 5, 10 e 15 a partir da 3ª sessão (nunca logo depois de morrer).
async function nextLevel() {
  if (INTERSTITIAL_AFTER.includes(current().id) && S.sessions >= 3) {
    paused = true;
    platform.track('ad_interstitial_shown', { placement: 'every_5_levels' });
    await platform.showInterstitial('every_5_levels');
    paused = false;
  }
  if (index + 1 < levels.length) return startLevel(index + 1);
  index = levels.length;
  S.finished = true;
  save(S);
  platform.gameplayStop();
  $('#end-text').textContent = t.won(total());
  $('#end').hidden = false;
  renderHud();
  renderOffers();
}

// Legenda a cada morte: às vezes a da fase, quase sempre uma genérica.
// Nos marcos de morte (10, 25, 50...) a legenda é especial e fica mais tempo.
function showCaption() {
  const own = current().captions[lang], pool = streak % 3 === 1 ? own : GENERIC[lang];
  const el = $('#caption'), milestone = t.milestones[total()];
  el.textContent = milestone ?? pool[(total() * 7919) % pool.length];
  el.classList.remove('pop');
  void el.offsetWidth;
  el.classList.add('pop');
  clearTimeout(showCaption.timer);
  showCaption.timer = setTimeout(() => { el.textContent = ''; }, milestone ? 2800 : 1600);
}

// Entradas por quadro em blocos iguais: [[entrada, quadros], ...] (mesmo formato do robô).
function toRuns(list) {
  const runs = [];
  for (const k of list) {
    if (runs.length && runs.at(-1)[0] === k) runs.at(-1)[1]++;
    else runs.push([k, 1]);
  }
  return runs;
}

// ---------- ofertas, menu e compartilhar ----------

function renderOffers() {
  const playing = index < levels.length;
  const skip = $('#skip'), cp = $('#checkpoint');
  skip.textContent = t.skip(platform.hasAds);
  skip.hidden = !(playing && streak >= SKIP_AFTER && index + 1 < levels.length);
  cp.textContent = t.checkpoint(platform.hasAds);
  cp.hidden = !(playing && current().checkpoint && !checkpointOn);
}

async function reward(placement) {
  paused = true;
  const ok = await platform.showRewarded(placement);
  platform.track('ad_rewarded_shown', { placement });
  paused = false;
  if (ok) platform.track('booster_used', { type: placement, id: current().id });
  return ok;
}

$('#skip').onclick = async () => { if (await reward('skip_level')) startLevel(index + 1); };
$('#checkpoint').onclick = async () => {
  if (!(await reward('checkpoint'))) return;
  checkpointOn = true;
  newAttempt();
};

function openMenu() {
  paused = true;
  platform.gameplayStop();
  $('#menu').showModal();
}
$('#menu').addEventListener('close', () => {
  if (document.querySelector('dialog[open]')) return;
  paused = false;
  if (index < levels.length) platform.gameplayStart();
});
$('#levels').addEventListener('close', () => { if (!document.querySelector('dialog[open]')) paused = false; });

function openLevels() {
  const list = $('#level-list');
  list.replaceChildren();
  const unlocked = Math.min(Number(S.unlocked) || 0, levels.length - 1);
  for (let i = 0; i <= unlocked; i++) {
    const b = document.createElement('button'), id = levels[i].id;
    b.textContent = `${id}\n💀 ${S.deaths[id] || 0}`;
    b.style.whiteSpace = 'pre';
    b.setAttribute('aria-label', `${t.level(id)}, 💀 ${S.deaths[id] || 0}`);
    b.onclick = () => {
      document.querySelectorAll('dialog[open]').forEach((d) => d.close());
      $('#end').hidden = true;
      paused = false;
      startLevel(i);
    };
    list.append(b);
  }
  paused = true;
  $('#levels').showModal();
}

async function onShare() {
  const { total: deaths, worst } = deathStats(S.deaths);
  const finished = index >= levels.length;
  const reached = levels[Math.min(Number(S.unlocked) || 0, levels.length - 1)].id;
  const text = shareText({ t, finished, level: reached, total: deaths, worst, url: SHARE_URL });
  platform.track('share_clicked', { finished, level: reached });
  const how = await share(text);
  if (how === 'copied') toast(t.copied);
  if (how === 'manual') {
    $('#manual textarea').value = text;
    $('#manual').showModal();
    $('#manual textarea').select();
  }
}

function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { el.hidden = true; }, 1600);
}

// ---------- desenho ----------

let layout;
function resize() {
  const dpr = devicePixelRatio || 1, w = innerWidth, h = innerHeight;
  const side = document.body.classList.contains('touch') ? SIDE : 0;
  const scale = Math.min((w - 2 * side) / W, h / H);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  layout = { dpr, w, h, scale, ox: (w - W * scale) / 2, oy: (h - H * scale) / 2 };
}

let tileLayer = null, tileKey = '';
function paintTiles(shaking) {
  const { dpr, scale } = layout, k = scale * dpr;
  // Bordas em pixels inteiros da tela: cada bloco começa onde o anterior termina, sem fresta em escala quebrada.
  const px = (v) => Math.round(v * k);
  if (!tileLayer) tileLayer = document.createElement('canvas');
  tileLayer.width = px(W);
  tileLayer.height = px(H);
  const g = tileLayer.getContext('2d');
  g.fillStyle = GROUP_BG[Math.floor(Math.min(index, levels.length - 1) / 5) % GROUP_BG.length];
  g.fillRect(0, 0, tileLayer.width, tileLayer.height);
  const block = (x, y, bw, bh) => g.fillRect(px(x), px(y), px(x + bw) - px(x), px(y + bh) - px(y));
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const tile = sim.tiles[r * COLS + c], x = c * 16 + (shaking.get(r * COLS + c) ?? 0), y = r * 16;
      if (tile === SOLID) {
        g.fillStyle = BLOCK;
        block(x, y, 16, 16);
        if (r === 0 || sim.tiles[(r - 1) * COLS + c] !== SOLID) {
          g.fillStyle = BLOCK_TOP;
          block(x, y, 16, 3);
        }
      } else if (tile === SPIKE) {
        g.fillStyle = SPIKE_RED;
        g.beginPath();
        for (const dx of [0, 8]) { g.moveTo(px(x + dx), px(y + 16)); g.lineTo(px(x + dx + 4), px(y + 6)); g.lineTo(px(x + dx + 8), px(y + 16)); }
        g.fill();
      }
    }
  }
}

function drawDoor(x, y, alpha = 1) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = DOOR;
  ctx.fillRect(x + 1, y, 14, 32);
  ctx.fillStyle = DOOR_IN;
  ctx.fillRect(x + 4, y + 3, 8, 29);
  ctx.fillStyle = DOOR;
  ctx.fillRect(x + 9, y + 17, 2, 2);
  ctx.globalAlpha = 1;
}

function render() {
  const { dpr, w, h, scale } = layout;
  // Tremor da morte: desloca o mundo inteiro por alguns quadros.
  const ox = layout.ox + (shake ? ((shake * 13) % 7) - 3 : 0), oy = layout.oy + (shake ? ((shake * 7) % 5) - 2 : 0);
  const world = () => ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#11151f';
  ctx.fillRect(0, 0, w, h);
  if (!sim) return;
  // Blocos que vão cair ou sumir tremem antes (aviso honesto).
  const shaking = new Map();
  for (const tr of sim.traps) {
    if (tr.firedAt < 0 || !['fallingFloor', 'vanishPlatform'].includes(tr.type)) continue;
    const age = sim.frame - tr.firedAt, delay = tr.delay ?? (tr.type === 'vanishPlatform' ? 30 : 12);
    if (age < delay) for (const [c, r] of tr.cells) shaking.set(r * COLS + c, ((age * 7) % 3) - 1);
  }
  // Fundo e blocos numa camada guardada, refeita só quando o mapa muda: redesenhar as 576 casas
  // a cada quadro pesava num celular fraco.
  const key = `${scale}|${dpr}|${index}|${shaking.size ? sim.frame : ''}|${sim.tiles.join('')}`;
  if (key !== tileKey) {
    paintTiles(shaking);
    tileKey = key;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(tileLayer, Math.round(ox * dpr), Math.round(oy * dpr));
  world();

  // Legenda escrita na fase (pegadinha 10): antes é só texto; depois do gatilho vira bloco com o texto em cima.
  for (const tr of sim.traps) {
    if (tr.type !== 'captionBlock') continue;
    const cs = tr.cells.map(([c]) => c), x0 = Math.min(...cs) * 16, x1 = (Math.max(...cs) + 1) * 16, y = tr.cells[0][1] * 16;
    ctx.font = '700 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = tr.firedAt >= 0 ? '#ffffff' : '#ffd35c';
    ctx.fillText(tr.text[lang], (x0 + x1) / 2, y + 8.5);
  }

  // Porta falsa desenhada como porta normal; a verdadeira, quase apagada.
  if (sim.fakeDoor) {
    drawDoor(sim.fakeDoor.x / PX, sim.fakeDoor.y / PX);
    drawDoor(sim.door.x / PX, sim.door.y / PX, 0.18);
  } else {
    drawDoor(sim.door.x / PX, sim.door.y / PX);
  }

  if (sim.status !== 'dead') {
    const px = sim.x / PX, py = sim.y / PX;
    ctx.fillStyle = '#fff';
    ctx.fillRect(px, py, 12, 12);
    ctx.fillStyle = '#11151f';
    const eye = facing > 0 ? 5 : 2, ey = sim.flipped ? 5 : 3; // de cabeça para baixo, os olhos descem
    ctx.fillRect(px + eye, py + ey, 2, 4);
    ctx.fillRect(px + eye + 4, py + ey, 2, 4);
  } else {
    ctx.fillStyle = `rgba(255,92,92,${(0.25 * timer) / RESTART_FRAMES})`;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.fillStyle = '#fff';
  for (const p of particles) {
    ctx.globalAlpha = p.life / 24;
    ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
  }
  ctx.globalAlpha = 1;
}

function renderHud() {
  $('#level').textContent = index < levels.length ? t.level(current().id) : '';
  $('#deaths').textContent = `💀 ${total()}`;
  $('#mute').textContent = S.muted ? '🔇' : '🔊';
  $('#mute').setAttribute('aria-label', S.muted ? t.unmute : t.mute);
}

// ---------- laço com passo fixo ----------

let last = performance.now(), acc = 0;
const rotateAsked = matchMedia('(orientation: portrait) and (pointer: coarse)');
function frame(now) {
  acc += Math.min(now - last, 250);
  last = now;
  if (manual || paused || document.hidden || rotateAsked.matches) acc = 0;
  while (acc >= STEP_MS) { tick(); acc -= STEP_MS; }
  render();
  requestAnimationFrame(frame);
}

// ---------- entrada ----------

const KEYS = { ArrowLeft: LEFT, KeyA: LEFT, ArrowRight: RIGHT, KeyD: RIGHT, Space: JUMP, KeyW: JUMP, ArrowUp: JUMP };
addEventListener('keydown', (e) => {
  audio.unlock();
  if (document.querySelector('dialog[open]') || e.target.closest?.('button')) return;
  if (KEYS[e.code]) { e.preventDefault(); keys.add(KEYS[e.code]); $('#keys-hint').hidden = true; }
  if (e.code === 'Escape' && index < levels.length) openMenu();
  if (DEV && e.code === 'KeyR' && lastWin) download(lastWin);
});
addEventListener('keyup', (e) => keys.delete(KEYS[e.code]));
addEventListener('blur', () => keys.clear());

// Botões de toque: só aparecem depois do primeiro toque na tela (notebook com tela de toque não ganha botão à toa).
addEventListener('pointerdown', (e) => {
  audio.unlock();
  if (e.pointerType === 'touch' && !document.body.classList.contains('touch')) {
    document.body.classList.add('touch');
    resize();
  }
});
for (const [id, bit] of [['#t-left', LEFT], ['#t-right', RIGHT], ['#t-jump', JUMP]]) {
  const b = $(id);
  b.addEventListener('pointerdown', (e) => {
    try { b.setPointerCapture(e.pointerId); } catch { /* ponteiro já sumiu: segue sem captura */ }
    touch.add(bit);
  });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => touch.delete(bit));
}

function download(win) {
  const frames = win.runs.reduce((sum, [, n]) => sum + n, 0);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([`${JSON.stringify({ ...win, frames })}\n`], { type: 'application/json' }));
  a.download = `${String(win.level).padStart(2, '0')}.solution.json`;
  a.click();
}

// Botão clicado devolve o foco: senão setas e espaço iriam para ele e não para o jogo.
document.addEventListener('click', (e) => e.target.closest?.('#hud button, #offers button, #end button')?.blur());
$('#menu-btn').onclick = openMenu;
$('#mute').onclick = () => { S.muted = !S.muted; audio.setMuted(S.muted); save(S); renderHud(); };
document.querySelectorAll('.share').forEach((b) => { b.onclick = onShare; });
document.querySelectorAll('.open-levels').forEach((b) => { b.onclick = openLevels; });
document.querySelectorAll('dialog .close').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });
document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t[el.dataset.t]; });
document.querySelector('#end .share').textContent = t.share;
document.querySelector('#end .open-levels').textContent = t.levels;

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { audio.pause(); platform.gameplayStop(); }
  else { audio.resume(); if (!paused && index < levels.length) platform.gameplayStart(); }
});
addEventListener('resize', resize);
addEventListener('pagehide', () => platform.track('session_end'));

document.documentElement.lang = lang;
document.title = t.title;
canvas.setAttribute('aria-label', t.gameLabel);
$('#keys-hint').textContent = t.keysHint;
$('#rotate').textContent = t.rotate;
$('#menu-btn').setAttribute('aria-label', t.menu);
$('#t-left').setAttribute('aria-label', t.left);
$('#t-right').setAttribute('aria-label', t.right);
$('#t-jump').setAttribute('aria-label', t.jump);
if (DEV) { $('#dev').hidden = false; $('#dev').textContent = t.devHint; }

// Gancho para os testes automatizados (pasta e2e): passo manual, quadro a quadro.
window.pe = {
  manual() { manual = true; },
  advance(n) { for (let i = 0; i < n; i++) tick(); },
  get level() { return index < levels.length ? current().id : null; },
  get deaths() { return total(); },
  get status() { return sim.status; },
  get frame() { return sim.frame; },
  get x() { return sim.x; },
  get ended() { return index >= levels.length; },
  get paused() { return paused; },
  autoplay(runs) { script = { list: runs.flatMap(([mask, n]) => Array(n).fill(mask)), i: 0 }; },
};

resize();
audio.setMuted(S.muted === true);
await platform.init();
platform.track('session_start', { session: S.sessions });
startLevel(Math.min(Math.max(Number(S.level) || 0, 0), levels.length - 1));
requestAnimationFrame(frame);
