// Sons gerados com WebAudio, sem arquivos. Só começa depois do primeiro toque ou tecla (regra dos navegadores).
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21]; // pentatônica: uma nota por cor, nunca desafina junto
const BASE = 392; // sol
let ctx = null, muted = false;

const freq = (c) => BASE * 2 ** (SCALE[c] / 12);

export function unlock() {
  if (!ctx) {
    try { ctx = new AudioContext(); } catch { return; }
  }
  // No iOS o contexto fica 'interrupted' depois de ligação ou troca de app e só volta com um gesto.
  if (!muted && !document.hidden && ctx.state !== 'running') ctx.resume();
}

export function setMuted(value) {
  muted = value;
  if (ctx) (muted ? ctx.suspend() : ctx.resume());
}

export const pause = () => ctx?.suspend();
export const resume = () => { if (!muted) ctx?.resume(); };

function tone(f, start, dur, vol) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'triangle';
  o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol, start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(ctx.destination);
  o.start(start);
  o.stop(start + dur + 0.05);
}

// Par ligado: duas notas subindo, na nota da cor.
export function connect(c) {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  tone(freq(c), t, 0.16, 0.14);
  tone(freq(c) * 1.5, t + 0.07, 0.24, 0.1);
}

// Vitória: as notas das cores na ordem em que acendem (mesmo ritmo da animação).
export function win(order, stepMs) {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  order.forEach((c, i) => tone(freq(c) * 2, t + (i * stepMs) / 1000, 0.35, 0.1));
}
