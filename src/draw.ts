import { GROUND, H, LAMP_X, LEVEL, THINGS, W, X0, X1, floorY } from './layout.ts';
import { FLOORS, LAST_NIGHT, lightsOn, rng, type Floor, type Game } from './state.ts';

type C = CanvasRenderingContext2D;
const R = (c: C, col: string, x: number, y: number, w: number, h: number) => {
  c.fillStyle = col;
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
};
const clamp = (v: number) => Math.max(0, Math.min(1, v));

function parseHex(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixHex(off: string, on: string, t: number): string {
  if (t <= 0.01) return off;
  if (t >= 0.99) return on;
  const [r0, g0, b0] = parseHex(off);
  const [r1, g1, b1] = parseHex(on);
  const r = Math.round(r0 + (r1 - r0) * t);
  const g = Math.round(g0 + (g1 - g0) * t);
  const b = Math.round(b0 + (b1 - b0) * t);
  return `rgb(${r},${g},${b})`;
}

/** How much of each part of the world is there, 0 to 1. One part for each floor from 7 to 2. */
export interface World {
  wind: number; // 7: the clouds, smoke, snow and flag move
  people: number; // 6
  birds: number; // 5
  moon: number; // 4
  trees: number; // 3
  sky: number; // 2: the colour of the sky
  drift: number; // how far the clouds and smoke have gone
  tram: number; // how far the tram has gone
  snow: number; // how far winter snow has fallen
}
export const fullWorld = (): World => ({
  wind: 1, people: 1, birds: 1, moon: 1, trees: 1, sky: 1, drift: 0, tram: 0, snow: 0,
});

export interface Focus {
  floor: Floor;
  x: number;
  y?: number;
}

export interface Mote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  a: number;
  col?: string;
}

export interface WetPatch {
  floor: Floor;
  x: number;
  a: number;
}

export interface BuildingView {
  moon?: number;
  liftY?: number;
  inLift?: boolean;
  focus?: Focus | null;
  motes?: readonly Mote[];
  wet?: readonly WetPatch[];
  lum?: Partial<Record<Floor, number>>;
  unread?: ReadonlySet<string>;
  breakerSpark?: number;
  doorSpin?: number;
  cleanerFloor?: Floor;
  cleanerX?: number;
  holdProgress?: number;
}

// ---- the town and the sky -------------------------------------------------

type RoofKind = 'flat' | 'gable' | 'mansard' | 'spire' | 'tank';
interface Win { x: number; y: number; rank: number; delay: number; col: string; phase: number; blind: boolean }
interface Block {
  x: number; y: number; w: number; col: string; far: boolean;
  chimney: number; cap: number; roof: RoofKind; escape: boolean;
}
interface Star { x: number; y: number; a: number; need: number; big: boolean; warm: boolean }
interface Flake { x: number; y: number; vy: number; vx: number; a: number }

const blocks: Block[] = [];
const wins: Win[] = [];
const stars: Star[] = [];
const band: { x: number; y: number; a: number }[] = [];
const clouds: { x: number; y: number; w: number; v: number }[] = [];
const flakes: Flake[] = [];
const farHill: number[] = [];
const nearHill: number[] = [];
let flag = { x: 400, y: 190 };
{
  const r = rng(7);
  const cols = ['#f4ca78', '#eba957', '#e6dfc2', '#9ec2de'];
  for (let x = 0; x <= W; x++) {
    farHill.push(Math.round(161 + Math.sin(x * 0.017 + 0.6) * 11 + Math.sin(x * 0.043 + 2.1) * 5));
    nearHill.push(Math.round(173 + Math.sin(x * 0.023 + 2.4) * 9 + Math.cos(x * 0.051 + 0.8) * 4));
  }
  let spirePlaced = false;
  for (let x = -4; x < W; ) {
    const w = Math.round(16 + r() * 26);
    const y = Math.round(168 + r() * 40);
    let roof: RoofKind = 'flat';
    const pick = r();
    if (!spirePlaced && x > 64 && x < 120) {
      roof = 'spire';
      spirePlaced = true;
    } else if (pick > 0.72 && w >= 20) roof = 'gable';
    else if (pick > 0.48 && w >= 22) roof = 'mansard';
    blocks.push({
      x, y, w, col: '#131a2e', far: true,
      chimney: r() > 0.6 ? Math.round(4 + r() * (w - 8)) : 0,
      cap: roof === 'flat' && r() > 0.65 ? Math.round(w * 0.45) : 0,
      roof, escape: false,
    });
    x += w + Math.round(r() * 3);
  }
  let tankPlaced = false;
  for (const [from, to] of [[-6, X0 - 12], [X1 + 12, W + 4]] as const) {
    for (let x = from; x < to; ) {
      const w = Math.round(Math.min(24 + r() * 22, Math.max(14, to - x)));
      const y = Math.round(178 + r() * 44);
      const pick = r();
      let roof: RoofKind = 'flat';
      if (!tankPlaced && x > 30 && x < 110 && w >= 24) {
        roof = 'tank';
        tankPlaced = true;
      } else if (pick > 0.68 && w >= 20) roof = 'mansard';
      else if (pick > 0.44 && w >= 18) roof = 'gable';
      blocks.push({
        x, y, w, col: '#0e1424', far: false,
        chimney: r() > 0.48 ? Math.round(4 + r() * (w - 9)) : 0,
        cap: roof === 'flat' && r() > 0.6 ? Math.round(w * 0.4) : 0,
        roof, escape: y < 196 && w >= 24 && r() > 0.45,
      });
      x += w + 2;
    }
  }
  for (const b of blocks) {
    const gap = b.far ? 6 : 8;
    for (let y = b.y + 5; y < GROUND - 8; y += gap)
      for (let x = b.x + 3; x < b.x + b.w - 4; x += gap) {
        if (r() > (b.far ? 0.42 : 0.54)) continue;
        const near = Math.min(Math.abs(x - X0), Math.abs(x - X1));
        const delay = clamp(near / 210) * 0.48;
        wins.push({
          x, y, rank: b.far ? 2 : near < 46 ? 0 : 1, delay,
          col: cols[Math.floor(r() * cols.length)]!, phase: r() * 40,
          blind: !b.far && r() > 0.62,
        });
      }
  }
  for (let i = 0; i < 540; i++)
    stars.push({
      x: r() * W, y: r() * 225, a: 0.25 + r() * 0.75,
      need: r() * r() * 6, big: r() > 0.93, warm: r() > 0.78,
    });
  for (let i = 0; i < 2600; i++) {
    const t = r();
    const spread = (r() + r() + r() - 1.5) * 42;
    band.push({ x: t * W, y: 28 + t * 150 + spread, a: 0.05 + 0.19 * r() * (1 - Math.abs(spread) / 70) });
  }
  for (let i = 0; i < 6; i++)
    clouds.push({ x: r() * (W + 140), y: 64 + r() * 74, w: 42 + r() * 46, v: 2.1 + r() * 2.3 });
  const sr = rng(31);
  for (let i = 0; i < 46; i++)
    flakes.push({
      x: sr() * W, y: sr() * GROUND,
      vy: 5.5 + sr() * 6.5, vx: 3.5 + sr() * 4.5, a: 0.35 + sr() * 0.5,
    });
  const roofs = blocks.filter((b) => !b.far && b.x > X1 + 24 && b.x + b.w < W - 8);
  const top = roofs.reduce((a, b) => (b.y < a.y ? b : a), roofs[0]!);
  flag = { x: Math.round(top.x + top.w / 2), y: Math.round(top.y) };
}

function light(c: C, x: number, y: number, r: number, col: string): void {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, col);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}

/** Ordered 1x1 checkerboard dither seam between horizontal VGA sky bands. */
function ditherSeam(c: C, y: number, col: string, x0 = 0, x1 = W): void {
  c.fillStyle = col;
  for (let x = x0; x < x1; x += 2) {
    c.fillRect(x, y - ((x >> 1) & 1), 1, 1);
  }
}

function drawBandDirect(c: C, a: number): void {
  for (let i = 0; i <= 12; i++) light(c, (i * W) / 12, 28 + (i * 150) / 12, 64, `rgba(130,148,208,${0.055 * a})`);
  for (const p of band) {
    c.fillStyle = `rgba(194,206,240,${p.a * a})`;
    c.fillRect(p.x | 0, p.y | 0, 1, 1);
  }
}

let bandCanvas: OffscreenCanvas | HTMLCanvasElement | null | false = null;

function getBandCanvas(): OffscreenCanvas | HTMLCanvasElement | null {
  if (bandCanvas !== null) return bandCanvas || null;
  let surface: OffscreenCanvas | HTMLCanvasElement | null = null;
  if (typeof OffscreenCanvas !== 'undefined') {
    surface = new OffscreenCanvas(W, H);
  } else if (typeof HTMLCanvasElement !== 'undefined' && typeof document !== 'undefined') {
    const el = document.createElement('canvas');
    if (el instanceof HTMLCanvasElement) {
      el.width = W;
      el.height = H;
      surface = el;
    }
  }
  const bc = surface?.getContext('2d') as C | null;
  if (!surface || !bc) {
    bandCanvas = false;
    return null;
  }
  drawBandDirect(bc, 1);
  bandCanvas = surface;
  return surface;
}

/** d: how far the dark has gone, 0 (none) to 6 (all of the night side). */
export function sky(c: C, d: number, t: number, still: boolean, w: World): void {
  const deep = clamp(d / 5);
  const skyAmt = w.sky * (1 - deep * 0.85);
  const zCol = mixHex('#03050c', '#060a18', skyAmt);
  const uCol = mixHex('#050813', '#0b132b', skyAmt);
  const mCol = mixHex('#070b18', '#131f3f', skyAmt);
  const lCol = mixHex('#080d1b', '#1e2747', skyAmt);
  R(c, zCol, 0, 0, W, 52);
  R(c, uCol, 0, 52, W, 46);
  R(c, mCol, 0, 98, W, 44);
  R(c, lCol, 0, 142, W, H - 142);
  if (skyAmt > 0.22) {
    ditherSeam(c, 52, uCol);
    ditherSeam(c, 98, mCol);
    ditherSeam(c, 142, lCol);
  }

  const flat = (1 - w.sky) * clamp(1 - d * 0.65);
  if (flat > 0) {
    c.globalAlpha = flat;
    R(c, '#121318', 0, 0, W, H);
    c.globalAlpha = 1;
  }

  const glow = clamp(4 - d) * w.sky;
  if (glow > 0) {
    const g = c.createLinearGradient(0, 68, 0, 198);
    g.addColorStop(0, 'rgba(42,36,68,0)');
    g.addColorStop(0.52, `rgba(92,62,88,${0.26 * glow})`);
    g.addColorStop(0.82, `rgba(154,90,78,${0.44 * glow})`);
    g.addColorStop(1, `rgba(196,122,76,${0.62 * glow})`);
    c.fillStyle = g;
    c.fillRect(0, 68, W, 132);
  }

  if (d > 3) {
    const a = Math.min(1, (d - 3) / 3);
    const cached = typeof c.drawImage === 'function' ? getBandCanvas() : null;
    if (cached) {
      const prev = c.globalAlpha;
      c.globalAlpha = prev * a;
      c.drawImage(cached, 0, 0);
      c.globalAlpha = prev;
    } else {
      drawBandDirect(c, a);
    }
  }
  for (let i = 0; i < stars.length; i++) {
    const s = stars[i]!;
    const on = clamp(d + 0.14 - s.need);
    if (on <= 0) continue;
    const tw = still ? 1 : 0.8 + 0.2 * Math.sin(t * 1.6 + i);
    const rgb = s.warm ? '255,236,214' : '226,235,255';
    c.fillStyle = `rgba(${rgb},${s.a * on * tw})`;
    c.fillRect(s.x | 0, s.y | 0, 1, 1);
    if (s.big && d > 2) {
      c.fillStyle = `rgba(${rgb},${0.3 * on * tw})`;
      c.fillRect((s.x | 0) - 1, s.y | 0, 3, 1);
      c.fillRect(s.x | 0, (s.y | 0) - 1, 1, 3);
    }
  }

  const hillT = clamp(1 - d / 4) * w.sky;
  const fhCol = mixHex('#060913', '#121a30', hillT);
  const fhRim = mixHex('#0a0f1e', '#1d2947', hillT);
  c.fillStyle = fhCol;
  for (let x = 0; x < W; x += 3) {
    const fy = farHill[x]!;
    c.fillRect(x, fy, 3, GROUND - fy);
  }
  c.fillStyle = fhRim;
  for (let x = 0; x < W; x += 4) c.fillRect(x, farHill[x]!, 3, 1);

  const nhCol = mixHex('#080b15', '#0e1528', hillT);
  const nhRim = mixHex('#0c1120', '#18233d', hillT);
  c.fillStyle = nhCol;
  for (let x = 0; x < W; x += 3) {
    const ny = nearHill[x]!;
    c.fillRect(x, ny, 3, GROUND - ny);
  }
  c.fillStyle = nhRim;
  for (let x = 0; x < W; x += 6) c.fillRect(x, nearHill[x]!, 3, 1);

  const ca = (0.18 + 0.82 * clamp(4 - d)) * (0.35 + 0.65 * w.sky);
  if (ca > 0.04) {
    c.globalAlpha = ca * 0.52;
    for (const cl of clouds) {
      const x = Math.round(((((cl.x + w.drift * cl.v) % (W + 140)) + W + 140) % (W + 140)) - 90);
      const y = Math.round(cl.y);
      const cw = Math.round(cl.w);
      // Billowing LucasArts cloud: dark indigo belly, dusty plum body, silver-rose moonlit crown
      R(c, '#3d3652', x + 6, y - 3, cw - 14, 2);
      R(c, '#3d3652', x + 12, y - 5, Math.max(8, cw - 28), 2);
      R(c, '#6e5c73', x + 13, y - 5, Math.max(6, cw - 30), 1);
      R(c, '#2b263d', x + 2, y - 1, cw - 4, 3);
      R(c, '#1c192b', x, y + 1, cw, 2);
    }
    c.globalAlpha = 1;
  }

  if (w.birds > 0.02 && d < 1.5) {
    c.globalAlpha = w.birds * clamp(1.5 - d) * 0.78;
    c.fillStyle = '#2d354d';
    const bx0 = ((((72 + (still ? 0 : t * 11)) % (W + 60)) + W + 60) % (W + 60)) - 30;
    for (let i = 0; i < 3; i++) {
      const bx = Math.round(bx0 - i * 6);
      const by = Math.round(88 + i * 3 + (i === 1 ? -4 : 0));
      const flap = !still && Math.sin(t * 7.5 + i * 1.4) > 0 ? -1 : 0;
      c.fillRect(bx, by, 1, 1);
      c.fillRect(bx - 1, by + flap, 1, 1);
      c.fillRect(bx + 1, by + flap, 1, 1);
    }
    c.globalAlpha = 1;
  }
}

/** off: where the shadow sits, in pixels from the centre. 99 is a full moon. */
export function moon(c: C, x: number, y: number, off: number, a: number): void {
  if (a <= 0) return;
  c.globalAlpha = a;
  light(c, x, y, 36, 'rgba(188,208,255,0.19)');
  light(c, x, y, 16, 'rgba(236,242,255,0.18)');
  for (let dy = -7; dy <= 7; dy++) {
    for (let dx = -7; dx <= 7; dx++) {
      const r2 = dx * dx + dy * dy;
      if (r2 > 52) continue;
      const inShadow = (dx - off) * (dx - off) + dy * dy <= 50;
      if (inShadow) {
        // Subtle earthshine on the unlit lunar hemisphere
        if (off !== 99 && r2 <= 49) {
          c.fillStyle = r2 >= 38 ? '#18223a' : '#11182b';
          c.fillRect(x + dx, y + dy, 1, 1);
        }
        continue;
      }
      const maria = (dx >= -3 && dx <= -1 && dy >= -3 && dy <= 0)
        || (dx >= 1 && dx <= 3 && dy >= 1 && dy <= 3)
        || (dx >= 2 && dx <= 4 && dy >= -2 && dy <= -1)
        || (dx === -2 && dy === 3);
      const rim = r2 >= 40;
      c.fillStyle = rim ? '#f7f4e6' : maria ? '#aebad6' : '#dfe7f7';
      c.fillRect(x + dx, y + dy, 1, 1);
    }
  }
  c.globalAlpha = 1;
}

const TREES = [58, 126, 372, 430];
const LAMPS = [24, 92, 384, 452];
const WIRES: [from: number, to: number, birds: number[]][] = [
  [29, 97, [0.18, 0.27, 0.34, 0.55, 0.7, 0.77]],
  [389, 457, [0.3, 0.42, 0.5, 0.82]],
];
const WALKERS = [
  { x: 40, v: 9, col: '#6d7f9e', scarf: '#c9a66b', dog: true },
  { x: 250, v: -7, col: '#9e7868', scarf: '#d6cbb5', dog: false },
  { x: 440, v: 6, col: '#75916c', scarf: '#b85d52', dog: false },
];

function drawReflection(c: C, x: number, w: number, col: string, alpha: number): void {
  if (alpha <= 0.01) return;
  c.globalAlpha = alpha;
  R(c, col, x, GROUND + 3, w, 1);
  if (w >= 4) R(c, col, x + 1, GROUND + 6, w - 2, 1);
  if (w >= 6) R(c, col, x + 2, GROUND + 9, w - 4, 1);
  if (w >= 8) R(c, col, x + 3, GROUND + 13, w - 6, 1);
  c.globalAlpha = 1;
}

function drawTram(c: C, x: number, lit: number, alpha: number): void {
  if (alpha <= 0) return;
  const rx = Math.round(x);
  const on = lit > 0.3;
  c.save();
  c.globalAlpha = alpha;
  // Pantograph diamond & clerestory monitor roof
  R(c, '#364059', rx + 9, GROUND - 16, 4, 1);
  R(c, '#2a3347', rx + 8, GROUND - 15, 2, 1);
  R(c, '#2a3347', rx + 12, GROUND - 15, 2, 1);
  R(c, '#2a3347', rx + 9, GROUND - 14, 4, 1);
  R(c, on ? '#6e665a' : '#1c2233', rx + 4, GROUND - 13, 14, 1);
  R(c, on ? '#9c9282' : '#22293d', rx + 1, GROUND - 12, 20, 1);
  // Upper cream window band + lower ochre/crimson livery
  R(c, on ? '#e4dbc5' : '#1b2132', rx, GROUND - 11, 22, 5);
  R(c, on ? '#a3443d' : '#161a29', rx, GROUND - 6, 22, 1);
  R(c, on ? '#cf963c' : '#171c2b', rx, GROUND - 5, 22, 3);
  R(c, '#0b0e18', rx + 1, GROUND - 2, 20, 2);
  R(c, '#262e42', rx + 4, GROUND - 1, 3, 1);
  R(c, '#262e42', rx + 15, GROUND - 1, 3, 1);
  for (let i = 0; i < 4; i++) {
    const wx = rx + 2 + i * 5;
    R(c, on ? '#ffe5a3' : '#101522', wx, GROUND - 10, 3, 3);
    if (on && (i === 1 || i === 2)) R(c, '#594a3e', wx + 1, GROUND - 9, 1, 2);
  }
  if (on) R(c, '#fff3cc', rx + 22, GROUND - 5, 1, 2);
  c.restore();
  if (lit > 0.2) {
    light(c, rx + 11, GROUND - 8, 19, `rgba(255,212,128,${0.19 * lit * alpha})`);
    light(c, rx + 25, GROUND - 5, 15, `rgba(255,234,180,${0.24 * lit * alpha})`);
  }
}

function drawBlockRoof(c: C, b: Block, rimCol: string): void {
  const { x, y, w, col, roof, cap } = b;
  if (roof === 'gable') {
    const steps = Math.min(6, Math.floor(w / 4));
    for (let s = 1; s <= steps; s++) {
      const inset = s * 2;
      if (w - inset * 2 <= 0) break;
      R(c, col, x + inset, y - s, w - inset * 2, 1);
      R(c, rimCol, x + inset, y - s, 1, 1);
    }
  } else if (roof === 'mansard') {
    for (let s = 1; s <= 4; s++) R(c, s === 4 ? rimCol : col, x + s, y - s, Math.max(4, w - s * 2), 1);
    if (w >= 22) {
      R(c, rimCol, x + Math.floor(w / 2) - 2, y - 3, 4, 3);
      R(c, '#0b0f1c', x + Math.floor(w / 2) - 1, y - 2, 2, 2);
    }
  } else if (roof === 'spire') {
    const mx = x + Math.floor(w / 2);
    R(c, col, mx - 4, y - 6, 9, 6);
    R(c, rimCol, mx - 4, y - 6, 9, 1);
    R(c, '#2d3752', mx - 1, y - 4, 3, 3);
    for (let s = 1; s <= 9; s++) {
      const sw = Math.max(1, 7 - Math.floor((s * 2) / 3));
      R(c, col, mx - Math.floor(sw / 2), y - 6 - s, sw, 1);
    }
  } else if (roof === 'tank') {
    const tx = x + 4;
    R(c, '#1c2336', tx + 1, y - 3, 1, 3);
    R(c, '#1c2336', tx + 6, y - 3, 1, 3);
    R(c, '#20273b', tx, y - 9, 8, 6);
    R(c, rimCol, tx - 1, y - 10, 10, 1);
    R(c, rimCol, tx + 2, y - 11, 4, 1);
  } else if (cap > 4) {
    R(c, col, x + 3, y - 2, cap, 2);
    R(c, rimCol, x + 3, y - 2, cap, 1);
  }
}

export function town(c: C, d: number, t: number, still: boolean, w: World, night = 0, hasBuilding = true): void {
  const near = clamp(1 - d);
  const distLit = clamp(2 - d);
  for (const far of [true, false]) {
    const rimCol = far ? '#1e2742' : '#1b243b';
    for (const b of blocks) {
      if (b.far !== far) continue;
      R(c, b.col, b.x, b.y, b.w, GROUND - b.y);
      // Cornice overhang & vertical edge highlight
      R(c, rimCol, b.x - (far ? 0 : 1), b.y, b.w + (far ? 0 : 2), 1);
      if (!far) {
        R(c, '#141c30', b.x, b.y + 1, 1, GROUND - b.y - 1);
        R(c, '#090d18', b.x + b.w - 1, b.y + 1, 1, GROUND - b.y - 1);
        if (b.escape) {
          for (let ey = b.y + 8; ey < GROUND - 12; ey += 9) {
            R(c, '#1c243a', b.x - 2, ey, 3, 1);
            R(c, '#161d30', b.x - 2, ey - 2, 1, 2);
          }
        }
      }
      drawBlockRoof(c, b, rimCol);
      if (b.chimney > 0 && b.x + b.chimney !== flag.x) {
        const cx = b.x + b.chimney;
        R(c, b.col, cx, b.y - 4, 2, 4);
        R(c, rimCol, cx - 1, b.y - 5, 4, 1);
        if (!far && d < 3.5) {
          const sa = 0.17 * clamp(3.5 - d);
          c.fillStyle = `rgba(162,172,198,${sa})`;
          for (let k = 0; k < 3; k++) {
            const phase = ((w.drift * 1.4 + k * 0.33 + cx * 0.07) % 1 + 1) % 1;
            const sx = Math.round(cx + phase * (1.5 + 5.5 * w.wind));
            const sy = Math.round(b.y - 6 - phase * 11);
            c.fillRect(sx, sy, 2, 1);
          }
        }
      }
    }
    for (const win of wins) {
      if ((win.rank === 2) !== far) continue;
      const a = d <= 0 ? 1 : clamp(win.rank + 1 - d - win.delay);
      const lifeClock = !still && w.people > 0.3 ? t * 0.16 : 0;
      const flickOff = win.phase < 8 && Math.sin(lifeClock + win.phase) > 0.86;
      if (a <= 0 || flickOff) {
        if (!far) R(c, '#080c17', win.x, win.y, 3, 4);
        continue;
      }
      c.globalAlpha = a * (far ? 0.62 : 0.95);
      R(c, win.col, win.x, win.y, far ? 2 : 3, far ? 2 : 4);
      if (!far) {
        if (win.blind) R(c, '#c4864b', win.x, win.y, 3, 1);
        R(c, '#2d2622', win.x + 1, win.y, 1, 4);
        R(c, '#1c2438', win.x, win.y + 4, 3, 1);
      }
      c.globalAlpha = 1;
    }
  }
  R(c, '#2e374f', flag.x, flag.y - 10, 1, 10);
  R(c, '#6b7591', flag.x, flag.y - 11, 1, 1);
  const cloth = near > 0.5 ? '#bd544a' : '#3d2a36';
  if (w.wind > 0.5)
    for (let i = 0; i < 6; i++)
      R(c, i > 3 && near > 0.5 ? '#9e4138' : cloth, flag.x + 1 + i, flag.y - 10 + (still ? 0 : Math.round(Math.sin(t * 5 - i * 0.9))), 1, 3);
  else R(c, cloth, flag.x + 1, flag.y - 10, 2, 6);

  let activeTramX: number | null = null;
  if (d >= 1 && d < 5.8) {
    drawTram(c, 52, 0, clamp(6 - d));
  } else if (w.people > 0.02) {
    const tx = ((((36 + w.tram * 14) % (W + 80)) + W + 80) % (W + 80)) - 40;
    drawTram(c, tx, distLit, w.people);
    if (distLit > 0.3) activeTramX = tx;
  }

  if (w.trees > 0) {
    c.globalAlpha = w.trees;
    for (const x of TREES) {
      const sway = !still && w.wind > 0.4 && Math.sin(t * 1.9 + x) > 0.72 ? 1 : 0;
      // Gnarled trunk + root flare
      R(c, '#241e1b', x - 1, GROUND - 2, 4, 2);
      R(c, '#2e2622', x, GROUND - 10, 2, 8);
      R(c, '#3d322c', x, GROUND - 9, 1, 6);
      // Sculpted 4-tone foliage crown
      const c0 = near > 0.5 ? '#12291f' : '#0b1713';
      const c1 = near > 0.5 ? '#1e4231' : '#11221b';
      const c2 = near > 0.5 ? '#2d5c43' : '#152b22';
      const c3 = near > 0.5 ? '#437856' : '#1b362a';
      R(c, c0, x - 4 + sway, GROUND - 15, 10, 6);
      R(c, c1, x - 5 + sway, GROUND - 18, 12, 5);
      R(c, c2, x - 3 + sway, GROUND - 21, 8, 4);
      R(c, c2, x - 1 + sway, GROUND - 22, 4, 1);
      if (near > 0.5) {
        R(c, c3, x - 3 + sway, GROUND - 20, 3, 2);
        R(c, c3, x + 2 + sway, GROUND - 17, 3, 2);
      }
      if (night === 3 || night === 4) {
        R(c, near > 0.5 ? 'rgba(226,236,250,0.52)' : 'rgba(120,138,168,0.28)', x - 2 + sway, GROUND - 22, 6, 1);
        R(c, near > 0.5 ? 'rgba(216,228,246,0.4)' : 'rgba(110,128,158,0.22)', x - 4 + sway, GROUND - 18, 3, 1);
      }
    }
    c.globalAlpha = 1;
  }

  // Granite kerb & wet cobblestone street
  R(c, '#080b14', 0, GROUND, W, H - GROUND);
  R(c, '#252e45', 0, GROUND, W, 1);
  R(c, '#161d2e', 0, GROUND + 1, W, 1);
  R(c, '#0d111d', 0, GROUND + 2, W, 1);
  c.fillStyle = near > 0.3 ? '#121829' : '#0c101c';
  for (let row = 0; row < 4; row++) {
    const cy = GROUND + 4 + row * 4;
    const shift = (row % 2) * 4;
    for (let cx = shift; cx < W; cx += 8) c.fillRect(cx, cy, 5, 1);
  }

  if (activeTramX !== null && (!hasBuilding || activeTramX + 20 < X0 || activeTramX > X1)) {
    drawReflection(c, Math.round(activeTramX + 3), 14, '#e6b865', 0.18 * w.people * distLit);
  }

  const chemOn = d <= 0 ? 1 : clamp(1 - d - 0.12);
  // Small chemist shopfront window beneath the neon cross
  R(c, '#182230', 391, GROUND - 12, 13, 12);
  R(c, chemOn > 0 ? '#2b5949' : '#101722', 392, GROUND - 10, 11, 7);
  R(c, '#232e42', 390, GROUND - 12, 15, 1);
  if (chemOn > 0) {
    light(c, 397, 226, 18, `rgba(89,198,142,${0.28 * chemOn})`);
    c.globalAlpha = chemOn;
    R(c, '#2d7a58', 395, 221, 5, 11);
    R(c, '#2d7a58', 392, 224, 11, 5);
    R(c, '#63cf94', 396, 222, 3, 9);
    R(c, '#63cf94', 393, 225, 9, 3);
    R(c, '#c9fae0', 397, 223, 1, 7);
    R(c, '#c9fae0', 394, 226, 7, 1);
    c.globalAlpha = 1;
    drawReflection(c, 393, 9, '#59c28a', 0.24 * chemOn);
  } else {
    R(c, '#1c2b28', 396, 222, 3, 9);
    R(c, '#1c2b28', 393, 225, 9, 3);
  }

  for (const x of LAMPS) {
    const outer = x < 50 || x > 420 ? 0.24 : 0.04;
    const lampOn = d <= 0 ? 1 : clamp(1 - d - outer);
    // Cast-iron fluted post, scroll arm & lantern cage
    R(c, '#1c2334', x - 1, GROUND - 4, 3, 4);
    R(c, '#2b354d', x, 217, 1, GROUND - 217);
    R(c, '#394563', x, 220, 1, 6);
    R(c, '#2b354d', x, 217, 6, 1);
    R(c, '#232b40', x + 1, 218, 2, 1);
    R(c, '#2b354d', x + 4, 216, 3, 1);
    if (lampOn > 0) {
      light(c, x + 5, 221, 36, `rgba(255,206,128,${0.42 * lampOn})`);
      c.globalAlpha = lampOn;
      R(c, '#ffdfa0', x + 4, 218, 3, 3);
      R(c, '#fff6dc', x + 5, 218, 1, 2);
      c.globalAlpha = 1;
      drawReflection(c, x + 1, 9, '#f5c77e', 0.25 * lampOn);
    } else R(c, '#2a3347', x + 4, 218, 3, 2);
  }

  for (const [from, to, birds] of WIRES) {
    const wy = (u: number) => 218 + Math.round(16 * u * (1 - u));
    for (let x = from; x <= to; x++) R(c, '#262e42', x, wy((x - from) / (to - from)), 1, 1);
    if (night === 3 && near > 0) {
      const festCols = ['#ffd984', '#e06d5e', '#74c992', '#f5e6b8'];
      c.globalAlpha = near * 0.92;
      for (let k = 1; k <= 7; k++) {
        const u = k / 8;
        const lx = Math.round(from + u * (to - from));
        const ly = wy(u) + 1;
        R(c, festCols[k % festCols.length]!, lx, ly, 1, 2);
      }
      c.globalAlpha = 1;
    }
    if (w.birds <= 0) continue;
    c.globalAlpha = w.birds;
    birds.forEach((u, i) => {
      const bx = Math.round(from + u * (to - from));
      const hop = !still && Math.sin(t * 0.9 + i * 2.1 + from) > 0.97 ? 1 : 0;
      const by = wy(u) - 2 - hop;
      R(c, near > 0.5 ? '#c2c8da' : '#4a536b', bx, by, 2, 2);
      R(c, near > 0.5 ? '#8f96aa' : '#3a4258', i % 2 ? bx + 2 : bx - 1, by + 1, 1, 1);
    });
    c.globalAlpha = 1;
  }

  if (w.people > 0 && d < 0.8) {
    c.globalAlpha = w.people * clamp(1 - d * 1.25) * (0.48 + 0.52 * near);
    const tt = still ? 0 : t;
    for (const p of WALKERS) {
      const x = Math.round(((((p.x + tt * p.v) % (W + 20)) + W + 20) % (W + 20)) - 10);
      const step = Math.floor(tt * 4 + p.x) % 2;
      R(c, '#2d2522', x, GROUND - 8, 2, 1);
      R(c, '#d4a688', x, GROUND - 7, 2, 2);
      R(c, p.scarf, x, GROUND - 5, 2, 1);
      R(c, p.col, x - (p.v > 0 ? 0 : 1), GROUND - 4, 3, 3);
      R(c, '#161a28', x, GROUND - 1, 1, 1);
      R(c, '#161a28', x + (step ? 1 : -1), GROUND - 1, 1, 1);
      if (p.dog) {
        const dx = p.v > 0 ? x + 5 : x - 7;
        R(c, '#9e7852', dx, GROUND - 2, 3, 2);
        R(c, '#b38b62', p.v > 0 ? dx + 3 : dx - 1, GROUND - 3, 1, 2);
        R(c, '#7a5a3a', p.v > 0 ? dx - 1 : dx + 3, GROUND - 3, 1, 1);
      }
    }
    c.globalAlpha = 1;
  }

  if ((night === 3 || night === 4) && d < 5.5) {
    for (let i = 0; i < flakes.length; i++) {
      const fl = flakes[i]!;
      const fx = Math.round((((fl.x + w.drift * fl.vx) % W) + W) % W);
      const fy = Math.round((((fl.y + w.snow * fl.vy) % GROUND) + GROUND) % GROUND);
      if (hasBuilding && fx >= X0 - 5 && fx <= X1 + 5 && fy >= floorY(7) - LEVEL - 8) continue;
      let inCone = false;
      if (near > 0.4 && fy > 216) {
        for (const lx of LAMPS) if (Math.hypot(fx - (lx + 5), fy - 224) < 24) inCone = true;
      }
      c.fillStyle = inCone
        ? `rgba(255,232,180,${fl.a * 0.95})`
        : `rgba(216,228,248,${fl.a * (0.45 + 0.45 * clamp(2 - d))})`;
      c.fillRect(fx, fy, i % 4 === 0 ? 2 : 1, 1);
      if (i % 6 === 0) c.fillRect(fx, fy + 1, 1, 1);
    }
  }
}

// ---- the building ----------------------------------------------------------

const WALLS: Record<Floor, [string, string]> = { // lit, unlit
  7: ['#b88d5e', '#161a29'], 6: ['#bfb086', '#151b2a'], 5: ['#7ea69c', '#11202b'],
  4: ['#b0ab92', '#182136'], 3: ['#a6ad76', '#141f23'], 2: ['#95abc0', '#131c30'],
  1: ['#caa56e', '#181a26'],
};

const WAINSCOT: Record<Floor, [string, string]> = {
  7: ['#6e4c32', '#101320'], 6: ['#9e8f6b', '#111624'], 5: ['#5d7d76', '#0d1821'],
  4: ['#87826e', '#131a2b'], 3: ['#7d8558', '#10181c'], 2: ['#73889e', '#0f1728'],
  1: ['#7d5838', '#12141f'],
};

const DIGITS: Record<Floor, number> = {
  1: 0b010_110_010_010_111,
  2: 0b111_001_111_100_111,
  3: 0b111_001_011_001_111,
  4: 0b101_101_111_001_001,
  5: 0b111_100_111_001_111,
  6: 0b111_100_111_101_111,
  7: 0b111_001_010_010_010,
};

function drawDigit(c: C, f: Floor, x: number, y: number, col: string): void {
  const bits = DIGITS[f];
  c.fillStyle = col;
  for (let r = 0; r < 5; r++)
    for (let k = 0; k < 3; k++)
      if ((bits >> (14 - r * 3 - k)) & 1) c.fillRect(x + k, y + r, 1, 1);
}

export function building(c: C, g: Game, t: number, still: boolean, view: BuildingView = {}): void {
  const {
    moon: moonAmt = 1,
    liftY = floorY(7),
    inLift = false,
    focus = null,
    motes = [],
    wet = [],
    lum,
    unread,
    breakerSpark = 0,
    doorSpin = 0,
    cleanerFloor,
    cleanerX = 200,
    holdProgress = 0,
  } = view;
  const floorLum = (f: Floor) => lum?.[f] ?? (g.floors[f].ceiling ? 1 : 0);
  const roofY = floorY(7) - LEVEL;

  for (const f of FLOORS) {
    const L = floorLum(f);
    const fy = floorY(f);
    const midY = fy - LEVEL / 2;
    if (L > 0.02) {
      light(c, X0 - 4, midY, 22, `rgba(255,222,162,${0.13 * L})`);
      light(c, X1 + 4, midY, 24, `rgba(255,222,162,${0.15 * L})`);
    } else if (g.floors[f].lamp === true) {
      const col = f === 4 ? 'rgba(130,230,165,0.15)' : 'rgba(255,212,135,0.13)';
      light(c, X1 + 3, midY + 2, 19, col);
    }
  }
  const lobbyL = floorLum(1);
  if (lobbyL > 0.05) drawReflection(c, 341, 10, '#bcd8ea', 0.24 * lobbyL);

  // Rooftop lift motor-house, louvres, sheave wheel & warning beacon
  R(c, '#141a2c', 150, roofY - 14, 24, 9);
  R(c, '#1d253d', 150, roofY - 14, 1, 9);
  R(c, '#2d3754', 148, roofY - 15, 28, 2);
  R(c, '#0a0d17', 155, roofY - 11, 13, 5);
  for (let ly = roofY - 10; ly <= roofY - 7; ly += 2) R(c, '#242e47', 156, ly, 11, 1);
  if (lightsOn(g) > 0) {
    R(c, '#c94a42', 161, roofY - 17, 2, 2);
    R(c, '#ff9f94', 161, roofY - 17, 1, 1);
    light(c, 162, roofY - 16, 8, 'rgba(220,82,70,0.25)');
  }
  // Right rooftop ventilation cowl & aerial mast
  R(c, '#182034', 325, roofY - 10, 7, 5);
  R(c, '#29334f', 324, roofY - 11, 9, 1);
  R(c, '#26304a', 339, roofY - 16, 1, 11);
  R(c, '#26304a', 336, roofY - 14, 7, 1);
  R(c, '#26304a', 337, roofY - 11, 5, 1);

  // Cutaway stone shell, classical dentil cornice & ashlar quoins
  R(c, '#0a0d17', X0 - 5, roofY - 5, X1 - X0 + 10, GROUND - roofY + 5);
  R(c, '#2e3854', X0 - 7, roofY - 6, X1 - X0 + 14, 2);
  R(c, '#1c2338', X0 - 6, roofY - 4, X1 - X0 + 12, 2);
  c.fillStyle = '#2a344f';
  for (let dx = X0 - 5; dx <= X1 + 3; dx += 4) c.fillRect(dx, roofY - 4, 2, 1);
  for (let qy = roofY; qy < GROUND - 2; qy += 6) {
    const wide = ((qy / 6) | 0) % 2 === 0;
    R(c, '#1a2236', X0 - (wide ? 5 : 4), qy, wide ? 4 : 3, 5);
    R(c, '#27314b', X0 - (wide ? 5 : 4), qy, wide ? 4 : 3, 1);
    R(c, '#171e30', X1 + 1, qy, wide ? 4 : 3, 5);
    R(c, '#232c44', X1 + 1, qy, wide ? 4 : 3, 1);
  }
  // Granite entrance step at street level
  R(c, '#2b344d', X1, GROUND - 2, 7, 1);
  R(c, '#1b2234', X1, GROUND - 1, 8, 1);

  for (const f of FLOORS) {
    const L = floorLum(f);
    const aboveL = f < 7 ? floorLum((f + 1) as Floor) : 0;
    room(
      c, g, f, t, still, L, aboveL, moonAmt, focus, wet, unread,
      f === 1 ? breakerSpark : 0, f === 1 ? doorSpin : 0,
      cleanerFloor === f ? cleanerX : null,
      focus?.floor === f ? holdProgress : 0,
    );
  }

  // Lift shaft with steel X-bracing, counterweight, cables & wood-and-brass cab
  const shaftTop = roofY + 2;
  R(c, '#090d17', 153, shaftTop, 18, GROUND - shaftTop);
  c.strokeStyle = '#12192b';
  for (const f of FLOORS) {
    const fy = floorY(f);
    c.beginPath();
    c.moveTo(155, fy - LEVEL + 3);
    c.lineTo(169, fy - 3);
    c.moveTo(169, fy - LEVEL + 3);
    c.lineTo(155, fy - 3);
    c.stroke();
  }
  const carTop = Math.round(liftY) - 26;
  const cwY = Math.round(shaftTop + 6 + (GROUND - liftY) * 0.72);
  R(c, '#1e263b', 166, shaftTop, 1, GROUND - shaftTop);
  R(c, '#2c3752', 165, cwY, 3, 9);
  R(c, '#3d4a6b', 165, cwY, 3, 1);
  R(c, '#2c364d', 160, shaftTop, 1, Math.max(0, carTop - shaftTop));
  R(c, '#242d42', 162, shaftTop, 1, Math.max(0, carTop - shaftTop));

  const carLit = inLift || g.floors[1].ceiling;
  // Wood-panelled cab interior + brass trim + frosted dome bulb
  R(c, inLift ? '#8f623d' : carLit ? '#5c422c' : '#151c2e', 154, carTop, 16, 24);
  R(c, inLift ? '#b88456' : carLit ? '#75553a' : '#1b2338', 156, carTop + 3, 5, 19);
  R(c, inLift ? '#b88456' : carLit ? '#75553a' : '#1b2338', 163, carTop + 3, 5, 19);
  R(c, inLift ? '#d9b566' : carLit ? '#8c7545' : '#232c42', 155, carTop + 13, 14, 1);
  R(c, inLift ? '#d4b46a' : carLit ? '#6b5c40' : '#1e263b', 154, carTop, 16, 2);
  if (carLit) {
    R(c, inLift ? '#fff7d6' : '#c7b082', 160, carTop + 2, 4, 1);
    if (inLift) light(c, 162, carTop + 5, 14, 'rgba(255,232,168,0.26)');
  }
  if (inLift && g.night !== LAST_NIGHT) {
    R(c, '#8d98ab', 165, carTop + 19, 4, 4);
    R(c, '#bcc6d6', 165, carTop + 19, 4, 1);
  }
  if (!inLift) R(c, 'rgba(10,14,24,0.58)', 154, carTop + 2, 16, 22);

  for (const f of FLOORS) {
    const fy = floorY(f);
    const fLit = floorLum(f) > 0.4;
    if (Math.abs(liftY - fy) > 4) {
      R(c, '#161e30', 156, fy - 22, 12, 20);
      R(c, '#222c44', 157, fy - 21, 4, 18);
      R(c, '#222c44', 163, fy - 21, 4, 18);
      R(c, '#0c101c', 161, fy - 22, 1, 20);
      R(c, '#29344f', 155, fy - 23, 14, 1);
      // Brass floor-indicator lamp above lift doors
      R(c, fLit ? '#f0c674' : '#2d364d', 161, fy - 25, 2, 1);
    }
    R(c, '#1d2436', 153, fy - 2, 18, 2);
    R(c, '#343e57', 153, fy - LEVEL + 2, 1, LEVEL - 4);
    R(c, '#343e57', 170, fy - LEVEL + 2, 1, LEVEL - 4);
  }

  for (const m of motes) {
    if (m.a <= 0) continue;
    c.fillStyle = m.col ? m.col : `rgba(236,224,196,${m.a * 0.78})`;
    c.fillRect(Math.round(m.x), Math.round(m.y), 1, 1);
  }
}

function room(
  c: C, g: Game, f: Floor, t: number, still: boolean,
  L: number, aboveL: number, moonAmt: number,
  focus: Focus | null, wet: readonly WetPatch[], unread: ReadonlySet<string> | undefined,
  spark: number, doorSpin: number, cleanerHereX: number | null, holdP: number,
): void {
  const s = g.floors[f];
  const n = g.night;
  const y = floorY(f);
  const top = y - LEVEL + 2;
  const lit = L > 0.5;
  const k = (on: string, off: string) => mixHex(off, on, L);
  const empty = n === LAST_NIGHT;

  c.save();
  c.beginPath();
  c.rect(X0, top, X1 - X0, LEVEL - 2);
  c.clip();

  // Upper wall, subtle ceiling cornice shadow, dado rail & lower wainscoting
  const wallCol = mixHex(WALLS[f][1], WALLS[f][0], L);
  const wainCol = mixHex(WAINSCOT[f][1], WAINSCOT[f][0], L);
  R(c, wallCol, X0 + 20, top, X1 - X0 - 20, LEVEL - 4);
  R(c, k('rgba(60,44,28,0.16)', 'rgba(6,8,16,0.35)'), X0 + 20, top, X1 - X0 - 20, 2);
  R(c, wainCol, X0 + 21, y - 9, X1 - X0 - 21, 5);
  R(c, k('#d9cca8', '#222b42'), X0 + 21, y - 9, X1 - X0 - 21, 1);
  // Subtle vertical panelling seams on classical floors (7, 5, 4, 1)
  if (f === 7 || f === 5 || f === 4 || f === 1) {
    c.fillStyle = L > 0.3 ? 'rgba(42,28,16,0.14)' : 'rgba(6,8,16,0.28)';
    for (let px = 182; px < 326; px += 12) c.fillRect(px, y - 8, 1, 4);
  }
  // Skirting & floor finish (boardroom carpet on 7, terrazzo tiles on 1, polished wood/linoleum elsewhere)
  R(c, L > 0.3 ? `rgba(38,26,16,${0.22 + 0.12 * L})` : 'rgba(5,7,14,0.55)', X0 + 21, y - 4, X1 - X0 - 21, 2);
  if (f === 7 && !empty) {
    R(c, k('#7d3238', '#1c1522'), 202, y - 3, 80, 1);
    R(c, k('#bfa065', '#2a2636'), 201, y - 3, 1, 1);
    R(c, k('#bfa065', '#2a2636'), 282, y - 3, 1, 1);
  } else if (f === 1) {
    for (let tx = 172; tx < 338; tx += 6) {
      R(c, ((tx / 6) | 0) % 2 ? k('#8f7958', '#141724') : k('#bfa882', '#1b1f30'), tx, y - 3, 6, 1);
    }
  }

  const winPane = (wx: number, ww: number, wh = 12, blinds = true) => {
    const wy = top + 5;
    R(c, k('#453a2d', '#0c111f'), wx - 1, wy - 1, ww + 2, wh + 2);
    R(c, L > 0.4 ? '#131d34' : '#091022', wx, wy, ww, wh);
    // Diagonal glass sheen & distant night glint when room is dark
    R(c, L > 0.4 ? '#223254' : '#1b2b4d', wx + 2, wy + 2, 1, 2);
    R(c, L > 0.4 ? '#223254' : '#1b2b4d', wx + 3, wy + 4, 1, 2);
    if (!lit && moonAmt > 0.3) R(c, '#8ea4cf', wx + ww - 4, wy + 3, 1, 1);
    if (blinds && !empty) {
      R(c, k('#b8ab8e', '#1f2840'), wx, wy, ww, 1);
      R(c, k('#9c8e72', '#182036'), wx, wy + 2, ww, 1);
    }
    if (ww >= 12) R(c, k('#453a2d', '#131b2e'), wx + Math.floor(ww / 2), wy, 1, wh);
    R(c, k('#786852', '#253250'), wx - 2, wy + wh, ww + 4, 1);
  };

  if (f === 7) winPane(292, 24);
  if (f === 6) { winPane(192, 16); winPane(312, 11); }
  if (f === 5) winPane(302, 18, 12, false);
  if (f === 3) { winPane(200, 26, 13, false); winPane(236, 26, 13, false); winPane(272, 26, 13, false); }
  if (f === 2) {
    R(c, k('#4f84c8', '#172a52'), X0 + 20, top, X1 - X0 - 20, 5);
    R(c, k('#dcd4be', '#263b69'), X0 + 20, top + 5, X1 - X0 - 20, 1);
    winPane(219, 6, 9, false);
    winPane(284, 6, 9, false);
    winPane(315, 9, 9, false);
  }

  if (L > 0.02) {
    for (let x = 190; x < X1 - 10; x += 34) {
      c.globalAlpha = L;
      R(c, '#b8b09c', x - 1, top, 16, 1);
      R(c, '#fff6d6', x + 1, top, 12, 1);
      c.globalAlpha = 1;
      light(c, x + 7, top + 1, 26, `rgba(255,240,190,${0.28 * L})`);
    }
  }
  // Brass/enamel floor number plaque beside lift landing
  R(c, k('rgba(62,46,30,0.22)', 'rgba(20,26,42,0.55)'), 172, top + 4, 5, 7);
  drawDigit(c, f, 173, top + 5, L > 0.4 ? '#382819' : 'rgba(148,168,208,0.42)');

  const body = k('#4a3826', '#0b0f19');
  const trim = k('#7d6340', '#13192b');
  const trimHi = k('#9c7e54', '#1b2338');
  const skin = k('#dfa982', '#3a3644');
  const table = (x: number, w: number) => {
    R(c, trim, x, y - 11, w, 2);
    R(c, trimHi, x + 1, y - 11, w - 2, 1);
    R(c, body, x + 1, y - 9, 2, 7);
    R(c, body, x + w - 3, y - 9, 2, 7);
  };
  const desk = (x: number) => {
    // Office swivel chair behind desk
    R(c, k('#2e3442', '#0d111c'), x + 3, y - 15, 5, 5);
    R(c, k('#1f232e', '#090c14'), x + 5, y - 6, 1, 4);
    R(c, k('#1f232e', '#090c14'), x + 3, y - 3, 5, 1);
    // Desk pedestal drawers & top
    R(c, k('#3d3228', '#0d111c'), x + 11, y - 9, 7, 7);
    R(c, k('#b8a074', '#1d2438'), x + 13, y - 8, 2, 1);
    R(c, k('#b8a074', '#1d2438'), x + 13, y - 5, 2, 1);
    table(x, 20);
    // Bevelled CRT monitor, phosphor lines & keyboard
    R(c, k('#b8b09c', '#141a2b'), x + 6, y - 18, 8, 6);
    R(c, k('#1a2630', '#0c121f'), x + 7, y - 17, 6, 4);
    if (lit) {
      R(c, '#6ec2b8', x + 8, y - 16, 4, 1);
      R(c, '#4f9991', x + 8, y - 14, 3, 1);
    }
    R(c, k('#8f8878', '#121828'), x + 9, y - 12, 2, 1);
    R(c, k('#c9c1ad', '#182033'), x + 2, y - 12, 5, 1);
  };

  if (f === 7) {
    if (!empty) {
      // Gilt-framed landscape painting
      R(c, k('#8c6b38', '#181e30'), 190, top + 5, 11, 8);
      R(c, k('#5d7fa3', '#152036'), 191, top + 6, 9, 3);
      R(c, k('#4d6b47', '#131d29'), 191, top + 9, 9, 3);
      R(c, k('#e8d49b', '#263047'), 197, top + 7, 1, 1);
      // High-backed leather boardroom chairs
      for (let i = 0; i < 6; i++) {
        const cx = 208 + i * 12;
        const cy = y - 17 - (n === 4 ? (i % 3) * 3 : 0);
        R(c, k('#3d261d', '#0d101c'), cx, cy, 6, 6);
        R(c, k('#5c3a2c', '#14192b'), cx + 1, cy, 4, 1);
      }
      // Boat-shaped mahogany conference table with specular polish
      R(c, body, 206, y - 11, 72, 3);
      R(c, trim, 206, y - 11, 72, 2);
      R(c, k('#ab895c', '#1c243a'), 208, y - 11, 68, 1);
      R(c, body, 214, y - 8, 4, 6);
      R(c, body, 266, y - 8, 4, 6);
      if (n === 2) {
        R(c, k('#d9f0fa', '#2b3e52'), 240, y - 15, 2, 4);
        R(c, k('#ffffff', '#3d546e'), 240, y - 15, 1, 3);
        R(c, k('#c8e4f0', '#253648'), 244, y - 13, 1, 2);
        R(c, k('#c8e4f0', '#253648'), 246, y - 13, 1, 2);
      }
      if (n === 3) {
        R(c, k('#cf5346', '#241a26'), 209, y - 20, 4, 3);
        R(c, k('#cf5346', '#241a26'), 210, y - 22, 2, 2);
        R(c, k('#f5df84', '#383428'), 210, y - 23, 2, 1);
      }
    } else {
      R(c, k('#c49f72', '#1b1f30'), 190, top + 5, 11, 8);
      for (let i = 0; i < 6; i++) R(c, k('#8c6b45', '#10131f'), 209 + i * 12, y - 3, 4, 1);
    }
  }
  if (f === 6) {
    if (n < 4) {
      R(c, k('#ede6d3', '#242a3a'), 216, top + 5, 12, 9);
      R(c, k('#c75b4e', '#33222c'), 218, top + 6, 8, 2);
      R(c, k('#8c8576', '#1c2233'), 218, top + 9, 7, 1);
      R(c, k('#8c8576', '#1c2233'), 218, top + 11, 5, 1);
      if (n === 3) R(c, k('#2e2522', '#1a1c28'), 221, top + 12, 4, 1);
    } else R(c, k('#ccb98c', '#1b2132'), 216, top + 5, 12, 9);
    if (!empty) {
      desk(236);
      desk(264);
      // Office watercooler + 3-drawer steel filing cabinet
      R(c, k('#dcd8cc', '#182030'), 289, y - 12, 5, 10);
      R(c, k('#6ca8cf', '#162c42'), 290, y - 17, 3, 5);
      R(c, k('#95d0f0', '#213f5c'), 290, y - 16, 1, 3);
      R(c, k('#737b87', '#161c2b'), 298, y - 19, 10, 17);
      R(c, k('#8c95a3', '#1e2638'), 298, y - 19, 10, 1);
      for (const dy of [y - 15, y - 10, y - 5]) {
        R(c, k('#4e545e', '#0f1420'), 299, dy, 8, 1);
        R(c, k('#d0d5de', '#283147'), 302, dy - 2, 2, 1);
      }
    }
  }
  if (f === 5) {
    const seen = lit || s.lamp === true;
    const bob = still ? 0 : Math.sin(t * 2) * 0.6;
    // Aquarium cabinet, gravel, kelp fronds, water column & hood light
    R(c, empty ? k('#46696e', '#0f232e') : k('#1e4b6b', '#0c2638'), 198, y - 20, 28, 13);
    if (!empty) {
      R(c, k('#2b688a', '#12354d'), 199, y - 19, 26, 6);
      R(c, k('#bfa36f', '#1c2430'), 199, y - 8, 26, 1);
      // Swaying aquatic kelp fronds
      for (const kx of [202, 206, 221]) {
        const sway = !still && Math.sin(t * 2.2 + kx) > 0 ? 1 : 0;
        R(c, k('#2e7d52', '#133329'), kx, y - 13, 1, 5);
        R(c, k('#469e68', '#1a4236'), kx + sway, y - 16, 1, 3);
      }
      R(c, k('#8be0fa', '#265c78'), 198, y - 20, 28, 1);
      R(c, k('#383d4a', '#101624'), 197, y - 21, 30, 1);
    }
    R(c, trim, 197, y - 7, 30, 1);
    R(c, body, 198, y - 6, 28, 4);
    R(c, k('#38291b', '#080b14'), 211, y - 5, 2, 3);
    if (!empty) {
      if (n === 3) {
        for (let tx = 199; tx < 225; tx += 2) R(c, k('#e6ecf5', '#3d4c63'), tx, y - 19 + ((tx >> 1) % 2), 2, 1);
      }
      for (const px of [232, 242]) {
        R(c, k('#5e4c36', '#111a24'), px, top + 7, 7, 8);
        R(c, k('#e6e0cf', '#1d2b36'), px + 1, top + 8, 5, 6);
        R(c, k('#3e7367', '#142629'), px + 3, top + 10, 1, 3);
        R(c, k('#53917e', '#1a3033'), px + 2, top + 10, 3, 1);
      }
      if (L > 0.2) light(c, 212, y - 13, 19, `rgba(90,196,228,${0.24 * L})`);
      else light(c, 212, y - 13, 13, 'rgba(60,145,188,0.14)');
      if (!still) {
        const by = y - 9 - ((t * 5) % 10);
        R(c, k('#bbf0ff', '#356c8a'), 222, by, 1, 1);
        R(c, k('#9bdbf0', '#2b5973'), 223, y - 9 - (((t * 5) + 5) % 10), 1, 1);
      }
      const fish = n === 4 ? 3 : n >= 2 ? 8 : 9;
      for (let i = 0; i < fish; i++) {
        const span = n === 3 ? 11 : 21;
        const base = n === 3 ? 211 : 201;
        const fx = base + ((i * 7.3 + (still ? 0 : t * (2 + (i % 3)))) % span);
        const fy = y - 18 + (i % 4) * 2.5 + bob;
        R(c, i % 2 ? k('#f59b47', '#38586e') : k('#f0da69', '#40637a'), fx, fy, 2, 1);
        R(c, i % 2 ? k('#ffd28a', '#496e87') : k('#fff3b0', '#507891'), fx + 1, fy, 1, 1);
      }
      // Domed brass birdcage & detailed scarlet-and-emerald parrot
      const bar = seen ? '#9e824c' : '#1b2030';
      const barHi = seen ? '#cfb06d' : '#252c40';
      const cageX = g.parrot === 'glare' && n >= 3 ? 250 : 254;
      R(c, bar, cageX + 7, y - 8, 2, 6);
      R(c, bar, cageX + 4, y - 3, 8, 1);
      const preCovered = (n === 0 && g.coveredParrot) || (n >= 3 && g.parrot === 'dark');
      if (seen && !preCovered) {
        // Domed crown + hanging ring
        R(c, barHi, cageX + 7, y - 26, 2, 1);
        R(c, barHi, cageX + 2, y - 25, 12, 1);
        R(c, bar, cageX, y - 24, 16, 1);
        for (let i = 0; i < 5; i++) R(c, i === 1 ? barHi : bar, cageX + i * 4 - (i === 4 ? 1 : 0), y - 24, 1, 16);
        R(c, bar, cageX, y - 9, 16, 2);
        R(c, '#6e5338', cageX + 2, y - 12, 12, 1);
        R(c, '#dfd8c5', cageX + 12, y - 13, 2, 2);
        if (g.parrot === 'glare' && n >= 2) {
          R(c, lit ? '#ede6d5' : '#464e63', cageX, y - 23, 5, 8);
        }
        const bare = g.parrot === 'dark' && n >= 2;
        const lookLeft = cleanerHereX !== null && cleanerHereX < cageX + 4 ? -1 : 0;
        const py = y - 17 + bob;
        // Tail, body, wing, scarlet head, yellow curved beak & eye
        R(c, lit ? '#c9433c' : '#733134', cageX + 7, py + 5, 2, 3);
        R(c, lit ? '#59ad55' : '#3a7548', cageX + 6, py, 4, 5);
        R(c, lit ? '#78cc6e' : '#4a8c58', cageX + 7, py + 1, 2, 3);
        if (bare) R(c, lit ? '#cca39f' : '#6a5560', cageX + 7, py + 2, 2, 2);
        R(c, lit ? '#e04f44' : '#8f3d3b', cageX + 6 + lookLeft, py - 2, 3, 3);
        R(c, lit ? '#f2cb57' : '#9c8644', cageX + (lookLeft < 0 ? 4 : 9), py - 1, 1, 2);
        R(c, '#14161f', cageX + 7 + lookLeft, py - 1, 1, 1);
      } else {
        R(c, lit ? '#3f4961' : '#232a3e', cageX + 1, y - 25, 14, 2);
        R(c, lit ? '#3f4961' : '#232a3e', cageX, y - 23, 16, 15);
        R(c, lit ? '#30384d' : '#1a2030', cageX, y - 10, 16, 2);
      }
      if (n === 0 && !g.coveredParrot) {
        R(c, k('#465069', '#1e2538'), 275, y - 13, 6, 2);
        R(c, k('#64718f', '#2a334a'), 276, y - 13, 4, 1);
      }
      if (n === 1) R(c, k('#f5eedc', '#59607a'), 271, y - 21, 4, 5);
      table(274, 20);
    } else {
      R(c, k('#6a8f8c', '#183240'), 199, y - 19, 26, 1);
      light(c, 212, y - 10, 9, 'rgba(70,150,185,0.08)');
      R(c, k('#8bb0a7', '#162632'), 232, top + 7, 7, 8);
      R(c, k('#8bb0a7', '#162632'), 242, top + 7, 7, 8);
      if (g.parrot === 'lit' || g.parrot === 'glare') R(c, k('#3a4258', '#1d2334'), 256, y - 4, 12, 2);
      else {
        R(c, k('#5fae5a', '#1f3a2c'), 250, y - 3, 2, 1);
        R(c, k('#5fae5a', '#1f3a2c'), 247, y - 4, 1, 1);
      }
    }
  }
  if (f === 4) {
    // Sloped iron-and-glass skylight & diagonal starlight/moonbeam shaft
    const shaftA = 0.25 * L + (1 - L) * (0.04 + 0.22 * moonAmt);
    c.fillStyle = L > 0.5 ? `rgba(210,225,248,${shaftA})` : `rgba(148,178,238,${shaftA})`;
    c.beginPath();
    c.moveTo(230, top); c.lineTo(268, top); c.lineTo(254, y - 2); c.lineTo(200, y - 2);
    c.fill();
    R(c, k('#15223b', '#0d172e'), 230, top, 38, 3);
    if (!lit && moonAmt > 0.3) {
      R(c, '#dce6ff', 241, top + 1, 1, 1);
      R(c, '#b8ccfa', 257, top + 1, 1, 1);
    }
    R(c, k('#647896', '#293852'), 229, top + 2, 40, 1);
    for (let x = 230; x <= 268; x += 7) R(c, '#32425e', x, top, 1, 3);

    if (!empty) {
      desk(206);
      R(c, k('#686e78', '#141926'), 268, y - 14, 11, 12);
      R(c, k('#828994', '#1d2436'), 268, y - 14, 11, 1);
      if (n <= 2 || (n === 3 && (g.sailor === 'lit' || g.sailor === 'glare'))) {
        const bw = g.sailor === 'glare' ? 4 : 6;
        R(c, k('#46614a', '#15221d'), 280, y - 7, bw, 5);
        R(c, k('#638266', '#1e3029'), 280, y - 7, bw, 2);
        R(c, k('#c9a86a', '#353830'), 281, y - 5, 1, 1);
      }
    }
    const here = n === 2;
    const dim = !lit && s.lamp !== true;
    if (here) {
      // Sailor leaning beside the fourth-floor table in wool peacoat
      R(c, dim ? '#161926' : '#3a322c', 308, y - 16, 2, 14);
      R(c, dim ? '#161b2a' : '#1f283b', 303, y - 9, 4, 6);
      R(c, dim ? '#596073' : '#e8e4d8', 302, y - 3, 5, 1);
      R(c, dim ? '#1d2436' : '#2c3c59', 301, y - 15, 6, 6);
      R(c, dim ? '#28324a' : '#3d5175', 302, y - 15, 3, 2);
      R(c, dim ? '#3a3644' : '#dfa982', 302, y - 19, 4, 4);
      R(c, '#181a24', 304, y - 18, 1, 1);
      R(c, dim ? '#1c1a22' : '#362c28', 301, y - 20, 5, 2);
    }
    if (!(n >= 3 && g.sailor === 'dark') && !empty) {
      // Framed sailboat photograph
      R(c, k('#9ea6b5', '#252e45'), 291, y - 19, 10, 8);
      R(c, k('#e6eef7', '#2b3652'), 292, y - 18, 8, 6);
      R(c, k('#2e6399', '#1d2d4a'), 292, y - 14, 8, 2);
      R(c, k('#5c3c28', '#1a2030'), 294, y - 14, 4, 1);
      R(c, k('#ffffff', '#637aa6'), 295, y - 17, 2, 3);
      R(c, k('#dce8f5', '#4c618a'), 297, y - 16, 1, 2);
    }
    if (empty && g.sailor === 'lit') R(c, k('#f1ead6', '#59607a'), 293, y - 13, 6, 2);
    if (empty && g.sailor === 'glare') R(c, k('#eedc9a', '#635c48'), 306, y - 13, 4, 2);
    if (n === 3 && g.sailor === 'lit') R(c, k('#e9c9c0', '#4a4458'), 302, y - 15, 4, 4);
    if (n === 4 && g.sailor === 'dark') {
      R(c, k('#a9814f', '#1c1c24'), 296, y - 9, 9, 7);
      R(c, k('#8d6a3e', '#17171f'), 307, y - 8, 8, 6);
    }
    table(286, 38);
  }
  if (f === 3) {
    if (!empty) {
      const revived = n === 4 && g.watered;
      const dry = n === 4 && !revived;
      const darkLeaf = dry ? k('#6e6e3b', '#161f16') : k('#2f6331', '#0f1f17');
      const midLeaf = dry ? k('#8c8a4c', '#1c261b') : k('#468542', '#15291e');
      const hiLeaf = dry ? k('#aba660', '#243022') : k('#68ab5e', '#1e3829');
      const potCols: [string, string][] = [
        ['#a65e3e', '#1e1719'], ['#8c5239', '#1a1518'], ['#52737a', '#141d24'], ['#b5784a', '#211a1c'],
      ];
      if (n === 4) {
        // Green painted watering can left beside the plants
        R(c, k('#4c8563', '#182b24'), 190, y - 6, 4, 4);
        R(c, k('#66a37d', '#213830'), 188, y - 5, 2, 1);
        R(c, k('#66a37d', '#213830'), 191, y - 7, 3, 1);
      }
      for (let i = 0; i < (n >= 2 ? 12 : 11); i++) {
        const x = 196 + i * 9.4;
        const h = 6 + ((i * 5) % 9);
        const potH = 4 + (i % 2);
        const [pOn, pOff] = potCols[i % potCols.length]!;
        R(c, k(pOn, pOff), x, y - 2 - potH, 5, potH);
        R(c, revived ? k('#3d2518', '#100d10') : k('#c47d58', '#261f22'), x - 0.5, y - 2 - potH, 6, 1);
        const topY = y - 2 - potH - h;
        if (i % 3 === 0) {
          // Tall upright snake-plant / sansevieria blades
          R(c, darkLeaf, x + 1, topY + 1, 1, h - 1);
          R(c, midLeaf, x + 2, topY, 1, h);
          R(c, hiLeaf, x + 3, topY + 2, 1, h - 2);
        } else if (i % 3 === 1) {
          // Broad monstera / ficus canopy
          R(c, darkLeaf, x + 2, topY + 2, 1, h - 2);
          R(c, midLeaf, x - 1, topY, 7, 3);
          R(c, hiLeaf, x, topY - 1, 4, 2);
          R(c, darkLeaf, x + 3, topY + 2, 3, 2);
        } else {
          // Arching fern + trailing vine over pot rim
          R(c, midLeaf, x + 2, topY + 1, 1, h - 1);
          R(c, hiLeaf, x - 2, topY + 1, 4, 2);
          R(c, midLeaf, x + 2, topY, 5, 2);
          R(c, darkLeaf, x + 4, y - 1 - potH, 1, 3);
        }
      }
      if (n === 3) R(c, k('#eeeae0', '#3a4052'), 199, y - 8, 2, 2);
    } else {
      const ringCol = g.watered ? k('#54422c', '#0d1417') : k('#78684b', '#11181c');
      for (let i = 0; i < 12; i++) R(c, ringCol, 197 + i * 9.4, y - 3, 4, 1);
      if (g.watered) R(c, k('#538c4e', '#1a3022'), 246, y - 3, 2, 1);
    }
    if (n === 1) {
      R(c, k('#ede5d5', '#3d4559'), 324, y - 5, 3, 3);
      R(c, k('#c7bfa8', '#2e3547'), 327, y - 4, 1, 2);
    }
    if (n === 3 && g.sailor === 'dark') {
      R(c, k('#dfd8c6', '#3b4257'), 317, y - 4, 5, 2);
      R(c, k('#4d6d8c', '#223147'), 317, y - 5, 5, 1);
    }
  }
  if (f === 2) {
    if (n >= 2) {
      R(c, k('#f4f6fb', '#3a4a70'), 246, top + 1, 5, 3);
      R(c, k('#594c3b', '#1c2438'), 248, top + 3, 1, 1);
    }
    if (!empty) {
      for (const fx of [250, 298]) {
        R(c, k('#4a4033', '#121828'), fx, top + 7, 7, 6);
        R(c, k('#cfdceb', '#21304d'), fx + 1, top + 8, 5, 4);
      }
      desk(196); desk(224); desk(260); desk(290);
    }
  }
  if (f === 1) {
    if (!empty) {
      // Framed building directory board on lobby wall
      R(c, k('#4d3b28', '#121624'), 194, top + 5, 12, 9);
      R(c, k('#212633', '#0c101c'), 195, top + 6, 10, 7);
      for (let ry = top + 7; ry <= top + 11; ry += 2) R(c, k('#d9cfa8', '#2b344d'), 197, ry, 6, 1);
      if (n === 2) {
        R(c, k('#5c4936', '#141824'), 228, top + 7, 10, 4);
        for (let kx = 229; kx <= 235; kx += 2) R(c, k('#e0c782', '#2e3547'), kx, top + 9, 1, 2);
      }
      if (n === 4) {
        // Security man in visored cap & navy uniform with brass thermos
        R(c, skin, 234, y - 21, 4, 4);
        R(c, '#181a24', 236, y - 20, 1, 1);
        R(c, k('#1b253d', '#121828'), 233, y - 23, 6, 2);
        R(c, k('#e6c66e', '#40444d'), 236, y - 23, 1, 1);
        R(c, k('#273759', '#161d30'), 231, y - 17, 9, 4);
        R(c, k('#8ca0bf', '#263047'), 234, y - 17, 2, 2);
        light(c, 246, y - 16, 15, 'rgba(255,220,145,0.3)');
        R(c, k('#cfa859', '#4a4335'), 248, y - 19, 3, 5);
        R(c, k('#e6dec8', '#383840'), 245, y - 16, 2, 2);
      }
      // Panelled mahogany reception desk with brass lip & ledger book
      R(c, k('#9e7d52', '#1d2438'), 217, y - 14, 36, 1);
      R(c, trim, 218, y - 13, 34, 2);
      R(c, body, 220, y - 11, 30, 9);
      for (const cx of [222, 231, 240]) R(c, k('#634b34', '#101524'), cx, y - 10, 7, 6);
      // Open incident ledger ("the book") & small brass bell
      const bx = n === 4 ? 238 : 222;
      R(c, k('#6e322c', '#241a24'), bx, y - 15, 8, 1);
      R(c, k('#f0ead8', '#3e4861'), bx + 1, y - 16, 6, 1);
      R(c, k('#d9b862', '#333847'), 248, y - 15, 2, 1);
      if (n === 3) {
        R(c, k('#f2eee4', '#2e3446'), 233, y - 15, 5, 1);
        R(c, k('#c9965b', '#2a2630'), 234, y - 16, 3, 1);
      }
    }
    // Glazed brass-framed lobby entrance door & transom
    R(c, '#0e131f', 339, top + 1, 11, LEVEL - 5);
    R(c, k('#9c824c', '#1e2638'), 340, top + 2, 10, LEVEL - 6);
    R(c, k('#7da3ba', '#1b2840'), 341, top + 3, 8, 4);
    R(c, k('#93bad1', '#22324f'), 341, top + 8, 8, LEVEL - 13);
    const mullionX = 345 + (doorSpin > 0 ? Math.round(Math.sin(doorSpin * Math.PI * 2) * 2) : 0);
    R(c, k('#c4e0f0', '#2e4263'), mullionX, top + 8, 1, LEVEL - 13);
    R(c, k('#d9b86c', '#2a3347'), 342, top + 15, 6, 1);

    // Conduit pipe & cast-iron lobby master breaker box
    R(c, k('#525866', '#141926'), 315, top, 1, LEVEL - 2);
    R(c, k('#434957', '#141926'), 314, y - 11, 3, 9);
    R(c, k('#6e7582', '#21283a'), 311, y - 20, 8, 9);
    R(c, k('#98a0ad', '#2c354d'), 311, y - 20, 8, 1);
    R(c, k('#cfc9ba', '#394257'), 312, y - 18, 6, 6);
    R(c, lit ? '#cf5346' : '#636e85', 313, lit ? y - 18 : y - 14, 4, 2);
    R(c, k('#2b303b', '#141926'), 318, lit ? y - 19 : y - 13, 2, 3);
    if (spark > 0) {
      light(c, 315, y - 16, 24 * spark, `rgba(170,225,255,${0.68 * spark})`);
      R(c, '#ffffff', 314, y - 17, 3, 3);
    }
  }
  if (n === 3) {
    // Festive paper garland loops & coloured bulbs
    for (let i = 0; i < 16; i++)
      R(c, lit ? ['#cf5346', '#ebd467', '#58ab54'][i % 3]! : '#1e263a', 194 + i * 8, top + 2 + ((i * 3) % 4), 2, 2);
  }
  if (n === 4 && f !== 1) {
    // Packed cardboard archive boxes with tape & white label
    R(c, k('#ab824e', '#1c1c26'), 186, y - 10, 10, 8);
    R(c, k('#c79c65', '#252634'), 186, y - 10, 10, 1);
    R(c, k('#ebe4d3', '#32364a'), 189, y - 8, 4, 2);
    R(c, k('#8f6b3e', '#171721'), 187, y - 16, 8, 6);
    R(c, k('#ab8350', '#20212e'), 187, y - 16, 8, 1);
  }
  if (f !== 1) {
    // Wall switch plate with bevel & rocker
    R(c, k('#9c9484', '#262e42'), 177, y - 18, 6, 8);
    R(c, k('#e3dcc8', '#3d465c'), 178, y - 17, 4, 6);
    R(c, lit ? '#cf5346' : '#66718a', 179, lit ? y - 16 : y - 14, 2, 2);
  }

  // Recessed stairwell alcove, iron banister, treads & bulkhead light
  R(c, k('#2e281f', '#0a0d16'), 327, y - 22, 14, 20);
  R(c, k('#5c503d', '#161d2e'), 327, y - 22, 1, 20);
  for (let i = 0; i < 5; i++) {
    R(c, k('#968769', '#252e45'), 329 + i * 2, y - 4 - i * 3, 11 - i * 2, 1);
    R(c, k('#4a4031', '#111624'), 329 + i * 2, y - 3 - i * 3, 11 - i * 2, 2);
  }
  // Diagonal stair handrail
  c.strokeStyle = k('#756347', '#1d2538');
  c.beginPath();
  c.moveTo(329, y - 8);
  c.lineTo(339, y - 19);
  c.stroke();
  if (n === 3 && g.sailor !== 'dark' && f !== 1) {
    R(c, lit ? '#e6ecf5' : '#3a465e', 328, y - 14, 1, 4);
    R(c, lit ? '#ebd467' : '#404438', 328, y - 9, 1, 3);
  }
  if (n === 4 && f !== 1) {
    R(c, '#12131a', 331, y - 7, 4, 1);
    R(c, '#12131a', 333, y - 10, 3, 1);
  }
  if (aboveL > L + 0.12) {
    const bleed = (aboveL - L) * 0.2;
    c.fillStyle = `rgba(255,232,178,${bleed})`;
    c.beginPath();
    c.moveTo(327, top); c.lineTo(341, top); c.lineTo(341, y - 2); c.lineTo(323, y - 2);
    c.fill();
  }

  // Desk lamps (Floor 4 emerald banker's lamp with pull-chain; Floor 5 warm brass shade)
  const lx = LAMP_X[f];
  if (s.lamp !== null && lx !== undefined) {
    const stem = lit ? '#8c7444' : '#3a3830';
    const shadeOff = f === 4 ? (lit ? '#3d6b52' : '#1e362e') : (lit ? '#6e6045' : '#282e3d');
    R(c, stem, lx, y - 15, 1, 4);
    R(c, stem, lx - 2, y - 12, 5, 1);
    if (s.lamp) {
      light(c, lx, y - 14, lit ? 18 : 38, f === 4 ? 'rgba(155,250,180,0.54)' : 'rgba(255,220,140,0.54)');
      R(c, f === 4 ? '#4eb876' : '#e8be64', lx - 3, y - 18, 7, 3);
      R(c, f === 4 ? '#8ef0ad' : '#ffe299', lx - 2, y - 18, 5, 1);
      R(c, '#fff9e0', lx - 2, y - 15, 5, 1);
      if (f === 4) R(c, '#c9ab63', lx + 2, y - 14, 1, 2); // brass pull-chain
    } else {
      R(c, shadeOff, lx - 3, y - 18, 7, 3);
    }
  }

  if (cleanerHereX !== null && !empty) {
    // Cleaner's galvanised mop bucket with wringer handle parked by the lift landing
    R(c, k('#788396', '#21293d'), 172, y - 6, 5, 4);
    R(c, k('#b2bdd0', '#333f59'), 172, y - 6, 5, 1);
    R(c, k('#6cc2de', '#264d63'), 173, y - 6, 3, 1);
    R(c, k('#cfa857', '#3d392e'), 176, y - 8, 1, 2);
  }

  for (const w of wet) {
    if (w.floor !== f || w.a <= 0) continue;
    const sheen = L > 0.35
      ? `rgba(255,248,224,${0.28 * w.a})`
      : s.lamp === true && f === 4
        ? `rgba(170,245,195,${0.22 * w.a})`
        : `rgba(155,185,235,${0.18 * w.a})`;
    c.fillStyle = sheen;
    c.fillRect(Math.round(w.x - 3), y - 3, 6, 1);
  }

  for (let i = 0; i < s.dust.length; i++) {
    const x = s.dust[i]!;
    const col = lit ? '#eadcc0' : '#4d5875';
    R(c, col, x - 2, y - 3, 2, 1);
    R(c, col, x + 1, y - 3, 3, 1);
    if (n === 3) {
      const partyCol = lit ? ['#d86559', '#ebd774', '#66b562'][i % 3]! : '#3c4966';
      R(c, partyCol, x - 1, y - 4, 2, 1);
    } else if (n === 4) {
      R(c, lit ? '#c49b66' : '#3d4254', x - 1, y - 4, 3, 1);
    } else {
      R(c, col, x - 1, y - 4, 2, 1);
    }
  }

  if (unread && unread.size > 0) {
    for (const item of THINGS[f]) {
      if (item.kind !== 'look' || !item.id || item.glintDy === undefined || !unread.has(item.id)) continue;
      const pulse = still ? 0.48 : 0.26 + 0.28 * (0.5 + 0.5 * Math.sin(t * 2.6 + item.x));
      c.fillStyle = `rgba(252,228,168,${pulse})`;
      c.fillRect(item.x, y + item.glintDy, 1, 1);
      if (pulse > 0.36) {
        c.fillRect(item.x - 1, y + item.glintDy, 3, 1);
        c.fillRect(item.x, y + item.glintDy - 1, 1, 3);
      }
    }
  }

  if (focus && focus.floor === f) {
    const fx = Math.round(focus.x);
    if (holdP > 0.02) {
      R(c, 'rgba(8,12,22,0.9)', fx - 6, y - 26, 13, 3);
      R(c, '#594a30', fx - 5, y - 26, 11, 1);
      R(c, '#f4d58a', fx - 5, y - 25, Math.max(1, Math.round(11 * holdP)), 1);
    } else {
      const bob = still ? 0 : Math.round(Math.sin(t * 4.5) * 0.6);
      const fy = (focus.y ?? y - 24) + bob;
      c.globalAlpha = still ? 0.86 : 0.68 + 0.25 * Math.sin(t * 4.5);
      R(c, '#f4d58a', fx - 2, fy, 5, 1);
      R(c, '#fff3c4', fx - 1, fy, 3, 1);
      R(c, '#f4d58a', fx - 1, fy + 1, 3, 1);
      R(c, '#f4d58a', fx, fy + 2, 1, 1);
      c.globalAlpha = 1;
    }
  }

  c.restore();
  // Structural cutaway floor slab with steel flange & rivets
  R(c, '#0a0d17', X0, y - 2, X1 - X0, 2);
  R(c, '#212940', X0, y - 2, X1 - X0, 1);
  c.fillStyle = '#2d3754';
  for (let rx = X0 + 8; rx < X1 - 4; rx += 18) c.fillRect(rx, y - 2, 1, 1);
}

export function cleaner(
  c: C, x: number, y: number, dir: number, walk: number,
  inLift: boolean, lit: boolean, mop = true, resting = false, reaching = false,
): void {
  const step = walk > 0 ? Math.floor(walk * 8) % 2 : 0;
  const bright = lit || inLift;
  const coatMid = bright ? '#4d7b91' : '#5e8fa8';
  const coatHi = bright ? '#6d9db3' : '#7eb0ca';
  const coatSh = bright ? '#365869' : '#446b80';
  const apron = bright ? '#90b6c7' : '#a3c6d6';
  const px = Math.round(x);
  const fy = Math.round(y) - 2;

  // Articulated legs & work boots
  R(c, '#182032', px - 2, fy - 4, 2, 3 - step);
  R(c, '#232e47', px + 1, fy - 4, 2, 2 + step);
  R(c, '#12131c', px - 2 - (dir < 0 ? 1 : 0), fy - 1 - step, 3, 1);
  R(c, '#12131c', px + 1, fy - 2 + step, 3 - (dir < 0 ? 1 : 0), 1);

  // 3-tone work smock, white collar & apron
  R(c, coatSh, px - 3, fy - 11, 6, 7);
  R(c, coatMid, dir > 0 ? px - 2 : px - 3, fy - 11, 5, 7);
  R(c, coatHi, dir > 0 ? px + 1 : px - 3, fy - 11, 2, 5);
  R(c, bright ? '#e8e3d5' : '#9aa6bd', px - 1, fy - 11, 2, 1);
  if (mop) {
    R(c, apron, px - 2 + (dir > 0 ? 1 : 0), fy - 9, 3, 5);
    R(c, bright ? '#b5d4e3' : '#bfdceb', px - 1 + (dir > 0 ? 1 : 0), fy - 9, 1, 4);
  } else if (!reaching) {
    R(c, coatSh, px - 1, fy - 8, 2, 3);
  }

  // Sculpted head, eye pixel & coiled hair bun
  const headLift = resting && !mop ? 1 : 0;
  const hy = fy - 15 - headLift;
  R(c, '#c48f6b', px - 2, hy, 4, 4);
  R(c, '#dfa982', dir > 0 ? px - 1 : px - 2, hy, 3, 4);
  R(c, '#181722', dir > 0 ? px + 1 : px - 2, hy + 1, 1, 1);
  R(c, '#594e4a', px - 2 - (dir > 0 ? 1 : 0), hy - 1, 5, 2);
  R(c, '#756762', px - 1, hy - 1, 3, 1);
  R(c, '#473e3b', dir > 0 ? px - 4 : px + 2, hy, 2, 3);
  R(c, '#594e4a', dir > 0 ? px - 5 : px + 3, hy + 1, 2, 2); // hair bun

  if (reaching && !inLift) {
    R(c, coatHi, dir > 0 ? px + 2 : px - 5, fy - 12, 3, 2);
    R(c, '#dfa982', dir > 0 ? px + 4 : px - 6, fy - 13, 2, 2);
  }
  if (inLift || !mop) return;
  if (resting) {
    const rx = px + dir * 3;
    R(c, '#b5925e', rx, fy - 11, 1, 9);
    R(c, '#7c8799', rx, fy - 3, 1, 1);
    R(c, '#ede9dc', rx - 2, fy - 2, 5, 2);
    R(c, '#c7bfb0', rx - 1, fy - 1, 3, 1);
    R(c, '#dfa982', rx - 1, fy - 12, 3, 2);
    return;
  }
  const mx = px + dir * 6;
  c.strokeStyle = '#b5925e';
  c.beginPath();
  c.moveTo(px + dir * 2 + 0.5, fy - 9.5);
  c.lineTo(mx + 0.5, fy - 1.5);
  c.stroke();
  R(c, '#7c8799', mx, fy - 3, 1, 1);
  R(c, '#f0ece0', mx - 2, fy - 2, 5, 2);
  R(c, '#c4bcb0', mx - 2, fy - 1, 5, 1);
  R(c, '#ded8c8', mx - 1, fy - 3, 3, 1);
}

// ---- at home ---------------------------------------------------------------

const FULL = fullWorld();

interface SeatOpts {
  x: number;
  coat: string;
  coatHi: string;
  coatSh: string;
  collar: string;
  hair: string;
  hairHi: string;
  trousers: string;
  dir: number;
  bun?: boolean;
  atTable?: boolean;
  candleRim?: boolean;
}

function drawChairAndBody(c: C, o: SeatOpts): void {
  const {
    x, coat, coatHi, coatSh, collar, hair, hairHi, trousers, dir,
    bun = false, candleRim = false,
  } = o;
  const backX = dir > 0 ? x - 10 : x + 7;
  const frontLegX = dir > 0 ? x + 5 : x - 7;

  // Turned wooden spindle chair with finial, spindles, seat & stretcher rail
  const railX = dir > 0 ? x - 10 : x + 1;
  R(c, '#4f3524', backX, 129, 3, 2);
  R(c, '#2e1f15', backX, 131, 3, 58);
  R(c, '#452e20', backX + (dir > 0 ? 2 : 0), 131, 1, 34);
  R(c, '#3d281b', railX, 134, 9, 2);
  R(c, '#291b12', dir > 0 ? x - 7 : x + 5, 136, 1, 28);
  R(c, '#473020', x - 8, 165, 16, 3);
  R(c, '#5e402b', x - 8, 165, 16, 1);
  R(c, '#261911', frontLegX, 168, 2, 21);
  R(c, '#21150e', Math.min(backX, frontLegX), 179, Math.abs(frontLegX - backX) + 2, 1);

  // Seated legs, knee highlight & shoes
  const kneeX = dir > 0 ? x + 4 : x - 9;
  R(c, trousers, dir > 0 ? x - 6 : x - 8, 159, 14, 6);
  R(c, trousers, kneeX, 161, 5, 25);
  R(c, candleRim ? '#283047' : '#262b3d', dir > 0 ? kneeX + 3 : kneeX, 161, 2, 14);
  R(c, '#121118', dir > 0 ? kneeX : kneeX - 2, 186, 7, 3);
  R(c, '#2c2624', dir > 0 ? kneeX + 4 : kneeX - 2, 188, 3, 1);

  // 3-tone torso, collar & neck
  R(c, coatSh, x - 7, 137, 14, 23);
  R(c, coat, dir > 0 ? x - 5 : x - 7, 137, 12, 23);
  R(c, coatHi, dir > 0 ? x + 3 : x - 7, 138, 4, 16);
  R(c, collar, x - 4, 135, 8, 3);
  if (candleRim) R(c, '#f5d5a8', dir > 0 ? x + 6 : x - 7, 138, 1, 12);

  // Sculpted 3/4 profile head (brow, eye, nose, mouth shadow, jaw, hair & bun)
  R(c, '#bd8662', x - 3, 133, 6, 3);
  R(c, '#c48d68', x - 5, 122, 10, 12);
  R(c, '#dfa982', dir > 0 ? x - 3 : x - 5, 122, 8, 11);
  R(c, '#bd8662', x - 4, 133, 8, 1);
  // Protruding nose bridge & tip
  R(c, candleRim ? '#f5cba0' : '#e6b38e', dir > 0 ? x + 5 : x - 6, 127, 1, 3);
  R(c, '#ad7757', dir > 0 ? x + 4 : x - 5, 130, 1, 1);
  // Quiet lip shadow
  R(c, '#b0785c', dir > 0 ? x + 2 : x - 4, 131, 2, 1);
  // Brow & expressive eye
  const eyeX = dir > 0 ? x + 2 : x - 3;
  R(c, hair, dir > 0 ? x + 1 : x - 4, 125, 3, 1);
  if (candleRim) R(c, '#f7d2a6', dir > 0 ? x + 4 : x - 5, 123, 1, 9);
  R(c, '#16141f', eyeX, 126, 1, 2);
  // Hair crown, side locks, ear & optional coiled bun
  R(c, hair, x - 6, 119, 12, 4);
  R(c, hairHi, x - 4, 119, 7, 1);
  R(c, hair, dir > 0 ? x - 7 : x + 4, 121, 3, 11);
  R(c, '#c9926d', dir > 0 ? x - 4 : x + 3, 127, 1, 3); // ear
  if (bun) {
    const bx = dir > 0 ? x - 10 : x + 7;
    R(c, hair, bx, 124, 3, 5);
    R(c, hairHi, bx + (dir > 0 ? 0 : 2), 125, 1, 3);
  }
}

function drawSeatedArm(c: C, o: SeatOpts): void {
  const { x, coat, coatHi, dir, atTable = true, candleRim = false } = o;
  if (atTable) {
    const ax = dir > 0 ? x + 2 : x - 13;
    R(c, coat, ax, 144, 11, 5);
    R(c, coatHi, ax, 144, 11, 1);
    const hx = dir > 0 ? ax + 11 : ax - 4;
    R(c, candleRim ? '#f0c496' : '#dfa982', hx, 146, 4, 3);
    R(c, '#bd8662', hx, 148, 4, 1);
  } else {
    const ax = dir > 0 ? x - 1 : x - 8;
    R(c, coat, ax, 144, 4, 11);
    R(c, '#dfa982', dir > 0 ? ax + 1 : ax - 2, 155, 4, 3);
  }
}

export function homeScene(
  c: C, dark: boolean, scope: number, t: number, still: boolean, night: number, sonWarm = false,
): void {
  // Subtle striped wallpaper, picture rail, wooden dado & wainscot panelling
  R(c, dark ? '#0b0911' : '#211c29', 0, 0, W, 128);
  c.fillStyle = dark ? 'rgba(255,195,130,0.018)' : 'rgba(255,236,205,0.032)';
  for (let wx = 6; wx < W; wx += 12) c.fillRect(wx, 18, 4, 110);
  R(c, dark ? '#171321' : '#332b3d', 0, 17, W, 2);
  R(c, dark ? '#14101c' : '#2b2333', 0, 128, W, 40);
  R(c, dark ? '#241c2b' : '#45384f', 0, 128, W, 2);
  c.fillStyle = dark ? '#0e0b14' : '#211a28';
  for (let px = 16; px < W; px += 24) c.fillRect(px, 132, 1, 34);

  // Perspective floorboards, woven rug under table & moulded skirting
  R(c, dark ? '#1b1521' : '#362c38', 0, 167, W, 5);
  R(c, dark ? '#292030' : '#4a3d4d', 0, 167, W, 1);
  R(c, dark ? '#110d14' : '#241d24', 0, 172, W, H - 172);
  c.fillStyle = dark ? '#0a070d' : '#1a141b';
  for (const py of [180, 190, 203, 219, 238, 260]) c.fillRect(0, py, W, 1);
  R(c, dark ? '#22141c' : '#4a2933', 186, 185, 164, 9);
  R(c, dark ? '#332028' : '#6b3f49', 190, 187, 156, 5);
  R(c, dark ? '#45312a' : '#9c7c54', 184, 186, 2, 7);
  R(c, dark ? '#45312a' : '#9c7c54', 350, 186, 2, 7);

  // Casement window looking out onto the town & sky
  c.save();
  c.beginPath();
  c.rect(60, 24, 120, 92);
  c.clip();
  sky(c, dark ? scope + 1 : 0, t, still, FULL);
  c.translate(-20, -118);
  town(c, dark ? scope + 1 : 0, t, still, FULL, night, false);
  c.restore();

  // Winter frost in window corners + wooden casement mullions + sill herb pot + pleated curtains
  if (night >= 3) {
    c.fillStyle = 'rgba(210,226,248,0.25)';
    c.fillRect(61, 112, 6, 3);
    c.fillRect(114, 113, 4, 2);
    c.fillRect(173, 112, 6, 3);
  }
  R(c, '#332a38', 56, 20, 128, 4);
  R(c, '#2d2533', 56, 20, 4, 96);
  R(c, '#2d2533', 180, 20, 4, 96);
  R(c, '#2d2533', 118, 24, 4, 92);
  R(c, '#251e2b', 60, 68, 120, 2);
  // Curtain rod, finials & draped curtains
  R(c, dark ? '#4a3c2c' : '#8c7248', 44, 16, 152, 2);
  R(c, dark ? '#635039' : '#b5945e', 42, 15, 3, 4);
  R(c, dark ? '#635039' : '#b5945e', 195, 15, 3, 4);
  for (const [cx, dirC] of [[46, 1], [181, -1]] as const) {
    R(c, dark ? '#261822' : '#523442', cx, 18, 13, 108);
    R(c, dark ? '#362230' : '#6b4557', cx + (dirC > 0 ? 2 : 5), 18, 4, 106);
    R(c, dark ? '#1a1018' : '#3b242f', cx + (dirC > 0 ? 8 : 2), 20, 2, 104);
  }
  R(c, '#473c4f', 52, 116, 136, 4);
  R(c, '#342b3b', 54, 120, 132, 2);
  // Small potted kitchen herb on windowsill
  R(c, dark ? '#3b241d' : '#8c4f38', 164, 110, 6, 6);
  R(c, dark ? '#1d3024' : '#3f7349', 163, 106, 8, 4);
  R(c, dark ? '#284232' : '#589462', 165, 104, 4, 3);

  // Kitchen shelf with canisters, framed picture & brass pendulum clock
  R(c, dark ? '#2b2029' : '#4d3b45', 200, 78, 32, 2);
  R(c, dark ? '#1d151c' : '#362930', 204, 80, 2, 4);
  R(c, dark ? '#1d151c' : '#362930', 226, 80, 2, 4);
  R(c, dark ? '#3d3745' : '#cfc7b4', 203, 72, 5, 6);
  R(c, dark ? '#54463d' : '#a66b4c', 203, 71, 5, 1);
  R(c, dark ? '#342e3b' : '#b5ac99', 210, 74, 4, 4);
  R(c, dark ? '#2c3b3b' : '#58807a', 217, 70, 6, 8);
  R(c, dark ? '#3a4d4d' : '#7aa39c', 218, 71, 2, 5);

  // Framed coastal picture on wall
  R(c, dark ? '#241b1a' : '#523b2c', 286, 46, 22, 16);
  R(c, dark ? '#302c3b' : '#dfd9c8', 288, 48, 18, 12);
  R(c, dark ? '#1f283d' : '#5b7fa3', 290, 50, 14, 5);
  R(c, dark ? '#182030' : '#345475', 290, 55, 14, 3);

  // Brass-rimmed wall clock with pendulum
  R(c, dark ? '#383028' : '#8c7245', 345, 50, 11, 11);
  R(c, dark ? '#332d3d' : '#e8e2d0', 346, 51, 9, 9);
  R(c, dark ? '#181420' : '#2e2830', 350, 53, 1, 4);
  R(c, dark ? '#181420' : '#2e2830', 350, 56, 3, 1);
  R(c, dark ? '#383028' : '#8c7245', 350, 61, 1, 4);
  R(c, dark ? '#4d4132' : '#bfa062', 349, 64, 3, 2);

  // Cast-iron ribbed radiator with valve & pipe
  R(c, dark ? '#1c1724' : '#302938', 84, 133, 72, 28);
  for (let rx = 87; rx < 154; rx += 6) {
    R(c, dark ? '#110e17' : '#1f1a26', rx, 135, 4, 24);
    R(c, dark ? '#251f30' : '#40374a', rx, 135, 2, 23);
  }
  R(c, dark ? '#2b2420' : '#6e5a3e', 156, 136, 3, 2);
  R(c, dark ? '#17131f' : '#282230', 157, 138, 1, 29);

  // Son's 4-panel bedroom door with moulded architrave
  R(c, dark ? '#16121d' : '#2b2333', 382, 36, 56, 136);
  R(c, '#120f18', 385, 39, 50, 133);
  if (!dark && sonWarm) {
    R(c, '#3d3024', 388, 42, 4, 129);
    R(c, '#f5d28e', 388, 42, 2, 129);
    R(c, '#292230', 392, 42, 40, 129);
    for (const [py, ph] of [[48, 48], [106, 54]] as const) {
      R(c, '#1e1824', 397, py, 12, ph);
      R(c, '#1e1824', 413, py, 12, ph);
    }
    R(c, '#b5985b', 395, 102, 4, 2);
    light(c, 390, 152, 38, 'rgba(255,208,132,0.32)');
  } else {
    R(c, dark ? '#201b28' : '#2d2636', 388, 42, 44, 129);
    for (const [py, ph] of [[48, 48], [106, 54]] as const) {
      R(c, dark ? '#17131e' : '#221c29', 393, py, 14, ph);
      R(c, dark ? '#17131e' : '#221c29', 411, py, 14, ph);
      R(c, dark ? '#282233' : '#393045', 393, py + ph, 14, 1);
      R(c, dark ? '#282233' : '#393045', 411, py + ph, 14, 1);
    }
    R(c, dark ? '#52493a' : '#ab9057', 392, 102, 4, 2);
    if (!dark) {
      light(c, 410, 172, 38, 'rgba(90,152,255,0.38)');
      R(c, '#73a6ff', 389, 170, 42, 2);
    }
  }

  if (dark) {
    const f = still ? 0 : Math.sin(t * 9) * 2.5 + Math.sin(t * 23) * 1.5;
    light(c, 268, 128, 128 + f, 'rgba(255,174,82,0.52)');
    light(c, 268, 126, 46 + f, 'rgba(255,226,158,0.48)');
  } else {
    light(c, 268, 68, 144, 'rgba(255,236,190,0.38)');
    // Pleated pendant ceiling lamp & warm inner bulb
    R(c, '#3a333c', 268, 0, 1, 19);
    R(c, '#8c7248', 266, 18, 5, 2);
    R(c, '#dfd2ad', 261, 20, 15, 2);
    R(c, '#f4e7c1', 259, 22, 19, 4);
    c.fillStyle = '#cfc099';
    for (let px = 261; px <= 275; px += 3) c.fillRect(px, 22, 1, 4);
    R(c, '#fff9e2', 264, 26, 9, 2);
  }

  const cleanerSeat: SeatOpts = {
    x: 222, coat: '#4d7a8f', coatHi: '#6b9ab0', coatSh: '#355666', collar: '#ded6c3',
    hair: '#5c504c', hairHi: '#7d6e68', trousers: '#1c2130', dir: 1, bun: true, candleRim: dark,
  };
  const sonSeat: SeatOpts = {
    x: 312, coat: '#8c5849', coatHi: '#ab705e', coatSh: '#633c31', collar: '#523229',
    hair: '#291f1c', hairHi: '#42322d', trousers: '#1d2232', dir: -1, candleRim: dark,
  };
  const guestSeat: SeatOpts = {
    x: 352, coat: '#6b6948', coatHi: '#85825c', coatSh: '#4a4931', collar: '#bdb7a4',
    hair: '#8f8982', hairHi: '#b3ada4', trousers: '#232028', dir: -1, atTable: false, candleRim: dark,
  };

  drawChairAndBody(c, cleanerSeat);
  if (dark) {
    drawChairAndBody(c, sonSeat);
    if (night === 1) drawChairAndBody(c, guestSeat);
  }

  // Grained timber kitchen table with overhang & apron rail
  R(c, dark ? '#593b25' : '#705339', 198, 150, 140, 3);
  R(c, dark ? '#755034' : '#8c6949', 200, 150, 136, 1);
  R(c, dark ? '#382416' : '#4a3524', 200, 153, 136, 3);
  R(c, '#291b12', 204, 156, 4, 33);
  R(c, '#3b271a', 204, 156, 1, 33);
  R(c, '#291b12', 328, 156, 4, 33);
  R(c, '#3b271a', 331, 156, 1, 33);

  drawSeatedArm(c, cleanerSeat);
  if (dark) {
    drawSeatedArm(c, sonSeat);
    if (night === 1) drawSeatedArm(c, guestSeat);
    const f = still ? 0 : Math.sin(t * 13);
    // Brass chamberstick with finger loop, wax drip & 3-tone flame
    R(c, '#a88446', 262, 149, 13, 1);
    R(c, '#cfb06b', 264, 148, 9, 1);
    R(c, '#a88446', 274, 147, 2, 2);
    R(c, '#dfd5ba', 266, 137, 5, 11);
    R(c, '#f2ead4', 267, 137, 2, 11);
    R(c, '#f2ead4', 265, 141, 1, 4); // wax drip
    R(c, '#261e1b', 268, 136, 1, 1); // wick
    R(c, '#ff9d3b', 267, 129 - f, 3, 7 + f);
    R(c, '#ffda78', 267, 131 - f * 0.5, 3, 5 + f * 0.5);
    R(c, '#fffbe6', 268, 133, 1, 3);
    if (!still) {
      const wy = 123 - ((t * 4) % 8);
      c.fillStyle = 'rgba(210,195,175,0.16)';
      c.fillRect(268 + Math.round(Math.sin(t * 3) * 0.7), Math.round(wy), 1, 1);
    }
    if (night >= 2) {
      // Stoneware teapot & two mugs on the table
      R(c, '#8c5e47', 284, 145, 7, 5);
      R(c, '#a87459', 285, 144, 5, 1);
      R(c, '#8c5e47', 282, 146, 2, 2);
      R(c, '#dfd8c5', 294, 147, 3, 3);
      R(c, '#dfd8c5', 252, 147, 3, 3);
    }
  } else {
    // Covered supper plate, napkin & housekeys
    R(c, '#e8e0cc', 258, 149, 18, 1);
    R(c, '#d4cbb6', 261, 146, 12, 3);
    R(c, '#ebe4d3', 263, 145, 8, 1);
    R(c, '#9c9688', 254, 149, 3, 1);
    R(c, '#d4a64a', 281, 149, 5, 1);
    R(c, '#b84c42', 286, 149, 2, 1);
    if (sonWarm) {
      R(c, '#dfd6c5', 245, 145, 4, 5);
      R(c, '#bfb5a2', 249, 146, 1, 3);
      if (!still) {
        c.fillStyle = 'rgba(235,228,215,0.24)';
        c.fillRect(246, 142 - Math.round((t * 3) % 3), 2, 2);
      }
    }
  }
}

/** The end in the dark: one match, then one candle. flame: 0 to 1. */
export function matchScene(c: C, flame: number, t: number, still: boolean): void {
  R(c, '#000', 0, 0, W, H);
  if (flame <= 0) return;
  c.save();
  c.globalAlpha = flame;
  const f = still ? 0 : Math.sin(t * 9) * 2.5 + Math.sin(t * 23) * 1.5;
  light(c, 240, 118, 158 * flame + f, 'rgba(255,168,76,0.56)');
  light(c, 240, 112, 50 + f, 'rgba(255,228,162,0.62)');

  const cleanerSeat: SeatOpts = {
    x: 182, coat: '#4d7a8f', coatHi: '#6b9ab0', coatSh: '#294452', collar: '#ded6c3',
    hair: '#5c504c', hairHi: '#7d6e68', trousers: '#151926', dir: 1, bun: true, candleRim: true,
  };
  const sonSeat: SeatOpts = {
    x: 298, coat: '#8c5849', coatHi: '#ab705e', coatSh: '#523027', collar: '#472b23',
    hair: '#291f1c', hairHi: '#42322d', trousers: '#161a26', dir: -1, candleRim: true,
  };
  drawChairAndBody(c, cleanerSeat);
  drawChairAndBody(c, sonSeat);

  // Deeply rim-lit timber table
  R(c, '#523622', 150, 150, 180, 3);
  R(c, '#785133', 154, 150, 172, 1);
  R(c, '#332014', 152, 153, 176, 3);
  R(c, '#24170f', 162, 156, 4, 33);
  R(c, '#24170f', 314, 156, 4, 33);

  drawSeatedArm(c, cleanerSeat);
  drawSeatedArm(c, sonSeat);

  // Brass chamberstick, tall ivory candle with wax rivulets, wick & 3-tone flame
  R(c, '#a88446', 233, 149, 15, 1);
  R(c, '#cfb06b', 235, 148, 11, 1);
  R(c, '#a88446', 247, 146, 2, 3);
  R(c, '#dbd0b4', 237, 125, 7, 23);
  R(c, '#f2ead4', 238, 125, 3, 23);
  R(c, '#f2ead4', 236, 130, 1, 6);
  R(c, '#e6dcc2', 244, 134, 1, 8);
  R(c, '#241c19', 240, 123, 1, 2);
  const l = still ? 0 : Math.sin(t * 13);
  R(c, '#ff9836', 238, 112 - l, 5, 11 + l);
  R(c, '#ffd978', 239, 114 - l * 0.5, 3, 9 + l * 0.5);
  R(c, '#fffce8', 240, 117, 1, 5);
  c.restore();
}
