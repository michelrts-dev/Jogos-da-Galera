// Sons gerados com WebAudio, sem arquivos. Só começa depois do primeiro toque ou tecla (regra dos navegadores).
let ctx = null, muted = false;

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

const ready = () => ctx && !muted && ctx.state === 'running';

function tone(type, from, to, dur, vol) {
  const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export const jump = () => ready() && tone('square', 330, 520, 0.09, 0.05);
export const trap = () => ready() && tone('triangle', 220, 90, 0.25, 0.12);
export const door = () => ready() && (tone('triangle', 520, 1040, 0.25, 0.1), tone('sine', 780, 1560, 0.3, 0.06));

// "Plop": ruído curto com um grave caindo por baixo.
export function plop() {
  if (!ready()) return;
  const t = ctx.currentTime, len = Math.floor(ctx.sampleRate * 0.12), buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = buf;
  g.gain.setValueAtTime(0.18, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  src.connect(g).connect(ctx.destination);
  src.start(t);
  tone('sine', 180, 60, 0.15, 0.2);
}
