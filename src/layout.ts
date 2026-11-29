import type { Floor } from './state.ts';

export const W = 480;
export const H = 270;
export const X0 = 150; // building, left wall
export const X1 = 350; // building, right wall
export const LEVEL = 30;
export const GROUND = 248;
export const LIFT = 162;
export const STAIRS = 334;
export const MIN_X = 158;
/** The right wall. Above the lobby it is at the stairs; the lobby goes on to the door. */
export const maxX = (f: Floor) => (f === 1 ? 346 : 338);

export const floorY = (f: Floor) => GROUND - (f - 1) * LEVEL;

export type ThingKind = 'panel' | 'lamp' | 'look' | 'switch' | 'door';
export interface Thing {
  kind: ThingKind;
  x: number;
  r?: number;
  id?: string;
  glintDy?: number;
}

export const reach = (t: Thing) => t.r ?? 10;

export const LAMP_X: Partial<Record<Floor, number>> = { 5: 284, 4: 314 };

const PANEL: Thing = { kind: 'panel', x: 180, r: 10 };
const look = (id: string, x: number, r = 12, glintDy = -15): Thing => ({ kind: 'look', id, x, r, glintDy });

export const THINGS: Record<Floor, Thing[]> = {
  7: [PANEL, look('table', 242, 34, -13)],
  6: [PANEL, look('poster', 222, 11, -19)],
  5: [PANEL, look('tank', 212, 16, -15), look('parrot', 262, 10, -17), { kind: 'lamp', x: 284, r: 10 }],
  4: [PANEL, look('photo', 296, 10, -15), { kind: 'lamp', x: 314, r: 9 }],
  3: [PANEL, look('plants', 250, 50, -13), look('stairsNote', 318, 6, -9)],
  2: [PANEL, look('ceiling', 250, 48, -24)],
  1: [look('desk', 235, 18, -16), { kind: 'switch', x: 316, r: 10 }, { kind: 'door', x: 346, r: 7 }],
};

/** True when standing beside a window or beneath the fourth-floor glass roof. */
export function nearWindow(f: Floor, x: number): boolean {
  switch (f) {
    case 7: return x >= 288 && x <= 320;
    case 6: return (x >= 190 && x <= 210) || (x >= 309 && x <= 325);
    case 5: return x >= 298 && x <= 322;
    case 4: return x >= 216 && x <= 264;
    case 3: return x >= 198 && x <= 302;
    case 2: return (x >= 215 && x <= 228) || (x >= 280 && x <= 293) || (x >= 311 && x <= 325);
    case 1: return false;
  }
}
