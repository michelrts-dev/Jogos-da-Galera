import { CATALOG, bounds } from './furniture/catalog.js';
import {
  BED, ROAD_Y, DT, DROP_GAP, SETTLE_MAX, TRIP, TRIP_FRAMES,
  createScene, drop, step, isCalm, removeLost, onBed, pileTop, startTrip, tripFrame, tieTop,
} from './sim/headless.js';
import { decodeOrder, ROUND } from './sim/bot.js';
import { DAILY } from './data/daily.js';
import { dayNumber } from './daily.js';
import { mulberry32 } from './rng.js';
import { lang, t } from './strings.js';
import { load, save } from './save.js';
import { shareText, share } from './share.js';
import * as audio from './audio.js';
import * as platform from './platform.js';
import { SHARE_URL } from '../platform.config.js';

const STEP_MS = 1000 / 60;
const TAP_MS = 250, TAP_PX = 10; // toque curto sem arrastar = girar
const FINGER_PX = 80; // no toque, o móvel arrastado fica acima do dedo para o dedo não escondê-lo
const KEY_SPEED = 0.08; // unidades por quadro com a seta apertada
const ZOOM_FRAMES = 30; // zoom rápido quando um móvel cai da caçamba
const BUMP_FRAMES = TRIP.bumps.map((at) => Math.round(at / DT));

const $ = (s) => document.querySelector(s);
const canvas = $('canvas');
const ctx = canvas.getContext('2d');

const S = load();
S.sessions = (Number(S.sessions) || 0) + 1;
if (!S.best || typeof S.best !== 'object') S.best = {};
save(S);

// Rodada do dia: ordem validada pelo robô; fora dos dados, uma ordem da sequência do dia sem validar.
const number = Math.max(1, dayNumber());
const randomOrder = (rng) => Array.from({ length: ROUND }, () => Math.floor(rng() * CATALOG.length));
// shortcut: depois do último dia gravado a ordem não passa pelo robô; regerar os dados antes (o teste avisa 180 dias antes).
const dailyOrder = DAILY[number - 1] ? decodeOrder(DAILY[number - 1][0]) : randomOrder(mulberry32(number));

let mode = 'daily', order, scene, lost, next, held, phase, frames, result, ropeUsed, previewOn, onBedCount, zoom, freeRuns = 0;
const keys = new Set();
const bestKey = () => (mode === 'daily' ? `d${number}` : 'free');

function newRound() {
  order = mode === 'daily' ? dailyOrder : randomOrder(Math.random); // modo livre: ordem nova a cada rodada
  scene = createScene();
  lost = [];
  next = 0;
  held = { x: 0, q: 0 };
  phase = 'aim';
  frames = 0;
  result = null;
  ropeUsed = false;
  previewOn = false;
  zoom = 0;
  $('#score').hidden = true;
  platform.track('level_start', { id: mode === 'daily' ? `daily-${number}` : 'free' });
  platform.gameplayStart();
  renderHud();
}

// Faixa em que o centro do móvel segurado pode ficar: inteiro entre as paredes da caçamba.
function range() {
  const b = bounds(CATALOG[order[next]], held.q);
  return [-BED.half - b.x0 + 0.02, BED.half - b.x1 - 0.02];
}
const clampHeld = () => { const [lo, hi] = range(); held.x = Math.min(hi, Math.max(lo, held.x)); };

function rotate() {
  if (phase !== 'aim') return;
  held.q = (held.q + 1) % 4;
  clampHeld();
}

function release() {
  if (phase !== 'aim') return;
  drop(scene, order[next], held.x, held.q);
  next++;
  phase = 'settle';
  frames = 0;
  renderHud();
}

function go() {
  if (phase !== 'aim' || next === 0) return;
  startTrip(scene);
  onBedCount = scene.items.length;
  phase = 'trip';
  frames = 0;
  renderHud();
}

// Um quadro de jogo (1/60 s).
function tick() {
  if (zoom > 0) zoom--;
  if (phase === 'aim') {
    const dir = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
    if (dir) { held.x += dir * KEY_SPEED; clampHeld(); }
  } else if (phase === 'settle') {
    step(scene);
    frames++;
    if ((frames > 10 && isCalm(scene)) || frames >= SETTLE_MAX) {
      audio.thud();
      lost.push(...removeLost(scene));
      if (next >= order.length) { phase = 'aim'; go(); } else { phase = 'aim'; clampHeld(); }
      renderHud();
    }
  } else if (phase === 'trip') {
    if (BUMP_FRAMES.includes(frames)) audio.bump();
    tripFrame(scene, frames++);
    // Móvel que sai da caçamba: zoom rápido, "boing", contador desce.
    const count = scene.items.filter(({ body }) => onBed(scene, body)).length;
    if (count < onBedCount) { audio.boing(); zoom = ZOOM_FRAMES; onBedCount = count; renderHud(); }
    if (frames >= TRIP_FRAMES) finish();
  }
}

function finish() {
  const kept = scene.items.filter(({ body }) => onBed(scene, body)).map((it) => it.item);
  const points = kept.reduce((sum, i) => sum + CATALOG[i].points, 0);
  const possible = order.reduce((sum, i) => sum + CATALOG[i].points, 0);
  // Caiu = perdido na carga ou caiu no trajeto (o mais valioso aparece no texto de compartilhar).
  const fallen = [...scene.items.filter(({ body }) => !onBed(scene, body)).map((it) => it.item), ...lost];
  result = { kept, fallen, loaded: scene.items.length, points, possible };
  S.best[bestKey()] = Math.max(Number(S.best[bestKey()]) || 0, points);
  save(S);
  phase = 'score';
  if (mode === 'free') freeRuns++;
  audio.horn();
  platform.gameplayStop();
  platform.track('level_complete', { id: mode === 'daily' ? `daily-${number}` : 'free', points, loaded: result.loaded, kept: kept.length });
  $('#result').textContent = t.result(kept.length, order.length);
  $('#kept').textContent = kept.map((i) => CATALOG[i].emoji).join('');
  $('#points').textContent = t.points(points, possible);
  $('#best').textContent = t.best(S.best[bestKey()]);
  $('#countdown').hidden = mode !== 'daily';
  $('#share').hidden = mode !== 'daily';
  $('#switch').textContent = mode === 'daily' ? t.free : t.daily;
  $('#score').hidden = false;
  tickCountdown();
  renderHud();
}

// Contagem até a meia-noite local, quando sai o próximo carreto do dia (o gancho para voltar amanhã).
function tickCountdown() {
  if ($('#score').hidden || mode !== 'daily') return;
  if (Math.max(1, dayNumber()) !== number) return location.reload(); // passou da meia-noite: abre a rodada nova
  const now = new Date(), s = Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now) / 1000);
  $('#countdown').textContent = t.nextIn([Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((v) => String(v).padStart(2, '0')).join(':'));
}
setInterval(tickCountdown, 1000);

function renderHud() {
  $('#title').textContent = mode === 'daily' ? t.round(number) : t.free;
  $('#left').textContent = phase === 'trip' ? t.onBed(onBedCount) : phase === 'score' ? '' : t.left(order.length - next);
  const aiming = phase === 'aim';
  $('#go').hidden = !aiming || next === 0;
  $('#rope').hidden = !aiming || next === 0 || ropeUsed;
  $('#preview').hidden = !aiming || previewOn || next >= order.length - 1;
  $('#hint').hidden = !(aiming && next === 0);
  $('#next3').hidden = !(previewOn && phase !== 'trip' && phase !== 'score');
  $('#next3').textContent = order.slice(next + 1, next + 4).map((i) => CATALOG[i].emoji).join(' ');
  $('#mute').textContent = S.muted ? '🔇' : '🔊';
  $('#mute').setAttribute('aria-label', S.muted ? t.unmute : t.mute);
}

// ---------- ajudas recompensadas, compartilhar, trocar de modo ----------

async function reward(placement) {
  const ok = await platform.showRewarded(placement);
  platform.track('ad_rewarded_shown', { placement });
  if (ok) platform.track('booster_used', { type: placement });
  return ok;
}
$('#rope').onclick = async () => {
  if (ropeUsed || phase !== 'aim' || !(await reward('rope'))) return;
  tieTop(scene);
  ropeUsed = true;
  renderHud();
};
$('#preview').onclick = async () => {
  if (previewOn || !(await reward('preview'))) return;
  previewOn = true;
  renderHud();
};

async function again() {
  // Intersticial só entre rodadas do modo livre, a partir da 3ª da sessão e da 3ª sessão; nunca na rodada do dia.
  if (mode === 'free' && freeRuns >= 3 && S.sessions >= 3) {
    platform.track('ad_interstitial_shown', { placement: 'between_runs' });
    await platform.showInterstitial('between_runs');
  }
  newRound();
}
$('#again').onclick = again;
$('#switch').onclick = () => { mode = mode === 'daily' ? 'free' : 'daily'; newRound(); };

$('#share').onclick = async () => {
  const text = shareText({ t, number, kept: result.kept, total: order.length, points: result.points, fallen: result.fallen, url: SHARE_URL });
  platform.track('share_clicked', { id: `daily-${number}` });
  const how = await share(text);
  if (how === 'copied') toast(t.copied);
  if (how === 'manual') {
    $('#manual textarea').value = text;
    $('#manual').showModal();
    $('#manual textarea').select();
  }
};
function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { el.hidden = true; }, 1600);
}

// ---------- desenho ----------

let view;
function resize() {
  const dpr = devicePixelRatio || 1, w = innerWidth, h = innerHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  // Deitado cabem ~15 unidades de largura e ~12 de altura. Em pé, só a largura da caminhonete (~9,5),
  // com a rua mais para cima: a caçamba fica grande o bastante para mirar com o dedo e sobra céu para a pilha.
  const portrait = h > w;
  view = { dpr, w, h, base: Math.min(w / (portrait ? 9.5 : 15), h / 12), ground: h * (portrait ? 0.75 : 0.9), shift: portrait ? 0.9 : 0 };
}
const scale = () => view.base * (1 + 0.12 * Math.sin((Math.PI * zoom) / ZOOM_FRAMES));
const camX = () => (phase === 'trip' || phase === 'score' ? scene.bed.getPosition().x : 0) + view.shift; // em pé, centra caçamba + cabine
const toScreen = (x, y) => [view.w / 2 + (x - camX()) * scale(), view.ground - (y - ROAD_Y) * scale()];
const toWorldX = (sx) => (sx - view.w / 2) / scale() + camX();
const toWorldY = (sy) => (view.ground - sy) / scale() + ROAD_Y;

// Altura do centro do móvel segurado. Ele sempre cai de DROP_GAP acima da pilha (a física não muda);
// só o desenho sobe para FINGER_PX acima do dedo enquanto um toque arrasta.
function heldY() {
  const bb = bounds(CATALOG[order[next]], held.q), drop = pileTop(scene) + DROP_GAP - bb.y0;
  return press?.fingerY == null ? drop : Math.max(drop, toWorldY(press.fingerY - FINGER_PX) - bb.y0);
}

// Partes de um móvel (ou da caminhonete) no sistema dele; o ctx já está transladado e girado.
function drawParts(parts, color, outline = true) {
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 2 / scale();
  for (const p of parts) {
    ctx.beginPath();
    if (p.type === 'box') ctx.rect(p.x - p.w / 2, p.y - p.h / 2, p.w, p.h);
    else if (p.type === 'circle') ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    else p.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
    if (outline) ctx.stroke();
  }
}

// Detalhes só de desenho (não entram na física): puxador, tela, porta da máquina, fita da caixa...
const b = (w, h, x = 0, y = 0) => ({ type: 'box', w, h, x, y }), c = (r, x = 0, y = 0) => ({ type: 'circle', r, x, y });
// Pá do ventilador: triângulo do miolo (0, 0,3) para fora, no ângulo dado em graus.
function blade(deg) {
  const a = (deg * Math.PI) / 180, p = (d) => [0.17 * Math.cos(a + d), 0.3 + 0.17 * Math.sin(a + d)];
  return { type: 'poly', points: [[0, 0.3], p(-0.35), p(0.35)] };
}
const DECO = {
  fridge: [['#9aa7b0', [b(0.06, 0.35, 0.28, 0.45), b(0.06, 0.25, 0.28, -0.35), b(0.8, 0.03, 0, 0.15)]]],
  tv: [['#3c7dbf', [b(0.95, 0.5, 0, 0.06)]]],
  washer: [['#5d6d7e', [c(0.25, 0, -0.08)]], ['#aed6f1', [c(0.18, 0, -0.08)]]],
  wardrobe: [['#7e5109', [b(0.03, 2.0), c(0.04, -0.1, 0), c(0.04, 0.1, 0)]]],
  box: [['#a77b4f', [b(0.6, 0.08)]]],
  mattress: [['#cfe2f3', [b(2.0, 0.05, 0, 0.06), b(2.0, 0.05, 0, -0.06)]]],
  tub: [['#2e86c1', [b(0.4, 0.08, 0, 0.25)]]],
  bike: [['#555', [c(0.12, -0.5, -0.1), c(0.12, 0.5, -0.1)]]],
  cage: [['#8d6e0f', [b(0.02, 0.4, -0.12, -0.1), b(0.02, 0.4, 0, -0.1), b(0.02, 0.4, 0.12, -0.1)]], ['#e67e22', [c(0.07, 0.05, -0.12)]]],
  sofa: [['#a03c39', [b(0.9, 0.04, -0.45, 0.02), b(0.9, 0.04, 0.45, 0.02)]]],
  chair: [['#e6b07a', [b(0.44, 0.05, 0, 0.03)]], ['#7a3e1f', [b(0.14, 0.06, -0.22, 0.5)]]],
  table: [['#a8743f', [b(1.3, 0.025, 0, 0.31)]], ['#6b4220', [b(0.14, 0.04, -0.6, -0.33), b(0.14, 0.04, 0.6, -0.33)]]],
  fan: [['#d6eaf8', [c(0.2, 0, 0.3)]], ['#2e86c1', [blade(90), blade(210), blade(330)]], ['#1b4f72', [c(0.05, 0, 0.3)]]],
  plant: [['#c0703f', [{ type: 'poly', points: [[-0.2, -0.3], [0.2, -0.3], [0.25, 0.15], [-0.25, 0.15]] }]], ['#a85d33', [b(0.56, 0.07, 0, 0.13)]], ['#24724a', [c(0.11, -0.1, 0.42), c(0.09, 0.13, 0.3)]]],
  gas: [['#f5f5f5', [b(0.35, 0.06, 0, -0.12)]], ['#b03a2e', [b(0.3, 0.04, 0, 0.33)]], ['#7f8c8d', [b(0.08, 0.07, 0, 0.39)]]],
};
function drawItem(item) {
  const def = CATALOG[item];
  drawParts(def.parts, def.color);
  for (const [color, parts] of DECO[def.id] ?? []) drawParts(parts, color, false);
}

// Coloca o ctx no ponto (x, y) do mundo, girado `angle`, com y para cima e 1 unidade = escala.
function place(x, y, angle) {
  const [sx, sy] = toScreen(x, y), { dpr } = view, k = scale();
  ctx.setTransform(dpr * k, 0, 0, -dpr * k, dpr * sx, dpr * sy);
  ctx.rotate(angle);
}

const TRUCK = [
  b(6.3, 0.25, 0, -0.125), // chão da caçamba
  b(0.15, 1.2, -3.075, 0.6), b(0.15, 1.2, 3.075, 0.6),
  b(7.6, 0.45, 0.5, -0.47), // chassi
];
const CAB = [{ type: 'poly', points: [[3.2, -0.25], [4.9, -0.25], [4.9, 0.6], [4.4, 1.5], [3.2, 1.5]] }];
const WINDOW = [{ type: 'poly', points: [[3.5, 0.75], [4.5, 0.75], [4.2, 1.3], [3.5, 1.3]] }];
const WHEELS = [c(0.45, -2, -0.75), c(0.45, 3.7, -0.75)];

function render() {
  const { dpr, w, h } = view;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#8fd3e8';
  ctx.fillRect(0, 0, w, h);
  const [, roadY] = toScreen(0, ROAD_Y), k = scale();
  ctx.fillStyle = '#4b4f54';
  ctx.fillRect(0, roadY, w, h - roadY);
  // Faixas da rua (mostram o movimento) e os quebra-molas na frente da caminhonete em cada horário.
  ctx.fillStyle = '#f2f2f2';
  const dash = 2 * k, off = (((-camX() * k) % dash) + dash) % dash;
  for (let x = off - dash; x < w; x += dash) ctx.fillRect(x, roadY + 0.35 * k, dash / 2, 0.08 * k);
  ctx.fillStyle = '#e5b700';
  for (const at of TRIP.bumps) {
    const [sx] = toScreen(TRIP.speed * (at - TRIP.accel / 2) + 3.7, ROAD_Y);
    ctx.beginPath();
    ctx.ellipse(sx, roadY, 0.5 * k, 0.18 * k, 0, Math.PI, 0);
    ctx.fill();
  }

  const bp = scene.bed.getPosition(), ba = scene.bed.getAngle();
  place(bp.x, bp.y, ba);
  drawParts(WHEELS, '#222');
  drawParts(TRUCK, '#3a6ea5');
  drawParts(CAB, '#3a6ea5');
  drawParts(WINDOW, '#d6eaf8', false);

  for (const { item, body } of scene.items) {
    const p = body.getPosition();
    place(p.x, p.y, body.getAngle());
    drawItem(item);
  }

  // Cordas da ajuda.
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.strokeStyle = '#7a4b16';
  ctx.lineWidth = 3;
  for (let j = scene.world.getJointList(); j; j = j.getNext()) {
    const a = j.getAnchorA(), z = j.getAnchorB(), [ax, ay] = toScreen(a.x, a.y), [zx, zy] = toScreen(z.x, z.y);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(zx, zy); ctx.stroke();
  }

  if (phase === 'aim') {
    const item = CATALOG[order[next]], bb = bounds(item, held.q), y = heldY();
    // Linha tracejada até onde o móvel vai cair.
    const [gx, gy] = toScreen(held.x, y + bb.y0), [, by] = toScreen(0, 0);
    ctx.strokeStyle = 'rgba(29,42,51,0.6)';
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx, by); ctx.stroke();
    ctx.setLineDash([]);
    place(held.x, y, (held.q * Math.PI) / 2);
    ctx.globalAlpha = 0.9;
    drawItem(order[next]);
    ctx.globalAlpha = 1;
  }
}

// ---------- laço com passo fixo ----------

let last = performance.now(), acc = 0, manual = false;
function frame(now) {
  acc += Math.min(now - last, 250);
  last = now;
  if (manual || document.hidden || document.querySelector('dialog[open]')) acc = 0;
  while (acc >= STEP_MS) { tick(); acc -= STEP_MS; }
  render();
  requestAnimationFrame(frame);
}

// ---------- entrada ----------

// Arrastar mira; toque curto sem arrastar gira; soltar depois de arrastar larga.
let press = null;
canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  if (phase !== 'aim') return;
  canvas.setPointerCapture(e.pointerId);
  press = { x: e.clientX, y: e.clientY, at: performance.now(), moved: false, touch: e.pointerType === 'touch' };
});
canvas.addEventListener('pointermove', (e) => {
  if (!press || phase !== 'aim') return;
  if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > TAP_PX) press.moved = true;
  if (press.moved) { held.x = toWorldX(e.clientX); clampHeld(); if (press.touch) press.fingerY = e.clientY; }
});
canvas.addEventListener('pointerup', () => {
  if (!press) return;
  const tap = !press.moved && performance.now() - press.at < TAP_MS;
  press = null;
  if (tap) rotate();
  else if (phase === 'aim') release();
});
canvas.addEventListener('pointercancel', () => { press = null; });

addEventListener('keydown', (e) => {
  audio.unlock();
  if (e.target.closest?.('button, textarea') || document.querySelector('dialog[open]')) return;
  if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') { e.preventDefault(); keys.add(e.code); }
  else if (e.code === 'KeyR') rotate();
  else if (e.code === 'Space') { e.preventDefault(); release(); }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

// Botão clicado devolve o foco: senão setas e espaço iriam para ele e não para o jogo.
document.addEventListener('click', (e) => e.target.closest?.('#actions button, #score button, #hud button')?.blur());
$('#go').onclick = go;
$('#mute').onclick = () => { S.muted = !S.muted; audio.setMuted(S.muted); save(S); renderHud(); };
document.querySelector('#manual .close').onclick = () => $('#manual').close();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { audio.pause(); platform.gameplayStop(); }
  else { audio.resume(); if (phase !== 'score') platform.gameplayStart(); }
});
addEventListener('resize', resize);
addEventListener('pagehide', () => platform.track('session_end'));

document.documentElement.lang = lang;
document.title = t.title;
canvas.setAttribute('aria-label', t.gameLabel);
$('#go').textContent = t.go;
$('#again').textContent = t.again;
$('#share').textContent = t.share;
$('#hint').textContent = t.hint;
$('#rope').textContent = t.rope(platform.hasAds);
$('#preview').textContent = t.preview(platform.hasAds);
$('#copy-label').textContent = t.copyManual;
document.querySelector('#manual .close').textContent = t.close;

// Gancho para os testes automatizados (pasta e2e).
window.cm = {
  get phase() { return phase; },
  get next() { return next; },
  get held() { return { ...held }; },
  get heldBottom() { return toScreen(0, heldY() + bounds(CATALOG[order[next]], held.q).y0)[1]; },
  get result() { return result; },
  get order() { return order; },
  get mode() { return mode; },
  get onBed() { return onBedCount; },
  get ropes() { let n = 0; for (let j = scene.world.getJointList(); j; j = j.getNext()) n++; return n; },
  toScreen: (x, y) => toScreen(x, y),
  manual(on = true) { manual = on; },
  aim(x, q) { held = { x, q }; clampHeld(); },
  advance(n) { for (let i = 0; i < n; i++) tick(); },
};

resize();
audio.setMuted(S.muted === true);
await platform.init();
platform.track('session_start', { session: S.sessions });
newRound();
requestAnimationFrame(frame);
