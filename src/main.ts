import * as audio from './audio.ts';
import * as draw from './draw.ts';
import { GROUND, H, LEVEL, LIFT, MIN_X, STAIRS, THINGS, W, X0, X1, floorY, maxX, nearWindow, reach, type Thing } from './layout.ts';
import {
  FLOORS, FREE_NIGHT, LAST_NIGHT, coverParrot, floorDark, leave, lightsOn, newGame, startNight, sweep,
  toggleCeiling, toggleLamp, waterPlants, type Ending, type Floor, type Game, type Outcome,
} from './state.ts';
import {
  clearSave, loadEndings, loadSave, writeEndings, writeSave as persistSave,
} from './storage.ts';
import * as text from './text.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = $('stage');
const canvas = $<HTMLCanvasElement>('game');
const c = canvas.getContext('2d')!;
const say = $('say');
const promptEl = $('prompt');
const status = $('status');
const title = $('title');
const endingsEl = $('endings');
const startBtn = $<HTMLButtonElement>('start');
const contBtn = $<HTMLButtonElement>('continue');
const mute = $<HTMLButtonElement>('mute');
const motionMedia = matchMedia('(prefers-reduced-motion: reduce)');
let still = motionMedia.matches;
motionMedia.addEventListener('change', (e) => { still = e.matches; });

type Mode = 'title' | 'pages' | 'choice' | 'play' | 'event' | 'black' | 'end';
type Way = 'lift' | 'stairs';
let mode: Mode = 'title';
let g: Game = newGame();
let scene: 'building' | 'home' | 'match' = 'building';
let outcome: Outcome | null = null;
let time = 0;
let touchMode = false;

const ENDING_META: readonly [Ending, string, string][] = [
  ['dismissed', 'I', 'The Book'],
  ['lamp', 'II', 'The Fourth-Floor Lamp'],
  ['dark', 'III', 'The Match'],
];
const foundEndings = loadEndings();
let testedLink = false;

function writeSave(): void {
  persistSave({ game: g, noticed: [...noticed], testedLink });
}

function recordEnding(e: Ending): void {
  foundEndings.add(e);
  clearSave();
  writeEndings(foundEndings);
}

function renderTitleEndings(): void {
  if (foundEndings.size === 0) {
    endingsEl.hidden = true;
    return;
  }
  endingsEl.hidden = false;
  endingsEl.replaceChildren();
  const labelSpan = document.createElement('span');
  labelSpan.className = 'endings-label';
  labelSpan.textContent = `Endings (${foundEndings.size}/3): `;
  endingsEl.append(labelSpan);
  ENDING_META.forEach(([id, num, name], idx) => {
    if (idx > 0) endingsEl.append(' · ');
    const s = document.createElement('span');
    const unlocked = foundEndings.has(id);
    s.className = unlocked ? 'found' : 'unfound';
    s.textContent = unlocked ? `${num}. ${name}` : `${num}. —`;
    endingsEl.append(s);
  });
}

// the cleaner
let x = 190;
let floor: Floor = 7;
let y = floorY(7);
let liftY = floorY(7);
let dir = 1;
let walking = 0;
let idleTime = 0;
let listenAmt = 0;
let moving: Way | null = null;
let goal: { floor: Floor; x: number; use: Thing | null; via: number } | null = null;
let hover: { floor?: Floor; thing: Thing | null; way: Way | null; outside?: text.OutsideId | null } | null = null;
const held = new Set<string>();
let shiftHeld = false;
let brisk = false;
let lastClickAt = -1;
let lastClickX = 0;
let bloomedRest = false;
let pointerHolding = false;
let holdProgress = 0;
let holdTickAt = 0;

let out = false;
let outX = 354;
let met = false;
let note = '';
let noteUntil = 0;
let stepAt = 0;
let wetAt = 0;
let ventAt = 0;
let birdAt = 4;
let breakerSpark = 0;
let doorSpin = 0;
let ghostFloor = 0;
let ghostAt = 0;

let curtain = 0;
let curtainDir: -1 | 0 | 1 = 0;
let curtainSwap: (() => void) | null = null;

const motes: draw.Mote[] = [];
const wet: draw.WetPatch[] = [];
const lum: Record<Floor, number> = { 7: 1, 6: 1, 5: 1, 4: 1, 3: 1, 2: 1, 1: 1 };
const flickerUntil: Partial<Record<Floor, number>> = {};
const seenLooks = new Set<string>();
const askedTopics = new Set<string>();
let choiceList: text.Topic[] = [];
let choiceIdx = 0;
let choiceTop = false;

const world = draw.fullWorld();
const noticed = new Set<Floor>();
const PART: [Floor, 'wind' | 'people' | 'birds' | 'moon' | 'trees' | 'sky'][] = [
  [7, 'wind'], [6, 'people'], [5, 'birds'], [4, 'moon'], [3, 'trees'], [2, 'sky'],
];
const PHASE = [5, 7, 10, 99, -8, -4];

let dark = 0;
let darkTarget = 0;
let eventAt = 0;
let starsAt = 0;
let matchReadyAt = 0;
let flame = 0;
let blackAt = 0;

let pages: string[] = [];
let pageAt = 0;
let pagesTop = false;
let pagesOpening = false;
let onPageTurn: ((idx: number, line: string) => void) | null = null;
let after: () => void = () => {};

// ---- transitions & words ---------------------------------------------------

function transitionTo(fn: () => void): void {
  if (still) {
    curtain = 0;
    curtainDir = 0;
    curtainSwap = null;
    fn();
    return;
  }
  curtainSwap = fn;
  curtainDir = 1;
}

function hintWords(extra = ''): string {
  const base = touchMode ? 'Tap' : 'Space, or click';
  return extra ? `${base}, ${extra}` : base;
}

function setSay(s: string, hint = '', bare = false, splitDate = false): void {
  say.replaceChildren();
  say.classList.toggle('bare', bare);
  say.classList.remove('note', 'high', 'end', 'choices');
  if (!s) return;
  if (splitDate && s.includes('\n')) {
    const nl = s.indexOf('\n');
    const dateEl = document.createElement('div');
    dateEl.className = 'say-date';
    dateEl.textContent = s.slice(0, nl);
    const bodyEl = document.createElement('div');
    bodyEl.className = 'say-line';
    bodyEl.textContent = s.slice(nl + 1);
    say.append(dateEl, bodyEl);
  } else {
    const p = document.createElement('div');
    p.className = 'say-line';
    p.textContent = s;
    say.append(p);
  }
  if (hint) {
    const n = document.createElement('div');
    n.className = 'next';
    n.setAttribute('aria-hidden', 'true');
    n.textContent = hint;
    say.append(n);
  }
}

interface PageOpts {
  top?: boolean;
  opening?: boolean;
  onPage?: (idx: number, line: string) => void;
}

function showPages(list: string[], then: () => void, opts: PageOpts = {}): void {
  pagesTop = opts.top ?? false;
  pagesOpening = opts.opening ?? false;
  onPageTurn = opts.onPage ?? null;
  pages = list;
  pageAt = 0;
  after = then;
  mode = 'pages';
  walking = 0;
  hover = null;
  pointerHolding = false;
  holdProgress = 0;
  note = '';
  setPrompt('', '');
  turn();
}

function turn(): void {
  const line = pages[pageAt]!;
  setSay(line, hintWords(), scene === 'match', pagesOpening && pageAt === 0);
  say.classList.toggle('high', pagesTop);
  onPageTurn?.(pageAt, line);
}

function nextPage(): void {
  audio.sfx.page();
  pageAt++;
  if (pageAt < pages.length) return turn();
  onPageTurn = null;
  setSay('');
  after();
}

function setPrompt(key: string, words: string, actionable = false): void {
  const s = `${key}|${words}|${actionable}`;
  if (promptEl.dataset.s === s) return;
  promptEl.dataset.s = s;
  promptEl.classList.toggle('tap', actionable);
  promptEl.replaceChildren();
  if (!words) return;
  if (key) {
    const b = document.createElement('b');
    b.textContent = key;
    promptEl.append(b, ' ');
  }
  promptEl.append(words);
}

function setStatus(s: string): void {
  if (status.textContent !== s) status.textContent = s;
}

// ---- the shape of the game ---------------------------------------------------

function resetFloorLum(): void {
  for (const f of FLOORS) {
    lum[f] = g.floors[f].ceiling ? 1 : 0;
    delete flickerUntil[f];
  }
}

function place(): void {
  x = 190; floor = 7; y = floorY(7); liftY = floorY(7); dir = 1;
  walking = 0; lastClickAt = -1; lastClickX = 0; holdTickAt = 0;
  outcome = null;
  goal = null; hover = null; note = ''; moving = null; out = false; outX = 354; met = false;
  idleTime = 0; listenAmt = 0; bloomedRest = false; brisk = false; shiftHeld = false;
  pointerHolding = false; holdProgress = 0;
  starsAt = 0; matchReadyAt = 0; breakerSpark = 0; doorSpin = 0; ventAt = 0;
  birdAt = time + 5;
  ghostFloor = 0; ghostAt = 0;
  world.wind = world.people = world.birds = world.moon = world.trees = world.sky = 1;
  motes.length = 0; wet.length = 0; seenLooks.clear(); askedTopics.clear();
  resetFloorLum();
  held.clear();
}

function showTitle(): void {
  mode = 'title';
  scene = 'building';
  g = newGame();
  outcome = null;
  noticed.clear();
  testedLink = false;
  dark = darkTarget = 0;
  flame = 0;
  place();
  setSay('');
  setPrompt('', '');
  setStatus('');
  canvas.style.cursor = 'default';
  foundEndings.clear();
  for (const e of loadEndings()) foundEndings.add(e);
  renderTitleEndings();

  const saved = loadSave();
  if (saved) {
    contBtn.hidden = false;
    contBtn.textContent = `Continue · Night ${saved.game.night + 1}`;
    startBtn.textContent = 'New shift';
    startBtn.classList.add('ghost');
    title.hidden = false;
    contBtn.focus();
  } else {
    contBtn.hidden = true;
    startBtn.textContent = 'Start the shift';
    startBtn.classList.remove('ghost');
    title.hidden = false;
    startBtn.focus();
  }
}

function beginNew(): void {
  if (mode !== 'title') return;
  audio.unlock();
  clearSave();
  g = newGame();
  noticed.clear();
  testedLink = false;
  title.hidden = true;
  (document.activeElement as HTMLElement | null)?.blur();
  openNight(0);
}

function resumeSaved(): void {
  if (mode !== 'title') return;
  const saved = loadSave();
  if (!saved) return beginNew();
  audio.unlock();
  g = structuredClone(saved.game);
  noticed.clear();
  for (const f of saved.noticed) noticed.add(f);
  testedLink = !!saved.testedLink;
  title.hidden = true;
  (document.activeElement as HTMLElement | null)?.blur();
  scene = 'building';
  dark = darkTarget = 0;
  place();
  audio.sfx.nightMotif(g.night);
  showPages(text.opening(g), () => { mode = 'play'; }, { opening: true });
}

function openNight(n: number): void {
  if (n > 0) startNight(g, n);
  writeSave();
  scene = 'building';
  dark = darkTarget = 0;
  place();
  audio.sfx.nightMotif(g.night);
  showPages(text.opening(g), () => { mode = 'play'; }, { opening: true });
}

function goOut(): void {
  held.clear();
  pointerHolding = false;
  holdProgress = 0;
  goal = null;
  hover = null;
  note = '';
  outcome = leave(g);
  out = true;
  outX = 354;
  doorSpin = still ? 0 : 1;
  mode = 'event';
  eventAt = time;
  starsAt = 0;
  setSay('');
  setPrompt('', '');
  setStatus('');
  canvas.style.cursor = 'default';
  audio.sfx.door();
  if (outcome.dark) {
    darkTarget = outcome.scope + 1;
    audio.bed(0, null, 0.02);
    audio.sfx.cascade(outcome.scope);
    starsAt = time + (still ? 0.6 : 2.3);
  }
}

function eventDone(): void {
  const o = outcome!;
  if (o.ending === 'dark') return goBlack();
  showPages([text.eventLine(o)], () => {
    if (o.ending === 'lamp') {
      out = false;
      recordEnding('lamp');
      audio.sfx.endingCoda('lamp');
      return showPages(text.LAMP_END, endScreen);
    }
    if (o.ending === 'dismissed') {
      out = false;
      recordEnding('dismissed');
      for (const f of FLOORS) {
        g.floors[f].ceiling = true;
        lum[f] = 1;
        if (g.floors[f].lamp !== null) g.floors[f].lamp = false;
      }
      dark = darkTarget = 0;
      audio.sfx.endingCoda('dismissed');
      return showPages(text.dismissedEnd(g), endScreen, {
        onPage: (_idx, line) => {
          if (line.includes('somebody else')) {
            ghostFloor = 7;
            ghostAt = time + 0.35;
          } else if (line.includes('ten past one')) {
            ghostFloor = 0;
            for (const f of FLOORS) {
              g.floors[f].ceiling = false;
              if (g.floors[f].lamp) g.floors[f].lamp = false;
            }
            breakerSpark = still ? 0 : 1;
            darkTarget = 3;
            audio.sfx.bigSwitch();
            audio.sfx.cascade(2);
            starsAt = time + (still ? 0.6 : 2.1);
          }
        },
      });
    }
    transitionTo(() => {
      scene = 'home';
      ventAt = time + 1.8;
      audio.sfx.homeCue(o.dark);
      showPages(text.home(g, o), () => transitionTo(() => openNight(g.night + 1)));
    });
  });
}

function goBlack(): void {
  mode = 'black';
  blackAt = time;
  setSay(text.eventLine(outcome!), '', true);
}
function strike(): void {
  if (mode !== 'black' || time - blackAt < 3) return;
  setSay('');
  scene = 'match';
  flame = 0.01;
  recordEnding('dark');
  audio.sfx.match();
  mode = 'event';
  matchReadyAt = time + (still ? 0.8 : 2.6);
}

function endScreen(): void {
  mode = 'end';
  say.replaceChildren();
  say.classList.toggle('bare', scene === 'match');
  say.classList.remove('note', 'high', 'choices');
  say.classList.add('end');

  const h = document.createElement('div');
  h.className = 'end-title';
  h.textContent = text.TITLE;

  const meta = ENDING_META.find(([id]) => id === outcome?.ending);
  const sub = document.createElement('div');
  sub.className = 'end-sub';
  sub.textContent = meta ? `Ending ${meta[1]} of III · ${meta[2]}` : '';

  const sum = document.createElement('div');
  sum.className = 'end-summary';
  sum.textContent = text.summary(g);

  const cred = document.createElement('div');
  cred.className = 'end-credits';
  cred.textContent = text.CREDITS;

  const next = document.createElement('div');
  next.className = 'next';
  next.setAttribute('aria-hidden', 'true');
  next.textContent = hintWords('to go back to the start');

  say.append(h);
  if (sub.textContent) say.append(sub);
  say.append(sum, cred, next);
}

// ---- what the cleaner can do ---------------------------------------------------

function usable(t: Thing, f: Floor): boolean {
  if (t.kind === 'lamp') return g.floors[f].lamp !== null;
  if (t.kind === 'look') return text.look(g, t.id!, met) !== null;
  return true;
}

function canWaterHere(t: Thing, f: Floor): boolean {
  return f === 3 && g.night === FREE_NIGHT && !g.watered && t.kind === 'look' && t.id === 'plants' && seenLooks.has('plants');
}

function canCoverHere(t: Thing, f: Floor): boolean {
  return f === 5 && g.night === 0 && !g.coveredParrot && t.kind === 'look' && t.id === 'parrot' && seenLooks.has('parrot');
}

function canTalkHere(t: Thing, f: Floor): boolean {
  if (!met || t.kind !== 'look') return false;
  if (!((g.night === 2 && f === 4 && t.id === 'photo') || (g.night === 4 && f === 1 && t.id === 'desk'))) return false;
  return text.topics(g, met).some((tp) => !askedTopics.has(tp.id));
}

function renderChoices(): void {
  say.replaceChildren();
  say.classList.remove('bare', 'note', 'end');
  say.classList.toggle('high', choiceTop);
  say.classList.add('choices');
  const box = document.createElement('div');
  box.className = 'choice-list';
  choiceList.forEach((tp, idx) => {
    const row = document.createElement('div');
    row.className = `choice-item${idx === choiceIdx ? ' active' : ''}${askedTopics.has(tp.id) ? ' asked' : ''}`;
    row.textContent = `${idx + 1}. ${tp.prompt}`;
    row.addEventListener('pointerenter', () => {
      if (choiceIdx !== idx) {
        choiceIdx = idx;
        renderChoices();
      }
    });
    row.addEventListener('pointerdown', (ev) => {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      ev.stopPropagation();
      touchMode = ev.pointerType === 'touch';
      audio.unlock();
      pickChoice(idx);
    });
    box.append(row);
  });
  say.append(box);
  const hint = document.createElement('div');
  hint.className = 'next';
  hint.setAttribute('aria-hidden', 'true');
  hint.textContent = touchMode ? 'Tap a line' : `Up and Down, 1–${choiceList.length}, or Space`;
  say.append(hint);
}

function openChoice(): void {
  const base = text.topics(g, met);
  if (base.length === 0) return;
  choiceList = [
    ...base,
    { id: '__leave', prompt: g.night === 2 ? 'Leave him to his desk.' : 'Back to the floors.', reply: [] },
  ];
  const firstNew = choiceList.findIndex((tp) => tp.id !== '__leave' && !askedTopics.has(tp.id));
  choiceIdx = firstNew >= 0 ? firstNew : 0;
  choiceTop = floor <= 2;
  mode = 'choice';
  held.clear();
  walking = 0;
  brisk = false;
  goal = null;
  hover = null;
  note = '';
  setPrompt('', '');
  renderChoices();
}

function pickChoice(idx: number): void {
  const tp = choiceList[idx];
  if (!tp) return;
  audio.sfx.choice();
  if (tp.id === '__leave') {
    setSay('');
    mode = 'play';
    return;
  }
  askedTopics.add(tp.id);
  showPages(tp.reply, () => {
    if (text.topics(g, met).some((q) => !askedTopics.has(q.id))) openChoice();
    else mode = 'play';
  }, { top: choiceTop });
}

/** On the last Friday, extinguishing the lone lamp on 4 or throwing the lobby switch requires a deliberate hold. */
function needsHold(t: Thing, f: Floor): boolean {
  if (g.night !== LAST_NIGHT) return false;
  if (t.kind === 'lamp' && f === 4 && g.floors[4].lamp === true) return true;
  if (t.kind === 'switch' && f === 1 && g.floors[1].ceiling === true) return true;
  return false;
}

function unreadLooks(): Set<string> {
  const outSet = new Set<string>();
  for (const f of FLOORS) {
    for (const t of THINGS[f]) {
      if (t.kind === 'look' && t.id && !seenLooks.has(t.id) && usable(t, f)) outSet.add(t.id);
    }
  }
  return outSet;
}

function near(): Thing | null {
  let best: Thing | null = null;
  for (const t of THINGS[floor]) {
    if (!usable(t, floor)) continue;
    const d = Math.abs(t.x - x);
    if (d <= reach(t) && (!best || d < Math.abs(best.x - x))) best = t;
  }
  return best;
}

const FLOOR_WORDS: Record<Floor, string> = {
  7: 'seventh floor', 6: 'sixth floor', 5: 'fifth floor',
  4: 'fourth floor', 3: 'third floor', 2: 'second floor', 1: 'lobby',
};

function label(t: Thing, f: Floor = floor): string {
  const s = g.floors[f];
  switch (t.kind) {
    case 'panel': return s.ceiling ? `Switch off the ${FLOOR_WORDS[f]}` : `Switch on the ${FLOOR_WORDS[f]}`;
    case 'lamp':
      return f === 4
        ? (s.lamp ? 'Put out the fourth-floor lamp' : 'Light the fourth-floor lamp')
        : (s.lamp ? 'Put out the parrot’s lamp' : 'Light the parrot’s lamp');
    case 'look':
      return text.lookLabel(g, t.id!, canWaterHere(t, f), canCoverHere(t, f), canTalkHere(t, f));
    case 'switch': {
      const left = lightsOn(g) - (s.ceiling ? 1 : 0);
      if (!s.ceiling) return 'Switch on the lobby';
      if (left === 0) return 'Touch the last switch, and go';
      return left === 1
        ? 'Touch the last switch, and go. 1 light stays on'
        : `Touch the last switch, and go. ${left} lights stay on`;
    }
    case 'door': return s.ceiling ? 'Go out, and leave the lobby lit' : 'Go out';
  }
}

function tell(s: string): void {
  note = s;
  noteUntil = time + 3.2 + s.length * 0.05;
}

function spawnWaterDrops(): void {
  if (still) return;
  const fy = floorY(3) - 8;
  for (let i = 0; i < 12; i++) {
    motes.push({
      x: 198 + i * 9.4,
      y: fy - (i % 3) * 2,
      vx: 0,
      vy: 9,
      a: 1,
      col: 'rgba(135,198,238,0.85)',
    });
  }
}

function use(t: Thing): void {
  idleTime = 0;
  switch (t.kind) {
    case 'panel':
    case 'lamp': {
      const was = floorDark(g, floor);
      const turnedOn = t.kind === 'panel' ? toggleCeiling(g, floor) : toggleLamp(g, floor);
      if (t.kind === 'panel' && turnedOn && !still) flickerUntil[floor] = time + 0.18;
      audio.sfx.click(turnedOn);
      const now = floorDark(g, floor);
      if (was === now) break;
      if (now) {
        audio.sfx.gone();
        if (!noticed.has(floor)) {
          noticed.add(floor);
          tell(text.WORLD_NOTE[floor]!);
        }
      } else {
        audio.sfx.back();
        // First time the player flips a darkened floor back on to test the causal link
        if (!testedLink && noticed.has(floor) && text.WORLD_BACK[floor]) {
          testedLink = true;
          tell(text.WORLD_BACK[floor]!);
        }
      }
      break;
    }
    case 'look':
      if (canTalkHere(t, floor)) {
        openChoice();
        break;
      }
      if (canCoverHere(t, floor)) {
        coverParrot(g);
        audio.sfx.cloth();
        tell(text.COVERED_PARROT_LINE);
        break;
      }
      if (canWaterHere(t, floor)) {
        waterPlants(g);
        audio.sfx.water();
        spawnWaterDrops();
        tell(text.WATERED_LINE);
        writeSave();
        break;
      }
      if (t.id) seenLooks.add(t.id);
      tell(text.look(g, t.id!, met)!);
      break;
    case 'switch':
      if (!g.floors[1].ceiling) {
        toggleCeiling(g, 1);
        if (!still) flickerUntil[1] = time + 0.18;
        audio.sfx.click(true);
        break;
      }
      g.floors[1].ceiling = false;
      breakerSpark = still ? 0 : 1;
      audio.sfx.bigSwitch();
      goOut();
      break;
    case 'door': goOut(); break;
  }
}

function ride(to: Floor, how: Way): void {
  if (moving || to === floor) return;
  idleTime = 0;
  holdProgress = 0;
  moving = how;
  floor = to;
  x = how === 'lift' ? LIFT : STAIRS;
  hover = null;
  note = '';
  if (how === 'lift') audio.sfx.lift();
  else {
    audio.sfx.stair();
    stepAt = time + 0.16;
  }
}

function wayHere(): Way | null {
  if (Math.abs(x - LIFT) <= 10) return 'lift';
  if (Math.abs(x - STAIRS) <= 6) return 'stairs';
  return null;
}

function vertical(k: string): void {
  if (moving) return;
  const how = wayHere();
  if (!how) return;
  if (k === 'd' && floor > 1) ride((floor - 1) as Floor, how);
  if (k === 'u' && floor < 7) ride((floor + 1) as Floor, how);
}

function meet(): void {
  if (met) return;
  const m = text.meeting(g);
  if (!m || m.floor !== floor) return;
  met = true;
  held.clear();
  brisk = false;
  goal = null;
  if (g.night === 1) audio.sfx.parrot();
  else if (g.night === 2) audio.sfx.sailorMotif();
  else if (g.night === 4) audio.sfx.guardMotif();
  showPages(m.pages, () => { mode = 'play'; }, { top: m.floor <= 2 });
}

// ---- input -----------------------------------------------------------------

const KEYS: Record<string, string> = {
  ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u',
  ArrowDown: 'd', KeyS: 'd', Space: 'use', Enter: 'use', KeyE: 'use',
};

addEventListener('keydown', (e) => {
  shiftHeld = !!e.shiftKey;
  if (e.code === 'KeyM' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) return toggleMute();
  if (mode === 'choice' && !e.metaKey && !e.ctrlKey && !e.altKey) {
    if (e.code === 'Escape' && !e.repeat) {
      e.preventDefault();
      return pickChoice(choiceList.length - 1);
    }
    const digit = e.code.startsWith('Digit') ? Number(e.code.slice(5))
      : e.code.startsWith('Numpad') ? Number(e.code.slice(6)) : 0;
    if (digit >= 1 && digit <= choiceList.length && !e.repeat) {
      e.preventDefault();
      audio.unlock();
      return pickChoice(digit - 1);
    }
  }
  const k = KEYS[e.code];
  if (!k || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.target instanceof HTMLButtonElement && k === 'use') return;
  e.preventDefault();
  touchMode = false;
  hover = null;
  audio.unlock();
  if (curtainDir === 1) return;
  if (mode === 'choice') {
    if (e.repeat) return;
    if (k === 'u') {
      choiceIdx = (choiceIdx - 1 + choiceList.length) % choiceList.length;
      audio.sfx.choice();
      renderChoices();
    } else if (k === 'd') {
      choiceIdx = (choiceIdx + 1) % choiceList.length;
      audio.sfx.choice();
      renderChoices();
    } else if (k === 'use') {
      pickChoice(choiceIdx);
    }
    return;
  }
  if (mode === 'play') {
    goal = null;
    brisk = false;
    if (k === 'use') {
      held.add('use');
      if (e.repeat || moving) return;
      const t = near();
      if (t && !needsHold(t, floor)) use(t);
    } else {
      held.add(k);
      if (!e.repeat) vertical(k);
    }
    return;
  }
  if (!e.repeat && k === 'use') advance();
});
addEventListener('keyup', (e) => {
  shiftHeld = !!e.shiftKey;
  const k = KEYS[e.code];
  if (k) held.delete(k);
});
addEventListener('blur', () => { held.clear(); shiftHeld = false; brisk = false; pointerHolding = false; hover = null; });
document.addEventListener('visibilitychange', () => {
  audio.setHidden(document.hidden);
  if (document.hidden) {
    held.clear();
    shiftHeld = false;
    brisk = false;
    pointerHolding = false;
  }
});

function advance(): void {
  if (curtainDir === 1) return;
  if (mode === 'title') {
    if (!contBtn.hidden) resumeSaved();
    else beginNew();
  } else if (mode === 'pages') nextPage();
  else if (mode === 'black') strike();
  else if (mode === 'end') transitionTo(showTitle);
}

function locateOutside(px: number, py: number): text.OutsideId | null {
  if (px >= X0 - 8 && px <= X1 + 8) return null;
  if (Math.hypot(px - 400, py - 52) <= 22) return 'moon';
  if (px >= 384 && px <= 412 && py >= 216 && py <= GROUND && dark < 1) return 'chemist';
  if (((px >= 26 && px <= 100) || (px >= 386 && px <= 460)) && py >= 210 && py <= 232) return 'wires';
  if (py >= GROUND - 26 && py <= GROUND && [58, 126, 372, 430].some((tx) => Math.abs(px - tx) <= 10)) return 'trees';
  if (py >= GROUND - 18) return 'street';
  if (py < 175) return 'sky';
  return null;
}

function locatePointer(e: PointerEvent): {
  f?: Floor; px: number; thing: Thing | null; way: Way | null; outside?: text.OutsideId | null;
} | null {
  const r = canvas.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return null;
  const px = ((e.clientX - r.left) / r.width) * W;
  const py = ((e.clientY - r.top) / r.height) * H;
  if (px < X0 - 8 || px > X1 + 8) {
    const outHit = locateOutside(px, py);
    return outHit ? { px, thing: null, way: null, outside: outHit } : null;
  }
  const f = FLOORS.find((n) => py <= floorY(n) && py > floorY(n) - LEVEL);
  if (!f) return null;
  let thing: Thing | null = null;
  for (const q of THINGS[f]) {
    if (!usable(q, f)) continue;
    const d = Math.abs(q.x - px);
    if (d <= reach(q) && (!thing || d < Math.abs(thing.x - px))) thing = q;
  }
  const way: Way | null = Math.abs(px - LIFT) <= 10 ? 'lift' : Math.abs(px - STAIRS) <= 6 ? 'stairs' : null;
  return { f, px, thing, way };
}

canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  if (mode !== 'play') {
    hover = null;
    const clickable = mode === 'pages' || mode === 'end' || (mode === 'black' && time - blackAt >= 3);
    canvas.style.cursor = clickable ? 'pointer' : 'default';
    return;
  }
  const hit = locatePointer(e);
  hover = hit ? { floor: hit.f, thing: hit.thing, way: hit.way, outside: hit.outside } : null;
  canvas.style.cursor = hit && (hit.thing || hit.way || hit.outside) ? 'pointer' : hit ? 'crosshair' : 'default';
});
canvas.addEventListener('pointerleave', () => {
  hover = null;
  pointerHolding = false;
  if (mode === 'play') canvas.style.cursor = 'default';
});
addEventListener('pointerup', () => { pointerHolding = false; });
addEventListener('pointercancel', () => { pointerHolding = false; });

canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (curtainDir === 1) return;
  touchMode = e.pointerType === 'touch';
  audio.unlock();
  if (mode === 'choice') return;
  if (mode !== 'play') return advance();
  const hit = locatePointer(e);
  if (!hit) return;
  if (hit.outside) {
    idleTime = 0;
    goal = null;
    brisk = false;
    dir = hit.px < (X0 + X1) / 2 ? -1 : 1;
    tell(text.outsideLook(g, hit.outside, world));
    return;
  }
  const { f, px, thing: t } = hit;
  if (!f) return;

  // If already standing beside a Night 5 hold target and pressing it, begin the physical hold
  if (t && f === floor && !moving && Math.abs(x - t.x) <= reach(t) && needsHold(t, f)) {
    pointerHolding = true;
    goal = null;
    brisk = false;
    return;
  }

  let gx = Math.max(LIFT, Math.min(maxX(f), px));
  if (t) {
    gx = t.kind === 'look' && reach(t) > 14
      ? Math.max(t.x - reach(t) + 4, Math.min(t.x + reach(t) - 4, gx))
      : t.x;
  }
  const isExit = t !== null && (t.kind === 'switch' || t.kind === 'door');
  const alreadyAtExit = isExit && f === floor && !moving && Math.abs(x - t.x) <= 12;
  const autoUse = (isExit && !alreadyAtExit) || (t !== null && needsHold(t, f)) ? null : t;

  const nowClick = performance.now();
  brisk = lastClickAt >= 0 && nowClick - lastClickAt < 340 && Math.abs(px - lastClickX) < 28;
  lastClickAt = nowClick;
  lastClickX = px;

  const cost = (s: number) => Math.abs(x - s) + Math.abs(gx - s);
  held.clear();
  goal = { floor: f, x: gx, use: autoUse, via: cost(LIFT) <= cost(STAIRS) ? LIFT : STAIRS };
});

stage.addEventListener('contextmenu', (e) => {
  if (mode !== 'title') e.preventDefault();
});

promptEl.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (mode !== 'play' || moving) return;
  const t = near();
  if (!t) return;
  e.stopPropagation();
  touchMode = e.pointerType === 'touch';
  audio.unlock();
  if (needsHold(t, floor)) {
    pointerHolding = true;
    return;
  }
  use(t);
});

function toggleMute(): void {
  const m = !audio.isMuted();
  audio.setMuted(m);
  if (!m) audio.unlock();
  mute.textContent = m ? 'Sound off' : 'Sound on';
  mute.setAttribute('aria-pressed', String(m));
}
mute.addEventListener('click', () => { toggleMute(); mute.blur(); });
startBtn.addEventListener('click', beginNew);
contBtn.addEventListener('click', resumeSaved);

// ---- the clock ---------------------------------------------------------------

function spawnMotes(atX: number, f: Floor): void {
  if (still) return;
  const fy = floorY(f) - 3;
  const partyCols = ['rgba(216,101,89,0.8)', 'rgba(235,215,116,0.8)', 'rgba(102,181,98,0.8)'];
  for (let i = 0; i < 4; i++) {
    motes.push({
      x: atX + (i - 1.5) * 1.8,
      y: fy - (i % 2),
      vx: (i - 1.5) * 5,
      vy: -7 - (i % 3) * 3,
      a: 1,
      col: g.night === 3 && i === 1 ? partyCols[f % 3] : undefined,
    });
  }
}

function addWet(atX: number, f: Floor): void {
  if (atX < X0 + 24 || atX > X1 - 18) return;
  for (const w of wet) {
    if (w.floor === f && Math.abs(w.x - atX) < 4) {
      w.a = 1;
      return;
    }
  }
  wet.push({ floor: f, x: atX, a: 1 });
}

function play(dt: number): void {
  const pace = brisk || shiftHeld ? 1.55 : 1;
  const ty = floorY(floor);
  if (moving) {
    walking += dt * pace;
    idleTime = 0;
    y += Math.sign(ty - y) * Math.min(Math.abs(ty - y), 112 * pace * dt);
    if (moving === 'lift') liftY = y;
    else if (time > stepAt) {
      audio.sfx.stair();
      stepAt = time + 0.17 / pace;
    }
    if (Math.abs(ty - y) < 0.5) {
      const wasLift = moving === 'lift';
      y = ty;
      if (wasLift) {
        liftY = ty;
        audio.sfx.liftStop();
      }
      moving = null;
      walking = 0;
      meet();
      if (mode === 'play') {
        if (held.has('d') && !held.has('u')) vertical('d');
        else if (held.has('u') && !held.has('d')) vertical('u');
      }
    }
    return;
  }

  // Deliberate physical hold resistance on Night 5's final lamp and lobby breaker
  const nearThing = near();
  if (nearThing && needsHold(nearThing, floor) && (held.has('use') || pointerHolding)) {
    idleTime = 0;
    dir = nearThing.x >= x ? 1 : -1;
    holdProgress = Math.min(1, holdProgress + dt / 0.55);
    if (time >= holdTickAt) {
      audio.sfx.holdTension(holdProgress);
      holdTickAt = time + 0.11;
    }
    if (holdProgress >= 1) {
      holdProgress = 0;
      pointerHolding = false;
      held.delete('use');
      use(nearThing);
    }
    return;
  }
  if (holdProgress > 0) holdProgress = Math.max(0, holdProgress - dt * 4.2);

  let v = (held.has('r') ? 1 : 0) - (held.has('l') ? 1 : 0);
  let to: number | null = null;
  if (goal) {
    to = goal.floor === floor ? goal.x : goal.via;
    if (Math.abs(to - x) < 1.5) {
      if (goal.floor !== floor) return ride(goal.floor, goal.via === LIFT ? 'lift' : 'stairs');
      x = to;
      const u = goal.use;
      goal = null;
      brisk = false;
      if (u && usable(u, floor)) use(u);
      return;
    }
    v = Math.sign(to - x);
  }
  if (v) {
    dir = v;
    walking += dt * pace;
    idleTime = 0;
    const was = x;
    x = Math.max(MIN_X, Math.min(maxX(floor), x + v * 96 * pace * dt));
    if (to !== null && (was - to) * (x - to) < 0) x = to;
    const emptyBuilding = g.night === LAST_NIGHT;
    if (time > stepAt) {
      audio.sfx.step(emptyBuilding);
      stepAt = time + 0.26 / pace;
    }
    if (!emptyBuilding) {
      const mopX = x + dir * 6;
      if (time > wetAt) {
        addWet(mopX, floor);
        wetAt = time + 0.06;
      }
      if (sweep(g, floor, mopX) > 0) {
        audio.sfx.sweep();
        spawnMotes(mopX, floor);
      }
    }
  } else {
    walking = 0;
    idleTime += dt;
  }
}

function isResting(): boolean {
  return mode === 'play' && !moving && walking === 0 && holdProgress === 0 && idleTime >= 2.8 && nearWindow(floor, x);
}

function turnWorld(dt: number): void {
  if (ghostFloor >= 2 && time >= ghostAt) {
    const f = ghostFloor as Floor;
    g.floors[f].ceiling = false;
    if (g.floors[f].lamp) g.floors[f].lamp = false;
    audio.sfx.click(false);
    ghostFloor--;
    ghostAt = time + 0.42;
  }

  const restoreOutside = out && outcome !== null && !outcome.dark;
  const keepDismissedUnmade = outcome?.ending === 'dismissed' && darkTarget > 0;
  for (const [f, part] of PART) {
    const want = scene !== 'building' || restoreOutside
      ? 1
      : keepDismissedUnmade || floorDark(g, f)
        ? 0
        : 1;
    const d = want - world[part];
    world[part] = still ? want : world[part] + Math.max(-dt * 4, Math.min(dt * 4, d));
  }
  if (!still) {
    world.drift += dt * world.wind;
    world.snow += dt * (0.04 + 0.96 * world.wind);
    if (dark === 0) world.tram += dt * world.people;
  }

  const restingNow = isResting();
  if (restingNow && !bloomedRest) {
    bloomedRest = true;
    audio.sfx.windowBloom(lightsOn(g));
  } else if (!restingNow) {
    bloomedRest = false;
  }
  const wantListen = restingNow ? 1 : 0;
  listenAmt += Math.max(-dt * 1.8, Math.min(dt * 1.2, wantListen - listenAmt));

  for (const f of FLOORS) {
    const want = g.floors[f].ceiling ? 1 : 0;
    if (still) {
      lum[f] = want;
      continue;
    }
    const flk = flickerUntil[f];
    if (flk !== undefined) {
      const rem = flk - time;
      if (rem <= 0) delete flickerUntil[f];
      else {
        lum[f] = rem > 0.1 ? 0.65 : rem > 0.05 ? 0.18 : 0.92;
        continue;
      }
    }
    const diff = want - lum[f];
    lum[f] += Math.max(-dt * 7.5, Math.min(dt * 9, diff));
  }
  if (breakerSpark > 0) breakerSpark = Math.max(0, breakerSpark - dt * 5.5);
  if (doorSpin > 0) doorSpin = Math.max(0, doorSpin - dt * 1.4);

  if (curtainDir === 1) {
    curtain = Math.min(1, curtain + dt * 4.8);
    if (curtain >= 1) {
      const fn = curtainSwap;
      curtainSwap = null;
      curtainDir = -1;
      fn?.();
    }
  } else if (curtainDir === -1) {
    curtain = Math.max(0, curtain - dt * 3.8);
    if (curtain <= 0) curtainDir = 0;
  }

  for (let i = motes.length - 1; i >= 0; i--) {
    const m = motes[i]!;
    m.x += m.vx * dt;
    m.y += m.vy * dt;
    m.a -= dt * 2.2;
    if (m.a <= 0) motes.splice(i, 1);
  }
  for (let i = wet.length - 1; i >= 0; i--) {
    const w = wet[i]!;
    w.a -= dt * 0.18;
    if (w.a <= 0) wet.splice(i, 1);
  }
}

function currentFocus(): draw.Focus | null {
  if (mode !== 'play' || moving) return null;
  if (holdProgress > 0.02) {
    const nt = near();
    if (nt) return { floor, x: nt.x };
  }
  if (hover && hover.thing && hover.floor) return { floor: hover.floor, x: hover.thing.x };
  const t = near();
  if (t) return { floor, x: t.x };
  return null;
}

function hud(): void {
  if (mode !== 'play') return;
  const on = lightsOn(g);
  const where = floor === 1 ? 'Lobby' : `Floor ${floor}`;
  const lightStr = on === 0 ? 'no lights on' : on === 1 ? '1 light on' : `${on} lights on`;
  const lines = [`${where} · ${lightStr}`];
  if (g.strikes > 0 && g.night <= 3) lines.push(`In the book: ${g.strikes}. The third ends the contract.`);
  const ask = text.ask(g, met);
  if (ask) lines.push(ask);
  setStatus(lines.join('\n'));

  const noted = note !== '' && time < noteUntil;
  if (noted) {
    if (say.textContent !== note) setSay(note);
    say.classList.add('note');
  } else if (say.childNodes.length) {
    note = '';
    setSay('');
  }
  if (moving) return setPrompt('', '');
  if (!touchMode && hover?.outside) {
    return setPrompt('Click', text.outsideLabel(hover.outside, world));
  }
  const t = near();
  if (!touchMode && hover?.thing && hover.floor && !(t && hover.floor === floor && hover.thing === t)) {
    return setPrompt('Click', label(hover.thing, hover.floor));
  }
  if (t) {
    const hold = needsHold(t, floor);
    const key = touchMode ? (hold ? 'Hold' : 'Tap') : (hold ? 'Hold Space' : 'Space');
    return setPrompt(key, label(t), touchMode || hold);
  }
  const how = wayHere();
  if (!touchMode && hover?.way && hover.floor && !(how === hover.way && hover.floor === floor)) {
    return setPrompt('Click', hover.way === 'lift' ? 'Go to the lift' : 'Go to the stairs');
  }
  if (how) {
    const ways = [floor > 1 ? 'Down' : '', floor < 7 ? 'Up' : ''].filter(Boolean).join(' or ');
    return setPrompt(touchMode ? '' : ways, how === 'lift' ? 'Take the lift' : 'Take the stairs');
  }
  setPrompt('', '');
}

const FULL_LEVELS: audio.CreationLevels = { wind: 1, people: 1, birds: 1, moon: 1, trees: 1, sky: 1 };
const HOME_LIT_LEVELS: audio.CreationLevels = { wind: 0.4, people: 0.85, birds: 0, moon: 0.2, trees: 0.2, sky: 0.9 };
const TITLE_LEVELS: audio.CreationLevels = { wind: 0.5, people: 0.45, birds: 0.3, moon: 0.4, trees: 0.4, sky: 0.5 };

function frame(ms: number): void {
  const now = ms / 1000;
  const dt = Math.min(0.05, Math.max(0, now - time));
  time = now;
  if (mode === 'play') play(dt);
  turnWorld(dt);
  if (out && outcome && !outcome.dark && !still && outX < W + 14) outX += dt * 22;

  if (dark < darkTarget) dark = still ? darkTarget : Math.min(darkTarget, dark + dt * Math.max(0.6, darkTarget / 3.2));
  if (scene === 'match' && flame < 1) flame = still ? 1 : Math.min(1, flame + dt / 2.2);

  if (starsAt > 0 && time >= starsAt) {
    const sc = outcome?.ending === 'dismissed' ? 2 : outcome?.scope ?? 0;
    starsAt = 0;
    if (scene === 'building') audio.sfx.stars(sc);
  }
  if (matchReadyAt > 0 && time >= matchReadyAt) {
    matchReadyAt = 0;
    if (mode === 'event' && scene === 'match') {
      audio.sfx.endingCoda('dark');
      showPages(text.DARK_END, endScreen);
    }
  }
  if (scene === 'home' && outcome && !outcome.dark && (g.night === 2 || g.night === 3) && time >= ventAt) {
    ventAt = time + 4.3;
    audio.sfx.ventilator();
  }
  // Occasional distant night-bird call while Floor 5 (birds) remains lit
  if (mode === 'play' && scene === 'building' && world.birds > 0.6 && dark === 0 && time >= birdAt) {
    birdAt = time + 7.5 + ((g.night * 3 + floor) % 5);
    audio.sfx.nightBird();
  }
  if (mode === 'event' && scene === 'building') {
    const wait = outcome!.dark ? (still ? 2.5 : 7) : 2.4;
    if (time - eventAt > wait) eventDone();
  }
  if (mode === 'black') {
    const s = time - blackAt;
    if (s > 3.5 && s < 6.2 && say.childNodes.length) setSay('');
    if (s >= 6.2 && !say.childNodes.length) setSay(' ', hintWords('to strike a match'), true);
  }
  hud();

  const lit = FLOORS.reduce((n, f) => n + lum[f], 0) / 7;
  const nearTank = mode === 'play' && floor === 5 ? Math.max(0, 1 - Math.abs(x - 212) / 55) : 0;
  const underGlass = mode === 'play' && floor === 4 && x >= 206 && x <= 268;
  if (mode === 'title') audio.bed(0.18, TITLE_LEVELS, 0.2);
  else if (scene === 'home') audio.bed(outcome?.dark ? 0 : 0.24, outcome?.dark ? null : HOME_LIT_LEVELS, 0.2);
  else if (scene === 'match' || mode === 'black') audio.bed(0, null, 0.15);
  else if (mode !== 'event') {
    audio.bed(lit, darkTarget > 0 ? null : (out ? FULL_LEVELS : world), 0.15, nearTank, listenAmt, underGlass);
  }

  if (scene === 'home') draw.homeScene(c, outcome!.dark, outcome!.scope, time, still, g.night, g.darks >= 2);
  else if (scene === 'match') draw.matchScene(c, flame, time, still);
  else {
    const d = mode === 'black' ? 6 : dark;
    draw.sky(c, d, time, still, world);
    draw.moon(c, 400, 52, PHASE[g.night]!, world.moon);
    draw.town(c, d, time, still, world, g.night);
    const cleanerVisible = (mode === 'play' || mode === 'pages' || mode === 'choice') && outcome === null;
    draw.building(c, g, time, still, {
      moon: world.moon,
      liftY,
      inLift: moving === 'lift',
      focus: currentFocus(),
      motes,
      wet,
      lum,
      unread: mode === 'play' ? unreadLooks() : undefined,
      breakerSpark,
      doorSpin,
      cleanerFloor: cleanerVisible && !moving ? floor : undefined,
      cleanerX: x,
      holdProgress,
    });
    if (mode === 'black') {
      c.fillStyle = `rgba(0,0,0,${Math.min(1, (time - blackAt) / 3)})`;
      c.fillRect(0, 0, W, H);
    } else if (out && outX < W + 10) {
      const walkOut = !outcome?.dark && !still ? time : 0;
      draw.cleaner(c, outX, GROUND + 2, 1, walkOut, false, !outcome?.dark, false);
    } else if (cleanerVisible) {
      const hasMop = g.night !== LAST_NIGHT;
      draw.cleaner(c, x, y, dir, walking, moving === 'lift', lum[floor] > 0.35, hasMop, isResting(), holdProgress > 0.04);
    }
  }
  if (curtain > 0.005) {
    c.fillStyle = `rgba(4,6,12,${curtain})`;
    c.fillRect(0, 0, W, H);
  }
  requestAnimationFrame(frame);
}

$('title').querySelector('h1')!.textContent = text.TITLE;
$('title').querySelector('.credits')!.textContent = text.CREDITS;
showTitle();
requestAnimationFrame(frame);

// For the smoke test only: what the player can see, as data.
declare global { interface Window { __floor?: () => unknown } }
window.__floor = () => ({
  mode, scene, night: g.night, floor, x, moving: moving !== null, lights: lightsOn(g), dark, strikes: g.strikes,
  goal: !!goal, met, lamp: g.floors[floor].lamp, ceiling: g.floors[floor].ceiling, world: { ...world },
  fates: [g.parrot, g.sailor, g.neighbour], docked: g.docked, watered: g.watered,
  coveredParrot: g.coveredParrot, resting: isResting(),
  cleanerVisible: (mode === 'play' || mode === 'pages' || mode === 'choice') && outcome === null,
});
