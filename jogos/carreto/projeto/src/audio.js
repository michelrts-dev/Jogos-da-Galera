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

function tone(type, from, to, dur, vol, delay = 0) {
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export const thud = () => ready() && tone('sine', 140, 50, 0.18, 0.25); // móvel assentou
export const bump = () => ready() && (tone('square', 90, 60, 0.12, 0.12), tone('sine', 70, 40, 0.2, 0.2, 0.08)); // quebra-molas
export const boing = () => ready() && tone('triangle', 180, 720, 0.35, 0.15); // móvel caiu da caçamba
export const horn = () => ready() && (tone('square', 392, 392, 0.18, 0.08), tone('square', 330, 330, 0.3, 0.08, 0.22)); // chegou
