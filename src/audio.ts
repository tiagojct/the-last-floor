// All sound is made here. Nothing plays before the first key or tap.
import type { Ending } from './state.ts';

export interface CreationLevels {
  wind: number; // 7
  people: number; // 6
  birds: number; // 5
  moon: number; // 4
  trees: number; // 3
  sky: number; // 2
}

const SILENT_WORLD: CreationLevels = { wind: 0, people: 0, birds: 0, moon: 0, trees: 0, sky: 0 };

let ctx: AudioContext | null = null;
let master: GainNode;
let hum: GainNode;
let windGain: GainNode;
let city: GainNode;
let tankGain: GainNode;
let birdGain: GainNode;
let moonGain: GainNode;
let leafGain: GainNode;
let skyGain: GainNode;
let whiteBuf: AudioBuffer;
let brownBuf: AudioBuffer;
let muted = false;
let hidden = false;
let suspendTimer: ReturnType<typeof setTimeout> | null = null;
let lastSig = '';

export function unlock(): void {
  if (muted || hidden) return;
  if (ctx) {
    if (ctx.state === 'suspended') void Promise.resolve(ctx.resume()).catch(() => {});
    return;
  }
  const AC = globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.82;
  master.connect(ctx.destination);

  whiteBuf = makeWhite(2);
  brownBuf = makeBrown(4);

  // Floor 1..7 indoor fluorescent ballast hum
  hum = ctx.createGain();
  hum.gain.value = 0;
  const humFilter = ctx.createBiquadFilter();
  humFilter.type = 'lowpass';
  humFilter.frequency.value = 360;
  for (const [f, g] of [[50, 0.46], [100, 0.28], [150.35, 0.1]] as const) {
    const o = ctx.createOscillator();
    const og = ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.value = f;
    og.gain.value = g;
    o.connect(og).connect(humFilter);
    o.start();
  }
  humFilter.connect(hum).connect(master);

  // Layer 7 (Day 7): high night wind across the roofs
  windGain = ctx.createGain();
  windGain.gain.value = 0;
  const windSrc = ctx.createBufferSource();
  windSrc.buffer = whiteBuf;
  windSrc.loop = true;
  const windBp = ctx.createBiquadFilter();
  windBp.type = 'bandpass';
  windBp.frequency.value = 520;
  windBp.Q.value = 0.85;
  windSrc.connect(windBp).connect(windGain).connect(master);
  windSrc.start();

  // Layer 6 (Day 6): distant city traffic and human murmur
  city = ctx.createGain();
  city.gain.value = 0;
  const src = ctx.createBufferSource();
  src.buffer = brownBuf;
  src.loop = true;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 220;
  src.connect(lp).connect(city).connect(master);
  src.start();

  // Layer 5 (Day 5): fifth-floor aquarium pump murmur
  tankGain = ctx.createGain();
  tankGain.gain.value = 0;
  const tankSrc = ctx.createBufferSource();
  tankSrc.buffer = whiteBuf;
  tankSrc.loop = true;
  const tankFilter = ctx.createBiquadFilter();
  tankFilter.type = 'bandpass';
  tankFilter.frequency.value = 640;
  tankFilter.Q.value = 2.4;
  tankSrc.connect(tankFilter).connect(tankGain).connect(master);
  // Layer 5 (Day 5): the birds on the wires, a thin high shimmer from the same noise source
  birdGain = ctx.createGain();
  birdGain.gain.value = 0;
  const birdBp = ctx.createBiquadFilter();
  birdBp.type = 'bandpass';
  birdBp.frequency.value = 3900;
  birdBp.Q.value = 4.6;
  tankSrc.connect(birdBp).connect(birdGain).connect(master);
  tankSrc.start(0, 0.4);

  // Layer 4 (Day 4): crystalline silver lunar overtone
  moonGain = ctx.createGain();
  moonGain.gain.value = 0;
  for (const [f, g] of [[880, 0.65], [1318.51, 0.35]] as const) {
    const o = ctx.createOscillator();
    const og = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = f;
    og.gain.value = g;
    o.connect(og).connect(moonGain);
    o.start();
  }
  moonGain.connect(master);

  // Layer 3 (Day 3): street leaves rustling in the breeze
  leafGain = ctx.createGain();
  leafGain.gain.value = 0;
  const leafSrc = ctx.createBufferSource();
  leafSrc.buffer = whiteBuf;
  leafSrc.loop = true;
  const leafBp = ctx.createBiquadFilter();
  leafBp.type = 'bandpass';
  leafBp.frequency.value = 2500;
  leafBp.Q.value = 1.9;
  leafSrc.connect(leafBp).connect(leafGain).connect(master);
  leafSrc.start(0, 1.1);

  // Layer 2 (Day 2): open firmament air fifth (collapses when the sky goes flat)
  skyGain = ctx.createGain();
  skyGain.gain.value = 0;
  const skyLp = ctx.createBiquadFilter();
  skyLp.type = 'lowpass';
  skyLp.frequency.value = 310;
  for (const [f, g] of [[110, 0.6], [164.81, 0.4]] as const) {
    const o = ctx.createOscillator();
    const og = ctx.createGain();
    o.type = 'triangle';
    o.frequency.value = f;
    og.gain.value = g;
    o.connect(og).connect(skyLp);
    o.start();
  }
  skyLp.connect(skyGain).connect(master);
  if (ctx.state === 'suspended') void Promise.resolve(ctx.resume()).catch(() => {});
}

function makeWhite(seconds: number): AudioBuffer {
  const b = ctx!.createBuffer(1, Math.floor(ctx!.sampleRate * seconds), ctx!.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

function makeBrown(seconds: number): AudioBuffer {
  const len = Math.floor(ctx!.sampleRate * seconds);
  const b = ctx!.createBuffer(1, len, ctx!.sampleRate);
  const d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    last = 0.97 * last + 0.03 * (Math.random() * 2 - 1);
    d[i] = last * 5.5;
  }
  const fade = 2048;
  for (let i = 0; i < fade; i++) {
    const u = i / fade;
    d[len - fade + i] = d[len - fade + i]! * (1 - u) + d[i]! * u;
  }
  return b;
}

function syncLifecycle(): void {
  if (!ctx) return;
  if (suspendTimer !== null) {
    clearTimeout(suspendTimer);
    suspendTimer = null;
  }
  if (!muted && !hidden) {
    lastSig = '';
    if (ctx.state === 'suspended') void Promise.resolve(ctx.resume()).catch(() => {});
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setTargetAtTime(0.82, ctx.currentTime, 0.03);
  } else {
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
    suspendTimer = setTimeout(() => {
      suspendTimer = null;
      if (ctx && (muted || hidden) && ctx.state === 'running') {
        void Promise.resolve(ctx.suspend()).catch(() => {});
      }
    }, 120);
  }
}

export function setMuted(m: boolean): void {
  if (muted === m) return;
  muted = m;
  syncLifecycle();
}
export const isMuted = () => muted;

export function setHidden(h: boolean): void {
  if (hidden === h) return;
  hidden = h;
  syncLifecycle();
}

function ramp(node: GainNode, val: number, now: number, tc: number): void {
  node.gain.cancelScheduledValues(now);
  node.gain.setTargetAtTime(val, now, tc);
}

/**
 * Six-layer Creation soundscape + indoor ballast hum.
 * Resting by a window (`listen` 0..1) softens indoor hum and lifts the outside world.
 */
export function bed(
  lit: number,
  world: CreationLevels | null,
  time = 0.15,
  tank = 0,
  listen = 0,
  underGlass = false,
): void {
  if (!ctx || muted || hidden) return;
  const w = world ?? SILENT_WORLD;
  const q = (n: number) => Math.round(n * 120);
  const sig = `${q(lit)}|${q(w.wind)}|${q(w.people)}|${q(w.birds)}|${q(w.moon)}|${q(w.trees)}|${q(w.sky)}|${q(tank)}|${q(listen)}|${underGlass ? 1 : 0}|${time}`;
  if (sig === lastSig) return;
  lastSig = sig;

  const now = ctx.currentTime;
  const outBoost = 1 + listen * 0.42;
  const inTrim = 1 - listen * 0.28;

  ramp(hum, lit * 0.046 * inTrim, now, time);
  ramp(windGain, w.wind * 0.016 * outBoost, now, time);
  ramp(city, (0.12 * w.sky + 0.36 * w.people) * outBoost, now, time);
  ramp(birdGain, w.birds * 0.0056 * outBoost, now, time);
  ramp(tankGain, tank * 0.018, now, 0.12);
  ramp(moonGain, w.moon * (underGlass ? 0.0052 : 0.0024) * outBoost, now, time);
  ramp(leafGain, w.trees * (0.25 + 0.75 * w.wind) * 0.0085 * outBoost, now, time);
  ramp(skyGain, w.sky * 0.0075 * outBoost, now, time);
}

function routePan(node: AudioNode, pan: number, t: number): void {
  if (!ctx) return;
  if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
    const p = ctx.createStereoPanner();
    p.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), t);
    node.connect(p).connect(master);
  } else {
    node.connect(master);
  }
}

function burst(
  dur: number, freq: number, gain: number,
  type: BiquadFilterType = 'bandpass', q = 1.2, brown = false, delay = 0, pan = 0,
): void {
  if (!ctx || muted || hidden) return;
  const t = ctx.currentTime + delay;
  const buf = brown ? brownBuf : whiteBuf;
  const s = ctx.createBufferSource();
  s.buffer = buf;
  const maxOff = Math.max(0, buf.duration - dur - 0.02);
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(Math.max(0.0001, gain), t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g);
  routePan(g, pan, t);
  s.start(t, Math.random() * maxOff, dur + 0.02);
}

function tone(
  freq: number, dur: number, gain: number, delay = 0,
  type: OscillatorType = 'sine', endFreq?: number, pan = 0,
): void {
  if (!ctx || muted || hidden) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (endFreq !== undefined) o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.35, dur / 7));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  routePan(g, pan, t);
  o.start(t);
  o.stop(t + dur + 0.05);
}

/** Intimate upright piano with felt rail: warm sine + detuned triangle through a decaying lowpass. */
function felt(freq: number, dur: number, gain: number, delay = 0, pan = 0): void {
  if (!ctx || muted || hidden) return;
  const t = ctx.currentTime + delay;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(Math.min(1400, freq * 3.4), t);
  lp.frequency.exponentialRampToValueAtTime(Math.max(180, freq * 1.15), t + dur);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.018);
  g.gain.exponentialRampToValueAtTime(gain * 0.42, t + Math.min(0.45, dur * 0.25));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

  const o1 = ctx.createOscillator();
  o1.type = 'sine';
  o1.frequency.setValueAtTime(freq, t);

  const o2 = ctx.createOscillator();
  o2.type = 'triangle';
  o2.frequency.setValueAtTime(freq * 1.0012, t);
  const g2 = ctx.createGain();
  g2.gain.value = 0.28;

  o1.connect(lp);
  o2.connect(g2).connect(lp);
  lp.connect(g);
  routePan(g, pan, t);

  o1.start(t);
  o2.start(t);
  o1.stop(t + dur + 0.06);
  o2.stop(t + dur + 0.06);
  burst(0.016, 260, gain * 0.45, 'lowpass', 0.8, true, delay, pan);
}

const NIGHT_MOTIFS: readonly (readonly [freq: number, delay: number, dur: number, pan: number][])[] = [
  [[293.66, 0.08, 2.6, -0.18], [440, 0.65, 2.8, 0.16], [349.23, 1.35, 3.2, -0.05]],
  [[293.66, 0.08, 2.6, -0.2], [392, 0.68, 2.7, 0.18], [329.63, 1.38, 3.2, 0]],
  [[261.63, 0.08, 2.7, -0.15], [392, 0.72, 2.8, 0.2], [329.63, 1.42, 3.3, -0.08]],
  [[220, 0.08, 2.9, -0.22], [349.23, 0.75, 3.0, 0.15], [329.63, 1.5, 3.4, 0.05]],
  [[196, 0.08, 3.1, -0.2], [293.66, 0.8, 3.1, 0.18], [261.63, 1.58, 3.5, -0.06]],
  [[146.83, 0.1, 3.8, -0.15], [220, 0.95, 3.8, 0.15]],
];

export const sfx = {
  step: (empty = false) => {
    burst(0.04, empty ? 540 : 420, 0.22, 'lowpass', 0.8, true);
    if (empty) {
      burst(0.05, 920, 0.055, 'bandpass', 1.8, false, 0.085, -0.25);
      burst(0.06, 680, 0.028, 'bandpass', 1.6, false, 0.175, 0.25);
    }
  },
  stair: () => {
    burst(0.045, 320, 0.28, 'lowpass', 1, true);
    tone(105, 0.05, 0.035, 0, 'triangle', 72);
  },
  sweep: () => {
    burst(0.19, 2100, 0.13, 'bandpass', 1.6);
    burst(0.14, 780, 0.06, 'bandpass', 1.1, false, 0.03);
  },
  water: () => {
    burst(0.32, 1050, 0.11, 'bandpass', 2.1);
    burst(0.36, 1420, 0.09, 'bandpass', 2.4, false, 0.18);
    burst(0.28, 860, 0.08, 'bandpass', 1.8, false, 0.38);
    tone(392, 0.55, 0.022, 0.12, 'sine');
    tone(493.88, 0.65, 0.018, 0.28, 'sine');
  },
  cloth: () => {
    burst(0.24, 980, 0.085, 'bandpass', 1.4, true);
    burst(0.18, 1650, 0.045, 'bandpass', 1.9, false, 0.09);
    tone(587.33, 0.16, 0.012, 0.04, 'sine');
  },
  choice: () => {
    tone(523.25, 0.07, 0.022, 0, 'triangle');
    burst(0.018, 2200, 0.05, 'bandpass', 2.2);
  },
  sailorMotif: () => {
    felt(220, 2.8, 0.032, 0.06, -0.14);
    felt(329.63, 2.9, 0.028, 0.54, 0.16);
    felt(392, 3.2, 0.024, 1.08, 0.06);
  },
  guardMotif: () => {
    felt(174.61, 3.0, 0.034, 0.06, -0.12);
    felt(261.63, 3.0, 0.028, 0.62, 0.12);
  },
  windowBloom: (lightsLeft: number) => {
    const base = 440 + Math.min(8, Math.max(0, lightsLeft)) * 28;
    tone(base, 2.4, 0.015, 0, 'sine', undefined, -0.2);
    tone(base * 1.5, 2.8, 0.011, 0.28, 'sine', undefined, 0.2);
  },
  nightBird: () => {
    const pan = Math.random() > 0.5 ? 0.42 : -0.42;
    tone(1174.66, 0.14, 0.011, 0, 'sine', 1046.5, pan);
    tone(987.77, 0.2, 0.009, 0.19, 'sine', 880, pan);
  },
  holdTension: (p: number) => {
    tone(62 + p * 54, 0.12, 0.03 + p * 0.04, 0, 'triangle');
    burst(0.025, 900 + p * 800, 0.04 * p, 'bandpass', 2.4);
  },
  click: (on = false) => {
    burst(0.022, on ? 2900 : 2200, 0.28, 'bandpass', 2.2);
    tone(on ? 210 : 155, 0.05, 0.09, 0, 'triangle', on ? 260 : 115);
    if (on) tone(1180, 0.08, 0.015, 0.02, 'sine');
  },
  bigSwitch: () => {
    burst(0.07, 1100, 0.45, 'bandpass', 1.4);
    burst(0.28, 180, 0.65, 'lowpass', 0.9, true, 0.02);
    tone(92, 0.55, 0.34, 0, 'triangle', 31);
  },
  cascade: (scope: number) => {
    const count = Math.min(4, scope + 1);
    for (let i = 0; i < count; i++) {
      const d = 0.28 + i * 0.46;
      const pan = (i % 2 === 0 ? -1 : 1) * (0.28 + i * 0.16);
      burst(0.05, 480 - i * 65, 0.14 * (1 - i * 0.18), 'lowpass', 1.1, true, d, pan);
      tone(76 - i * 9, 0.18, 0.06 * (1 - i * 0.18), d, 'triangle', 42, pan);
    }
  },
  lift: () => {
    burst(0.03, 900, 0.12, 'bandpass', 2);
    tone(96, 0.45, 0.05, 0.02, 'triangle', 92);
  },
  liftStop: () => tone(523.25, 0.28, 0.022, 0, 'sine'),
  door: () => {
    burst(0.55, 320, 0.85, 'lowpass', 0.9, true);
    burst(0.04, 1600, 0.12, 'bandpass', 2, false, 0.08);
  },
  match: () => {
    burst(0.09, 2800, 0.32, 'bandpass', 1.8);
    burst(0.65, 520, 0.55, 'lowpass', 0.8, true, 0.07);
    tone(220, 1.6, 0.024, 0.14);
    tone(329.63, 1.9, 0.015, 0.24);
  },
  page: () => burst(0.05, 1900, 0.07, 'bandpass', 1.3),
  gone: () => { tone(392, 0.55, 0.046); tone(293.66, 0.9, 0.042, 0.09); },
  back: () => { tone(293.66, 0.42, 0.036); tone(392, 0.75, 0.042, 0.09); },
  parrot: () => {
    tone(1480, 0.08, 0.028, 0, 'square', 1720);
    tone(1860, 0.13, 0.026, 0.09, 'square', 1560);
  },
  stars: (scope: number) => {
    const notes = [220, 277.18, 329.63, 440, 554.37, 659.25, 880];
    const pans = [-0.35, 0.28, -0.18, 0.4, -0.45, 0.22, 0];
    for (let i = 0; i <= scope + 1; i++)
      tone(notes[i]!, 5.6 - i * 0.28, 0.066 - i * 0.005, i * 0.52, 'sine', undefined, pans[i]);
  },
  nightMotif: (night: number) => {
    const m = NIGHT_MOTIFS[Math.min(night, NIGHT_MOTIFS.length - 1)]!;
    for (const [f, d, dur, pan] of m) felt(f, dur, 0.042, d, pan);
  },
  homeCue: (dark: boolean) => {
    if (dark) {
      felt(146.83, 4.2, 0.04, 0.1, -0.2);
      felt(220, 4.0, 0.036, 0.55, 0.15);
      felt(329.63, 3.8, 0.03, 1.15, -0.05);
      felt(349.23, 4.2, 0.028, 1.85, 0.2);
    } else {
      felt(196, 3.4, 0.034, 0.12, -0.15);
      felt(293.66, 3.4, 0.028, 0.75, 0.15);
    }
  },
  ventilator: () => {
    burst(0.95, 190, 0.055, 'lowpass', 0.9, true, 0);
    tone(62, 0.85, 0.014, 0.05, 'sine', 54);
  },
  endingCoda: (ending: Ending) => {
    if (ending === 'dark') {
      felt(146.83, 5.2, 0.045, 0.15, -0.22);
      felt(220, 5.0, 0.04, 0.75, 0.18);
      felt(293.66, 4.8, 0.036, 1.35, -0.08);
      felt(369.99, 5.4, 0.032, 2.05, 0.22);
    } else if (ending === 'lamp') {
      felt(174.61, 4.8, 0.042, 0.1, -0.2);
      felt(261.63, 4.6, 0.038, 0.65, 0.16);
      felt(329.63, 4.8, 0.034, 1.25, -0.06);
      felt(392, 5.2, 0.03, 1.9, 0.2);
    } else {
      felt(146.83, 4.6, 0.04, 0.1, -0.18);
      felt(220, 4.4, 0.035, 0.7, 0.15);
      felt(261.63, 4.6, 0.032, 1.35, 0);
      felt(146.83, 5.0, 0.038, 2.2, -0.1);
    }
  },
};
