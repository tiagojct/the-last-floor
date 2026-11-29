// The rules of the game. No drawing, no input, no text.

export type Floor = 1 | 2 | 3 | 4 | 5 | 6 | 7; // 1 is the lobby
export const FLOORS: readonly Floor[] = [7, 6, 5, 4, 3, 2, 1];
export const LAST_NIGHT = 5;
export const FREE_NIGHT = 4; // the security man does not write the light down
export const QUARTER_HOUR = 2.1; // euros
export const LAST_PAYMENT = 940;

export interface FloorState {
  ceiling: boolean;
  lamp: boolean | null; // null: no lamp on this floor tonight
  dust: number[]; // x positions
}

export type Ending = 'dark' | 'lamp' | 'dismissed';
/** What someone got on the night they asked for a lamp: their lamp, harsh ceiling glare, or the dark. */
export type Fate = 'unknown' | 'lit' | 'glare' | 'dark';

export interface Outcome {
  dark: boolean;
  scope: number; // 0 street, 1 district, 2 city, 3 country, 4 continent, 5 night side
  lights: number; // lights left on
  strike: number; // 0 when no light went into the book, else 1, 2 or 3
  free: boolean; // a light was left, and nobody wrote it down
  ending: Ending | null;
}

export interface Game {
  night: number;
  floors: Record<Floor, FloorState>;
  strikes: number;
  darks: number;
  docked: number;
  swept: number;
  dustSeen: number;
  watered: boolean;
  coveredParrot: boolean;
  ending: Ending | null;
  parrot: Fate; // night 1, floor 5
  sailor: Fate; // night 2, floor 4
  neighbour: Fate; // night 3, any light
}

const LAMP_ON: Record<number, number[]> = { 4: [0, 2, 5], 5: [1] }; // floor: nights
const MIN_SCOPE = [0, 0, 0, 3, 4, 5];

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function floorsFor(night: number): Record<Floor, FloorState> {
  const rand = rng(100 + night);
  const out = {} as Record<Floor, FloorState>;
  const last = night === LAST_NIGHT;
  for (const f of FLOORS) {
    const count = last ? 0 : night === 3 ? 3 : 2;
    const dust: number[] = [];
    for (let i = 0; i < count; i++) dust.push(Math.round(192 + ((i + rand()) * 124) / count));
    const hasLamp = f === 4 || (f === 5 && !last);
    out[f] = { ceiling: true, lamp: hasLamp ? LAMP_ON[f]!.includes(night) : null, dust };
  }
  return out;
}

function dustCount(g: Game): number {
  return FLOORS.reduce((n, f) => n + g.floors[f].dust.length, 0);
}

export function newGame(): Game {
  const g: Game = {
    night: 0, floors: floorsFor(0), strikes: 0, darks: 0, docked: 0, swept: 0, dustSeen: 0,
    watered: false, coveredParrot: false, ending: null,
    parrot: 'unknown', sailor: 'unknown', neighbour: 'unknown',
  };
  g.dustSeen = dustCount(g);
  return g;
}

export function startNight(g: Game, night: number): void {
  g.night = night;
  g.floors = floorsFor(night);
  g.dustSeen += dustCount(g);
}

export function toggleCeiling(g: Game, f: Floor): boolean {
  return (g.floors[f].ceiling = !g.floors[f].ceiling);
}

export function toggleLamp(g: Game, f: Floor): boolean {
  const s = g.floors[f];
  if (s.lamp === null) return false;
  return (s.lamp = !s.lamp);
}

export function waterPlants(g: Game): boolean {
  if (g.night !== FREE_NIGHT || g.watered) return false;
  g.watered = true;
  return true;
}

export function coverParrot(g: Game): boolean {
  if (g.night !== 0 || g.coveredParrot) return false;
  g.coveredParrot = true;
  return true;
}

/** Sweeps every patch of dust within reach. Returns how many. */
export function sweep(g: Game, f: Floor, x: number, reach = 5): number {
  const s = g.floors[f];
  const before = s.dust.length;
  s.dust = s.dust.filter((d) => Math.abs(d - x) > reach);
  const n = before - s.dust.length;
  g.swept += n;
  return n;
}

/** True when the floor has no light at all: no ceiling light and no lamp. */
export function floorDark(g: Game, f: Floor): boolean {
  const s = g.floors[f];
  return !s.ceiling && s.lamp !== true;
}

export function lightsOn(g: Game): number {
  return FLOORS.reduce((n, f) => {
    const s = g.floors[f];
    return n + (s.ceiling ? 1 : 0) + (s.lamp ? 1 : 0);
  }, 0);
}

function lampFate(s: FloorState): Fate {
  if (s.ceiling) return 'glare';
  return s.lamp === true ? 'lit' : 'dark';
}

/** The cleaner goes out into the street. Call once per night. */
export function leave(g: Game): Outcome {
  const lights = lightsOn(g);
  const last = g.night === LAST_NIGHT;
  if (g.night === 1) g.parrot = lampFate(g.floors[5]);
  if (g.night === 2) g.sailor = lampFate(g.floors[4]);
  if (g.night === 3) g.neighbour = lights === 0 ? 'dark' : 'lit';
  if (lights === 0) {
    const scope = Math.max(MIN_SCOPE[g.night]!, Math.min(g.darks, 5));
    g.darks++;
    const ending: Ending | null = last ? 'dark' : null;
    g.ending = ending;
    return { dark: true, scope, lights, strike: 0, free: false, ending };
  }
  if (last) {
    g.docked = Math.round((g.docked + LAST_PAYMENT) * 100) / 100;
    g.ending = 'lamp';
    return { dark: false, scope: -1, lights, strike: 0, free: false, ending: 'lamp' };
  }
  if (g.night === FREE_NIGHT)
    return { dark: false, scope: -1, lights, strike: 0, free: true, ending: null };
  g.strikes++;
  g.docked = Math.round((g.docked + lights * QUARTER_HOUR) * 100) / 100;
  const ending: Ending | null = g.strikes >= 3 ? 'dismissed' : null;
  g.ending = ending;
  return { dark: false, scope: -1, lights, strike: g.strikes, free: false, ending };
}
