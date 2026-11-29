import { MIN_X, maxX } from './layout.ts';
import {
  FLOORS, LAST_NIGHT, type Ending, type Fate, type Floor, type FloorState, type Game,
} from './state.ts';

export const ENDINGS_KEY = 'the-last-floor:endings';
export const SAVE_KEY = 'the-last-floor:save';

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface SavedRun {
  game: Game;
  noticed: Floor[];
  testedLink: boolean;
}

function getStorage(store?: StorageLike | null): StorageLike | null {
  if (store !== undefined) return store;
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isEnding(v: unknown): v is Ending {
  return v === 'dismissed' || v === 'lamp' || v === 'dark';
}

function isFate(v: unknown): v is Fate {
  return v === 'unknown' || v === 'lit' || v === 'glare' || v === 'dark';
}

function isFloor(v: unknown): v is Floor {
  return typeof v === 'number' && (FLOORS as readonly number[]).includes(v);
}

function isNonNegInt(v: unknown, max = Number.MAX_SAFE_INTEGER): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max;
}

export function loadEndings(store?: StorageLike | null): Set<Ending> {
  const out = new Set<Ending>();
  const s = getStorage(store);
  if (!s) return out;
  try {
    const raw = s.getItem(ENDINGS_KEY);
    if (!raw) return out;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return out;
    for (const k of parsed) if (isEnding(k)) out.add(k);
  } catch {
    /* sandboxed or malformed storage */
  }
  return out;
}

export function writeEndings(endings: Iterable<Ending>, store?: StorageLike | null): void {
  const s = getStorage(store);
  if (!s) return;
  try {
    s.setItem(ENDINGS_KEY, JSON.stringify([...endings]));
  } catch {
    /* sandboxed or full storage */
  }
}

export function loadSave(store?: StorageLike | null): SavedRun | null {
  const s = getStorage(store);
  if (!s) return null;
  try {
    const raw = s.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !isRecord(parsed.game)) return null;

    const g = parsed.game;
    const night = g.night;
    if (typeof night !== 'number' || !Number.isInteger(night) || night < 1 || night > LAST_NIGHT) return null;
    if (!isNonNegInt(g.strikes, 2)) return null;
    if (!isNonNegInt(g.darks, LAST_NIGHT)) return null;
    if (typeof g.docked !== 'number' || !Number.isFinite(g.docked) || g.docked < 0) return null;
    if (!isNonNegInt(g.swept) || !isNonNegInt(g.dustSeen)) return null;
    if (g.watered !== undefined && typeof g.watered !== 'boolean') return null;
    if (g.coveredParrot !== undefined && typeof g.coveredParrot !== 'boolean') return null;
    if (g.ending !== null && g.ending !== undefined) return null;
    if (!isFate(g.parrot) || !isFate(g.sailor) || !isFate(g.neighbour)) return null;
    if (!isRecord(g.floors)) return null;

    const floors = {} as Record<Floor, FloorState>;
    for (const f of FLOORS) {
      const fs = g.floors[String(f)];
      if (!isRecord(fs) || typeof fs.ceiling !== 'boolean') return null;
      const hasLamp = f === 4 || (f === 5 && night !== LAST_NIGHT);
      if (hasLamp ? typeof fs.lamp !== 'boolean' : fs.lamp !== null) return null;
      if (!Array.isArray(fs.dust) || fs.dust.length > 16) return null;
      const dust: number[] = [];
      for (const d of fs.dust) {
        if (typeof d !== 'number' || !Number.isFinite(d) || d < MIN_X || d > maxX(f)) return null;
        dust.push(d);
      }
      floors[f] = { ceiling: fs.ceiling, lamp: fs.lamp as boolean | null, dust };
    }

    if (parsed.noticed !== undefined && !Array.isArray(parsed.noticed)) return null;
    const noticedSet = new Set<Floor>();
    if (Array.isArray(parsed.noticed)) {
      for (const item of parsed.noticed) {
        if (!isFloor(item)) return null;
        noticedSet.add(item);
      }
    }

    if (parsed.testedLink !== undefined && typeof parsed.testedLink !== 'boolean') return null;

    return {
      game: {
        night,
        floors,
        strikes: g.strikes,
        darks: g.darks,
        docked: Math.round(g.docked * 100) / 100,
        swept: g.swept,
        dustSeen: g.dustSeen,
        watered: g.watered ?? false,
        coveredParrot: g.coveredParrot ?? false,
        ending: null,
        parrot: g.parrot,
        sailor: g.sailor,
        neighbour: g.neighbour,
      },
      noticed: [...noticedSet],
      testedLink: parsed.testedLink ?? false,
    };
  } catch {
    return null;
  }
}

export function writeSave(run: SavedRun, store?: StorageLike | null): void {
  if (run.game.night < 1) return;
  const s = getStorage(store);
  if (!s) return;
  try {
    s.setItem(SAVE_KEY, JSON.stringify(run));
  } catch {
    /* sandboxed or full storage */
  }
}

export function clearSave(store?: StorageLike | null): void {
  const s = getStorage(store);
  if (!s) return;
  try {
    s.removeItem(SAVE_KEY);
  } catch {
    /* sandboxed storage */
  }
}
