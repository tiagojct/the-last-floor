import { describe, expect, it, vi } from 'vitest';
import {
  FLOORS, FREE_NIGHT, LAST_NIGHT, LAST_PAYMENT, coverParrot, floorDark, floorsFor, leave, lightsOn, newGame,
  startNight, sweep, toggleCeiling, toggleLamp, waterPlants, type Floor, type Game,
} from '../src/state.ts';
import { LIFT, MIN_X, STAIRS, THINGS, maxX, nearWindow, reach } from '../src/layout.ts';
import { ENDINGS_KEY, SAVE_KEY, type SavedRun } from '../src/storage.ts';
import * as text from '../src/text.ts';

function allOff(g: Game) {
  for (const f of FLOORS) {
    if (g.floors[f].ceiling) toggleCeiling(g, f);
    if (g.floors[f].lamp) toggleLamp(g, f);
  }
}
/** Plays a night: 'dark', or the floor whose lamp (or ceiling if no lamp) stays on. */
function play(g: Game, night: number, keep: 'dark' | Floor) {
  if (night > 0) startNight(g, night);
  allOff(g);
  if (keep !== 'dark') {
    if (g.floors[keep].lamp !== null) toggleLamp(g, keep);
    else toggleCeiling(g, keep);
  }
  return leave(g);
}

describe('a night', () => {
  it('starts with seven ceilings and the lamp on four', () => {
    const g = newGame();
    expect(lightsOn(g)).toBe(8);
    allOff(g);
    expect(lightsOn(g)).toBe(0);
  });
  it('goes dark only when every light is off', () => {
    const g = newGame();
    allOff(g);
    toggleLamp(g, 4);
    expect(leave(g)).toMatchObject({ dark: false, lights: 1, strike: 1, ending: null });
    expect(g.docked).toBe(2.1);
  });
  it('keeps docked pay exact in cents across multiple lights and nights', () => {
    const g = newGame();
    allOff(g);
    toggleCeiling(g, 7);
    toggleCeiling(g, 6);
    toggleCeiling(g, 5);
    leave(g);
    expect(g.docked).toBe(6.3);
  });
  it('counts the lobby light when the cleaner walks out past the switch', () => {
    const g = newGame();
    allOff(g);
    toggleCeiling(g, 1);
    expect(leave(g).dark).toBe(false);
  });
  it('calls a floor dark only with the ceiling and the lamp both off', () => {
    const g = newGame();
    toggleCeiling(g, 4);
    expect(floorDark(g, 4)).toBe(false);
    toggleLamp(g, 4);
    expect(floorDark(g, 4)).toBe(true);
    toggleCeiling(g, 7);
    expect(floorDark(g, 7)).toBe(true);
  });
  it('sweeps only dust within reach, and every dust speck is reachable', () => {
    const g = newGame();
    for (let n = 0; n <= LAST_NIGHT; n++) {
      const fl = floorsFor(n);
      for (const f of FLOORS) {
        for (const d of fl[f].dust) {
          expect(d).toBeGreaterThanOrEqual(MIN_X);
          expect(d).toBeLessThanOrEqual(maxX(f));
        }
      }
    }
    const x = g.floors[7].dust[0]!;
    const far = g.floors[7].dust.filter((d) => Math.abs(d - x) > 5).length;
    expect(sweep(g, 7, x)).toBeGreaterThan(0);
    expect(g.floors[7].dust.length).toBe(far);
    expect(sweep(g, 7, x)).toBe(0);
  });
  it('has lamps only on four and five, and none on five on the last night', () => {
    for (let n = 0; n <= LAST_NIGHT; n++) {
      const fl = floorsFor(n);
      const lamps = FLOORS.filter((f) => fl[f].lamp !== null);
      expect(lamps).toEqual(n === LAST_NIGHT ? [4] : [5, 4]);
    }
    expect(floorsFor(1)[5].lamp).toBe(true);
    expect(floorsFor(2)[4].lamp).toBe(true);
    expect(floorsFor(LAST_NIGHT)[4].lamp).toBe(true);
  });
});

describe('the layout', () => {
  it('places every interactive thing inside walkable bounds and keeps stairs clear of things', () => {
    for (const f of FLOORS) {
      for (const t of THINGS[f]) {
        expect(t.x).toBeGreaterThanOrEqual(LIFT);
        expect(t.x).toBeLessThanOrEqual(maxX(f));
        expect(Math.abs(STAIRS - t.x), `floor ${f} ${t.kind} ${t.id ?? ''}`).toBeGreaterThan(reach(t));
      }
    }
    expect(nearWindow(4, 240)).toBe(true);
    expect(nearWindow(1, 240)).toBe(false);
  });
});

describe('the winter', () => {
  it('grows from the street to the night side', () => {
    const g = newGame();
    const scopes: number[] = [];
    for (let n = 0; n <= LAST_NIGHT; n++) {
      const o = play(g, n, 'dark');
      scopes.push(o.scope);
      expect(o.ending).toBe(n === LAST_NIGHT ? 'dark' : null);
    }
    expect(scopes).toEqual([0, 1, 2, 3, 4, 5]);
    expect([g.parrot, g.sailor, g.neighbour]).toEqual(['dark', 'dark', 'dark']);
  });
  it('does not grow in November on a night with a lamp', () => {
    const g = newGame();
    play(g, 0, 4);
    expect(play(g, 1, 'dark').scope).toBe(0);
  });
  it('records who got a lamp, and distinguishes harsh ceiling glare from the desk lamp', () => {
    const g = newGame();
    play(g, 0, 'dark');
    expect(play(g, 1, 5).strike).toBe(1);
    expect(play(g, 2, 4).strike).toBe(2);
    expect(play(g, 3, 'dark').dark).toBe(true);
    expect([g.parrot, g.sailor, g.neighbour]).toEqual(['lit', 'lit', 'dark']);

    const h = newGame();
    play(h, 0, 'dark');
    startNight(h, 1);
    allOff(h);
    toggleCeiling(h, 5); // left ceiling strip blazing instead of the parrot's lamp
    leave(h);
    startNight(h, 2);
    allOff(h);
    toggleCeiling(h, 4); // left seven strip lights blazing over the sailor
    leave(h);
    expect([h.parrot, h.sailor]).toEqual(['glare', 'glare']);
    expect(text.summary(h)).toContain('ceiling glare');
    expect(text.summary(h)).toContain('strip lights');
  });
  it('does not help the parrot or the man on four with a light on another floor', () => {
    const g = newGame();
    play(g, 0, 'dark');
    play(g, 1, 1);
    play(g, 2, 7);
    expect([g.parrot, g.sailor, g.strikes]).toEqual(['dark', 'dark', 2]);
  });
  it('ends the contract at the third light, and the neighbour has his night', () => {
    const g = newGame();
    play(g, 0, 'dark');
    play(g, 1, 5);
    play(g, 2, 4);
    expect(play(g, 3, 1)).toMatchObject({ strike: 3, ending: 'dismissed' });
    expect(g.neighbour).toBe('lit');
    expect(g.ending).toBe('dismissed');
  });
  it('writes nothing down on the security man’s last week and allows watering the plants', () => {
    const g = newGame();
    expect(waterPlants(g)).toBe(false);
    g.strikes = 2;
    const before = g.docked;
    startNight(g, FREE_NIGHT);
    expect(waterPlants(g)).toBe(true);
    expect(waterPlants(g)).toBe(false);
    expect(text.look(g, 'plants', true)).toContain('soil is dark');
    allOff(g);
    toggleCeiling(g, 1);
    expect(leave(g)).toMatchObject({ dark: false, strike: 0, free: true, ending: null });
    expect([g.strikes, g.docked]).toEqual([2, before]);
    startNight(g, LAST_NIGHT);
    expect(text.look(g, 'plants', true)).toContain('Somebody took them home');
    expect(text.summary(g)).toContain('Forty-one plants watered');
  });
  it('withholds the last payment for a light on the last night, with prior docked pay recorded', () => {
    const g = newGame();
    play(g, 0, 4); // €2.10 docked
    startNight(g, LAST_NIGHT);
    allOff(g);
    toggleLamp(g, 4);
    expect(leave(g)).toMatchObject({ ending: 'lamp', strike: 0 });
    expect(g.docked).toBe(LAST_PAYMENT + 2.1);
    expect(text.summary(g)).toContain('€940, and €2.10 before it');
  });
});

describe('the words', () => {
  const ids = ['table', 'poster', 'tank', 'parrot', 'photo', 'plants', 'stairsNote', 'ceiling', 'desk'];
  it('has an opening, causal reaction lines, and text that is never empty on every path', () => {
    for (const f of [7, 6, 5, 4, 3, 2]) {
      expect(text.WORLD_NOTE[f]!.length).toBeGreaterThan(0);
      expect(text.WORLD_BACK[f]!.length).toBeGreaterThan(0);
    }
    const keeps: ('dark' | Floor | 'glare5')[] = ['dark', 5, 4, 1, 'glare5'];
    const walk = (g: Game, n: number): void => {
      for (const keep of keeps) {
        if (keep === 'glare5' && n !== 1 && n !== 2) continue;
        const h: Game = structuredClone(g);
        if (n > 0) startNight(h, n);
        const pages = [...text.opening(h), ...(text.meeting(h)?.pages ?? [])];
        for (const id of ids) for (const met of [false, true]) {
          const l = text.look(h, id, met);
          if (l !== null) pages.push(l);
        }
        pages.push(text.ask(h, true) || 'x');
        allOff(h);
        if (keep === 'glare5') {
          toggleCeiling(h, n === 1 ? 5 : 4);
        } else if (keep !== 'dark') {
          if (h.floors[keep].lamp !== null) toggleLamp(h, keep);
          else toggleCeiling(h, keep);
        }
        const o = leave(h);
        if (!(o.dark && o.ending)) pages.push(text.eventLine(o));
        if (o.ending === 'dismissed') pages.push(...text.dismissedEnd(h));
        else if (!o.ending) pages.push(...text.home(h, o));
        pages.push(text.summary(h));
        for (const p of pages) {
          expect(p.trim().length, `night ${n} keep ${keep}`).toBeGreaterThan(0);
          expect(p).not.toMatch(/undefined|NaN|null/);
        }
        if (!o.ending && n < LAST_NIGHT) walk(h, n + 1);
      }
    };
    walk(newGame(), 0);
  });
  it('asks for a light on nights one to three and notes nobody asked on night four', () => {
    const g = newGame();
    expect(text.meeting(g)).toBeNull();
    for (const [n, floor] of [[1, 5], [2, 4], [4, 1]] as const) {
      startNight(g, n);
      expect(text.meeting(g)?.floor).toBe(floor);
    }
    expect(text.ask(g, true)).toContain('Nobody asked');
    startNight(g, 3);
    expect(text.meeting(g)).toBeNull();
    expect(text.ask(g, false)).not.toBe('');
  });
  it('provides an observation for every room and stairwell across all six nights once met', () => {
    const g = newGame();
    for (let n = 0; n <= LAST_NIGHT; n++) {
      if (n > 0) startNight(g, n);
      for (const id of ids) {
        const obs = text.look(g, id, true);
        expect(obs, `night ${n} look ${id}`).not.toBeNull();
        expect(obs!.trim().length).toBeGreaterThan(0);
      }
    }
  });
  it('remembers shared dark nights with her son even when a later night stays lit', () => {
    const cold = newGame();
    play(cold, 0, 4);
    play(cold, 1, 5);
    startNight(cold, 3);
    allOff(cold);
    toggleCeiling(cold, 7);
    const coldHome = text.home(cold, leave(cold)).join(' ');
    expect(coldHome).toContain('ate in his room');

    const warm = newGame();
    play(warm, 0, 'dark');
    play(warm, 1, 'dark');
    startNight(warm, 3);
    allOff(warm);
    toggleCeiling(warm, 7);
    const warmHome = text.home(warm, leave(warm)).join(' ');
    expect(warmHome).toContain('door on the latch');
  });
  it('reflects whether the fourth-floor lamp is still on during the last night', () => {
    const g = newGame();
    g.sailor = 'dark';
    startNight(g, LAST_NIGHT);
    expect(text.look(g, 'photo', false)).toContain('still on');
    toggleLamp(g, 4);
    expect(text.look(g, 'photo', false)).not.toContain('still on');
  });
  it('supports Night 0 cage covering, dialogue topics, outside looks, and named SCUMM labels', () => {
    const g = newGame();
    expect(text.lookLabel(g, 'parrot', false, true, false)).toBe('Cover the parrot’s cage');
    expect(coverParrot(g)).toBe(true);
    expect(coverParrot(g)).toBe(false);
    expect(text.look(g, 'parrot', false)).toContain('cloth is over the cage');
    play(g, 0, 'dark');
    startNight(g, 1);
    expect(coverParrot(g)).toBe(false);
    expect(text.meeting(g)?.pages.join(' ')).toContain('put his cloth on');

    for (const n of [2, 4]) {
      startNight(g, n);
      const tps = text.topics(g, true);
      expect(tps.length).toBe(3);
      for (const tp of tps) {
        expect(tp.prompt.length).toBeGreaterThan(0);
        for (const r of tp.reply) expect(r).not.toMatch(/undefined|NaN|null/);
      }
    }
    startNight(g, 2);
    expect(text.lookLabel(g, 'photo', false, false, true)).toBe('Speak to the man on four');
    startNight(g, 4);
    expect(text.lookLabel(g, 'desk', false, false, true)).toBe('Speak to the security man');

    const litWorld = { wind: 1, people: 1, birds: 1, moon: 1, trees: 1, sky: 1 };
    const unmadeWorld = { wind: 0, people: 0, birds: 0, moon: 0, trees: 0, sky: 0 };
    const outIds: text.OutsideId[] = ['moon', 'sky', 'wires', 'trees', 'street', 'chemist'];
    for (const oid of outIds) {
      expect(text.outsideLabel(oid, litWorld).length).toBeGreaterThan(0);
      expect(text.outsideLook(g, oid, litWorld).length).toBeGreaterThan(0);
      expect(text.outsideLook(g, oid, unmadeWorld).length).toBeGreaterThan(0);
    }
    expect(text.outsideLook(g, 'moon', unmadeWorld)).toContain('Nothing there');
  });
});

describe('the drawing', () => {
  it('renders every night, glare/watered state, idle rest, hold bar, and sonWarm home scene', async () => {
    const draw = await import('../src/draw.ts');
    const grad = { addColorStop() {} };
    const ctx = {
      fillStyle: '',
      strokeStyle: '',
      globalAlpha: 1,
      save() {},
      restore() {},
      translate() {},
      beginPath() {},
      rect() {},
      clip() {},
      moveTo() {},
      lineTo() {},
      fill() {},
      stroke() {},
      fillRect() {},
      createRadialGradient: () => grad,
      createLinearGradient: () => grad,
    } as unknown as CanvasRenderingContext2D;

    const g = newGame();
    g.parrot = 'glare';
    g.sailor = 'glare';
    for (let n = 0; n <= LAST_NIGHT; n++) {
      if (n > 0) startNight(g, n);
      if (n === FREE_NIGHT) waterPlants(g);
      const w = draw.fullWorld();
      draw.sky(ctx, n, 1.5, false, w);
      draw.moon(ctx, 400, 52, 5, 1);
      draw.town(ctx, n, 1.5, false, w, n);
      draw.building(ctx, g, 1.5, false, {
        moon: 1,
        liftY: 200,
        inLift: false,
        focus: { floor: 4, x: 314 },
        motes: [{ x: 200, y: 60, vx: 1, vy: -2, a: 0.8 }],
        wet: [{ floor: 7, x: 215, a: 0.9 }],
        lum: { 7: 0.5, 6: 1, 5: 1, 4: 0.2, 3: 1, 2: 1, 1: 1 },
        unread: new Set(['table', 'plants', 'stairsNote']),
        breakerSpark: 0.7,
        holdProgress: 0.6,
      });
      draw.cleaner(ctx, 240, 158, 1, 0, false, true, n !== LAST_NIGHT, true, false);
      draw.cleaner(ctx, 310, 158, 1, 0, false, true, false, false, true);
      allOff(g);
      draw.building(ctx, g, 2.0, true, { moon: 0, liftY: 248, inLift: true });
      draw.homeScene(ctx, true, n, 2.0, false, n, true);
      draw.homeScene(ctx, false, -1, 2.0, false, n, true);
      draw.homeScene(ctx, false, -1, 2.0, true, n, false);
    }
    draw.matchScene(ctx, 0, 1, false);
    draw.matchScene(ctx, 0.8, 1, false);
  });

  it('draws the night-one guest only when the woman came, and keeps winter snow on the last night', async () => {
    const draw = await import('../src/draw.ts');
    const ops: { style: string; x: number; y: number; w: number; h: number }[] = [];
    const grad = { addColorStop() {} };
    const ctx = {
      fillStyle: '' as string | CanvasGradient,
      strokeStyle: '',
      globalAlpha: 1,
      save() {}, restore() {}, translate() {}, beginPath() {}, rect() {}, clip() {},
      moveTo() {}, lineTo() {}, fill() {}, stroke() {},
      createRadialGradient: () => grad,
      createLinearGradient: () => grad,
      fillRect(this: { fillStyle: string | CanvasGradient }, x: number, y: number, w: number, h: number) {
        ops.push({ style: String(this.fillStyle), x, y, w, h });
      },
    } as unknown as CanvasRenderingContext2D;

    draw.homeScene(ctx, true, 0, 0, true, 1, false);
    expect(ops.some((o) => o.style === '#6b6948')).toBe(false);
    ops.length = 0;
    draw.homeScene(ctx, true, 0, 0, true, 1, true);
    expect(ops.some((o) => o.style === '#6b6948')).toBe(true);

    ops.length = 0;
    draw.town(ctx, 0, 0, true, draw.fullWorld(), 5, true);
    const snow = ops.filter(
      (o) => o.style.startsWith('rgba(216,228,248') || o.style.startsWith('rgba(255,232,180'),
    );
    expect(snow.length).toBeGreaterThan(0);
  });

  it('caches the Milky Way band onto OffscreenCanvas once when available', async () => {
    const gObj = globalThis as Record<string, unknown>;
    let offscreenRenders = 0;
    let blits = 0;
    gObj.OffscreenCanvas = class {
      width: number;
      height: number;
      constructor(w: number, h: number) { this.width = w; this.height = h; }
      getContext() {
        offscreenRenders++;
        return {
          fillStyle: '',
          globalAlpha: 1,
          fillRect() {},
          createRadialGradient: () => ({ addColorStop() {} }),
        };
      }
    };
    try {
      const draw = await import('../src/draw.ts');
      const grad = { addColorStop() {} };
      let mainRects = 0;
      const ctx = {
        fillStyle: '',
        globalAlpha: 1,
        fillRect() { mainRects++; },
        drawImage() { blits++; },
        createRadialGradient: () => grad,
        createLinearGradient: () => grad,
      } as unknown as CanvasRenderingContext2D;
      draw.sky(ctx, 6, 1.0, true, draw.fullWorld());
      const firstRects = mainRects;
      draw.sky(ctx, 6, 2.0, true, draw.fullWorld());
      expect(offscreenRenders).toBe(1);
      expect(blits).toBe(2);
      expect(firstRects).toBeLessThan(1200);
    } finally {
      delete gObj.OffscreenCanvas;
    }
  });
});

describe('the game loop across nights', () => {
  interface Booted {
    step: (ms: number) => void;
    keyDown: (code: string, shiftKey?: boolean) => void;
    keyUp: (code: string, shiftKey?: boolean) => void;
    press: (code: string) => void;
    els: Record<string, Record<string, unknown>>;
    elListeners: Record<string, Record<string, ((e: unknown) => void)[]>>;
    store: Record<string, string>;
    state: () => {
      mode: string;
      scene: string;
      night: number;
      floor: number;
      x: number;
      lights: number;
      dark: number;
      strikes: number;
      lamp: boolean | null;
      ceiling: boolean;
      coveredParrot: boolean;
      cleanerVisible: boolean;
    };
  }

  async function bootGame(saved?: SavedRun): Promise<Booted> {
    vi.resetModules();
    let rafCb: ((ms: number) => void) | null = null;
    const winListeners: Record<string, ((e: unknown) => void)[]> = {};
    const elListeners: Record<string, Record<string, ((e: unknown) => void)[]>> = {};
    const store: Record<string, string> = {};
    if (saved) store[SAVE_KEY] = JSON.stringify(saved);

    const makeEl = (tag = 'div'): Record<string, unknown> => ({
      hidden: false,
      textContent: '',
      dataset: {},
      style: {},
      childNodes: [] as unknown[],
      classList: { toggle() {}, remove() {}, add() {} },
      replaceChildren(...nodes: unknown[]) {
        (this.childNodes as unknown[]) = nodes;
        this.textContent = nodes.map((n) => (typeof n === 'string' ? n : (n as { textContent?: string }).textContent ?? '')).join('');
      },
      append(...nodes: unknown[]) {
        (this.childNodes as unknown[]).push(...nodes);
        this.textContent = (this.childNodes as unknown[]).map(
          (n) => (typeof n === 'string' ? n : (n as { textContent?: string }).textContent ?? ''),
        ).join('');
      },
      setAttribute() {},
      focus() {},
      blur() {},
      addEventListener(ev: string, fn: (e: unknown) => void) {
        ((elListeners[tag] ??= {})[ev] ??= []).push(fn);
      },
      querySelector: () => makeEl(),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 480, height: 270 }),
      getContext: () => ({
        fillStyle: '', strokeStyle: '', globalAlpha: 1,
        save() {}, restore() {}, translate() {}, beginPath() {}, rect() {}, clip() {},
        moveTo() {}, lineTo() {}, fill() {}, stroke() {}, fillRect() {},
        createRadialGradient: () => ({ addColorStop() {} }),
        createLinearGradient: () => ({ addColorStop() {} }),
      }),
    });
    const els: Record<string, Record<string, unknown>> = {};
    const getEl = (id: string) => (els[id] ??= makeEl(id));

    const gObj = globalThis as Record<string, unknown>;
    gObj.window = globalThis;
    gObj.HTMLButtonElement = class {};
    gObj.localStorage = {
      getItem: (k: string) => (k in store ? store[k]! : null),
      setItem: (k: string, v: string) => { store[k] = v; },
      removeItem: (k: string) => { delete store[k]; },
    };
    gObj.document = {
      hidden: false,
      activeElement: null,
      getElementById: getEl,
      createElement: () => makeEl(),
      addEventListener() {},
    };
    gObj.matchMedia = () => ({ matches: true, addEventListener() {} });
    gObj.addEventListener = (ev: string, fn: (e: unknown) => void) => { (winListeners[ev] ??= []).push(fn); };
    gObj.requestAnimationFrame = (cb: (ms: number) => void) => { rafCb = cb; return 1; };

    await import('../src/main.ts');
    const keyDown = (code: string, shiftKey = false) => {
      for (const fn of winListeners.keydown ?? [])
        fn({ code, shiftKey, repeat: false, metaKey: false, ctrlKey: false, altKey: false, target: null, preventDefault() {} });
    };
    const keyUp = (code: string, shiftKey = false) => {
      for (const fn of winListeners.keyup ?? []) fn({ code, shiftKey });
    };
    return {
      step: (ms: number) => rafCb!(ms),
      keyDown,
      keyUp,
      press: (code: string) => { keyDown(code); keyUp(code); },
      els,
      elListeners,
      store,
      state: () => window.__floor!() as ReturnType<Booted['state']>,
    };
  }

  it('keeps the cleaner visible when advancing from the first night to the second night', async () => {
    const { step, keyDown, keyUp, press, state } = await bootGame();
    let clock = 100;
    step(clock);
    expect(state().mode).toBe('title');

    press('Space');
    while (state().mode === 'pages') press('Space');
    expect(state()).toMatchObject({ mode: 'play', night: 0, cleanerVisible: true });

    keyDown('ArrowLeft');
    for (let i = 0; i < 20; i++) step((clock += 40));
    keyUp('ArrowLeft');
    for (let f = 7; f > 1; f--) {
      press('ArrowDown');
      for (let i = 0; i < 15; i++) step((clock += 40));
    }
    expect(state().floor).toBe(1);
    keyDown('ArrowRight');
    for (let i = 0; i < 60; i++) step((clock += 40));
    keyUp('ArrowRight');
    press('Space');

    for (let i = 0; i < 80; i++) step((clock += 50));
    while (state().mode === 'pages') {
      press('Space');
      step((clock += 50));
    }
    expect(state().night).toBe(1);
    expect(state().mode).toBe('play');
    expect(state().cleanerVisible).toBe(true);
  });

  it('enforces the 0.55s physical hold on Night 5 and suppresses stage contextmenu during play', async () => {
    const g = newGame();
    startNight(g, LAST_NIGHT);
    const { step, keyDown, keyUp, press, elListeners, state } = await bootGame({
      game: g,
      noticed: [],
      testedLink: false,
    });
    let clock = 100;
    step(clock);
    press('Space'); // Resume saved Night 5
    while (state().mode === 'pages') press('Space');
    expect(state()).toMatchObject({ mode: 'play', night: LAST_NIGHT });

    // Long-press contextmenu on #stage is suppressed during play
    let prevented = false;
    for (const fn of elListeners.stage?.contextmenu ?? []) {
      fn({ preventDefault() { prevented = true; } });
    }
    expect(prevented).toBe(true);

    // Ride lift down from Floor 7 to Floor 4 and walk right to the lamp (x = 314)
    keyDown('ArrowLeft');
    for (let i = 0; i < 20; i++) step((clock += 40));
    keyUp('ArrowLeft');
    for (let f = 7; f > 4; f--) {
      press('ArrowDown');
      for (let i = 0; i < 15; i++) step((clock += 40));
    }
    expect(state().floor).toBe(4);
    keyDown('ArrowRight');
    for (let i = 0; i < 40; i++) step((clock += 40));
    keyUp('ArrowRight');
    expect(Math.abs(state().x - 314)).toBeLessThanOrEqual(9);
    expect(state().lamp).toBe(true);

    // Short hold (< 0.55s) does NOT extinguish the fourth-floor lamp
    keyDown('Space');
    for (let i = 0; i < 6; i++) step((clock += 40)); // 0.24s
    keyUp('Space');
    for (let i = 0; i < 6; i++) step((clock += 40)); // let holdProgress decay
    expect(state().lamp).toBe(true);

    // Full deliberate hold (>= 0.55s) extinguishes the lamp
    keyDown('Space');
    for (let i = 0; i < 16; i++) step((clock += 40)); // 0.64s
    keyUp('Space');
    expect(state().lamp).toBe(false);
  });

  it('plays the choreographed ghost-cleaner sequence and records the dismissed ending', async () => {
    const g = newGame();
    startNight(g, 3);
    g.strikes = 2;
    allOff(g);
    toggleCeiling(g, 1); // Leave only the lobby lit for strike 3
    const { step, keyDown, keyUp, press, store, state } = await bootGame({
      game: g,
      noticed: [7, 6, 5, 4, 3, 2],
      testedLink: true,
    });

    let clock = 100;
    step(clock);
    press('Space'); // Resume Night 3
    while (state().mode === 'pages') press('Space');

    // Ride lift to Floor 1 and walk out the door (x = 346), leaving the lobby lit -> 3rd strike
    keyDown('ArrowLeft');
    for (let i = 0; i < 20; i++) step((clock += 40));
    keyUp('ArrowLeft');
    for (let f = 7; f > 1; f--) {
      press('ArrowDown');
      for (let i = 0; i < 15; i++) step((clock += 40));
    }
    keyDown('ArrowRight');
    for (let i = 0; i < 60; i++) step((clock += 40));
    keyUp('ArrowRight');
    press('Space'); // exit door -> goOut() -> dismissed!

    // Wait for street event (2.4s) -> eventLine page
    for (let i = 0; i < 60; i++) step((clock += 50));
    expect(state().mode).toBe('pages');
    press('Space'); // Advance eventLine -> enters dismissedEnd with all 7 ceilings restored
    expect(state().lights).toBe(7);

    // Step through dismissedEnd pages, letting the ghost cleaner switch off floors 7..2, then 1
    while (state().mode === 'pages') {
      for (let i = 0; i < 60; i++) step((clock += 50));
      press('Space');
    }
    expect(state().mode).toBe('end');
    expect(state().lights).toBe(0);
    expect(state().dark).toBe(3);
    expect(store[SAVE_KEY]).toBeUndefined();
    expect(JSON.parse(store[ENDINGS_KEY]!)).toContain('dismissed');
  });

  it('supports outside-world clicks, Night 0 parrot cloth, brisk Shift walk, and SCUMM dialogue choices', async () => {
    const { step, keyDown, keyUp, press, els, elListeners, state } = await bootGame();
    let clock = 100;
    step(clock);
    press('Space');
    while (state().mode === 'pages') press('Space');

    // Click the chemist's green cross outside (x = 396, y = 226)
    for (const fn of elListeners.game?.pointerdown ?? []) {
      fn({ pointerType: 'mouse', button: 0, clientX: 396, clientY: 226 });
    }
    step((clock += 40));
    expect(String(els.say?.textContent)).toContain('Nobody docks him for it');

    // Brisk Shift-walk left to lift, ride down to Floor 5, and cover the parrot's cage
    keyDown('ArrowLeft', true);
    for (let i = 0; i < 12; i++) step((clock += 40));
    keyUp('ArrowLeft', false);
    for (let f = 7; f > 5; f--) {
      press('ArrowDown');
      for (let i = 0; i < 15; i++) step((clock += 40));
    }
    expect(state().floor).toBe(5);
    keyDown('ArrowRight', true);
    for (let i = 0; i < 18; i++) step((clock += 40)); // briskly reaches x ~ 262
    keyUp('ArrowRight', false);
    expect(Math.abs(state().x - 262)).toBeLessThanOrEqual(10);

    press('Space'); // 1st press: Look at the parrot's cage
    step((clock += 40));
    expect(String(els.prompt?.textContent)).toContain('Cover the parrot’s cage');
    press('Space'); // 2nd press: Drape the cloth over the cage
    expect(state().coveredParrot).toBe(true);

    // Boot Night 2 checkpoint and test interactive SCUMM dialogue choices with the Sailor on Floor 4
    const g2 = newGame();
    startNight(g2, 2);
    const run2 = await bootGame({ game: g2, noticed: [], testedLink: false });
    let c2 = 100;
    run2.step(c2);
    run2.press('Space');
    while (run2.state().mode === 'pages') run2.press('Space');

    run2.keyDown('ArrowLeft', true);
    for (let i = 0; i < 12; i++) run2.step((c2 += 40));
    run2.keyUp('ArrowLeft', false);
    for (let f = 7; f > 4; f--) {
      run2.press('ArrowDown');
      for (let i = 0; i < 15; i++) run2.step((c2 += 40));
    }
    //Arriving on Floor 4 starts meeting() pages
    expect(run2.state().mode).toBe('pages');
    while (run2.state().mode === 'pages') run2.press('Space');
    expect(run2.state()).toMatchObject({ mode: 'play', met: true });

    // Walk right to the photograph / sailor (x = 296)
    run2.keyDown('ArrowRight', true);
    for (let i = 0; i < 23; i++) run2.step((c2 += 40));
    run2.keyUp('ArrowRight', false);
    run2.step((c2 += 40));
    expect(String(run2.els.prompt?.textContent)).toContain('Speak to the man on four');

    run2.press('Space');
    expect(run2.state().mode).toBe('choice');
    expect(run2.state().cleanerVisible).toBe(true);

    // Right-click on a choice row must not select it
    const rowDowns = run2.elListeners.div?.pointerdown ?? [];
    expect(rowDowns.length).toBeGreaterThanOrEqual(4);
    rowDowns[0]!({ pointerType: 'mouse', button: 2, stopPropagation() {} });
    expect(run2.state().mode).toBe('choice');

    // Pick Topic 1 ("Where is the boat?"), advance reply pages, then leave with Escape
    run2.press('Digit1');
    expect(run2.state().mode).toBe('pages');
    expect(String(run2.els.say?.textContent)).toContain('Viana');
    while (run2.state().mode === 'pages') run2.press('Space');
    expect(run2.state().mode).toBe('choice');
    run2.press('Escape');
    expect(run2.state().mode).toBe('play');
  });
});

describe('audio Creation layers and unlock', () => {
  interface Param {
    value: number;
    targets: number[];
    setValueAtTime(v: number): void;
    setTargetAtTime(v: number): void;
    linearRampToValueAtTime(v: number): void;
    exponentialRampToValueAtTime(v: number): void;
    cancelScheduledValues(): void;
  }
  interface FakeContext {
    state: 'running' | 'suspended';
    resumeCalls: number;
    oscCount: number;
    bufCount: number;
    gains: { gain: Param }[];
  }

  const makeParam = (initial = 0): Param => ({
    value: initial,
    targets: [],
    setValueAtTime(v) { this.value = v; },
    setTargetAtTime(v) { this.value = v; this.targets.push(v); },
    linearRampToValueAtTime(v) { this.value = v; },
    exponentialRampToValueAtTime(v) { this.value = v; },
    cancelScheduledValues() {},
  });

  function makeAudioContext(contexts: FakeContext[], initial: 'running' | 'suspended') {
    return class {
      state: 'running' | 'suspended' = initial;
      sampleRate = 8000;
      currentTime = 0;
      destination = {};
      resumeCalls = 0;
      oscCount = 0;
      bufCount = 0;
      gains: { gain: Param }[] = [];
      constructor() { contexts.push(this); }
      createGain() {
        const node = { gain: makeParam(1), connect: (dest: unknown) => dest };
        this.gains.push(node);
        return node;
      }
      createBiquadFilter() {
        return { type: 'lowpass', frequency: makeParam(350), Q: makeParam(1), connect: (dest: unknown) => dest };
      }
      createOscillator() {
        this.oscCount++;
        return { type: 'sine', frequency: makeParam(440), connect: (dest: unknown) => dest, start() {}, stop() {} };
      }
      createBuffer(_ch: number, len: number, sr: number) {
        const arr = new Float32Array(len);
        return { duration: len / sr, getChannelData: () => arr };
      }
      createBufferSource() {
        this.bufCount++;
        return { buffer: null, loop: false, connect: (dest: unknown) => dest, start() {} };
      }
      resume() {
        this.resumeCalls++;
        this.state = 'running';
        return Promise.resolve();
      }
    };
  }

  it('drives the fifth-floor bird layer from world.birds without adding audio nodes', async () => {
    const contexts: FakeContext[] = [];
    const gObj = globalThis as Record<string, unknown>;
    const prev = gObj.AudioContext;
    gObj.AudioContext = makeAudioContext(contexts, 'running');
    try {
      vi.resetModules();
      const audio = await import('../src/audio.ts');
      audio.unlock();
      const ctx = contexts[0]!;
      expect(ctx.oscCount).toBe(7);
      expect(ctx.bufCount).toBe(4);

      const levels = { wind: 1, people: 1, birds: 1, moon: 1, trees: 1, sky: 1 };
      audio.bed(1, levels);
      const before = ctx.gains.map((g) => g.gain.targets.length);
      const lastBefore = ctx.gains.map((g) => g.gain.targets.at(-1));
      audio.bed(1, { ...levels, birds: 0 });
      expect(
        ctx.gains.some((g, i) => g.gain.targets.length > before[i]! && g.gain.targets.at(-1) !== lastBefore[i]),
      ).toBe(true);
    } finally {
      if (prev === undefined) delete gObj.AudioContext;
      else gObj.AudioContext = prev;
    }
  });

  it('resumes a newly created suspended AudioContext during unlock', async () => {
    const contexts: FakeContext[] = [];
    const gObj = globalThis as Record<string, unknown>;
    const prev = gObj.AudioContext;
    gObj.AudioContext = makeAudioContext(contexts, 'suspended');
    try {
      vi.resetModules();
      const audio = await import('../src/audio.ts');
      audio.unlock();
      const ctx = contexts[0]!;
      expect(ctx.resumeCalls).toBe(1);
      expect(ctx.state).toBe('running');
    } finally {
      if (prev === undefined) delete gObj.AudioContext;
      else gObj.AudioContext = prev;
    }
  });
});
