import { describe, expect, it } from 'vitest';
import { LAST_NIGHT, newGame, startNight } from '../src/state.ts';
import {
  ENDINGS_KEY, SAVE_KEY, clearSave, loadEndings, loadSave, writeEndings, writeSave, type StorageLike,
} from '../src/storage.ts';

function memStore(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k]! : null),
    setItem: (k, v) => { data[k] = v; },
    removeItem: (k) => { delete data[k]; },
  };
}

describe('storage boundary validation', () => {
  it('round-trips a valid mid-run checkpoint and ignores Night 0 saves', () => {
    const store = memStore();
    const g0 = newGame();
    writeSave({ game: g0, noticed: [7], testedLink: false }, store);
    expect(loadSave(store)).toBeNull();

    startNight(g0, 2);
    g0.strikes = 1;
    g0.docked = 2.1;
    g0.parrot = 'lit';
    writeSave({ game: g0, noticed: [7, 6, 7], testedLink: true }, store);

    const loaded = loadSave(store);
    expect(loaded).not.toBeNull();
    expect(loaded!.game.night).toBe(2);
    expect(loaded!.game.strikes).toBe(1);
    expect(loaded!.game.parrot).toBe('lit');
    expect(loaded!.noticed).toEqual([7, 6]);
    expect(loaded!.testedLink).toBe(true);

    clearSave(store);
    expect(loadSave(store)).toBeNull();
  });

  it('defaults optional legacy fields when absent', () => {
    const g = newGame();
    startNight(g, 1);
    const legacyGame = { ...g } as Record<string, unknown>;
    delete legacyGame.watered;
    const store = memStore({
      [SAVE_KEY]: JSON.stringify({ game: legacyGame }),
    });
    const loaded = loadSave(store);
    expect(loaded).not.toBeNull();
    expect(loaded!.game.watered).toBe(false);
    expect(loaded!.noticed).toEqual([]);
    expect(loaded!.testedLink).toBe(false);
  });

  it('rejects malformed, partial, or invariant-breaking checkpoint payloads', () => {
    const valid = newGame();
    startNight(valid, LAST_NIGHT);

    const badPayloads: unknown[] = [
      'not-json{',
      null,
      42,
      [],
      { game: null },
      { game: { ...valid, night: 0 } },
      { game: { ...valid, night: 6 } },
      { game: { ...valid, night: 1.5 } },
      { game: { ...valid, strikes: 3 } },
      { game: { ...valid, docked: -1 } },
      { game: { ...valid, docked: Number.NaN } },
      { game: { ...valid, ending: 'dark' } },
      { game: { ...valid, parrot: 'invalid' } },
      { game: { ...valid, floors: { ...valid.floors, 4: undefined } } },
      // Floor 5 has no lamp on LAST_NIGHT; boolean lamp there must be rejected
      { game: { ...valid, floors: { ...valid.floors, 5: { ...valid.floors[5], lamp: true } } } },
      // Floor 4 always has a lamp; null lamp there must be rejected
      { game: { ...valid, floors: { ...valid.floors, 4: { ...valid.floors[4], lamp: null } } } },
      // Out-of-bounds dust coordinate
      { game: { ...valid, floors: { ...valid.floors, 7: { ...valid.floors[7], dust: [10] } } } },
      { game: valid, noticed: [99] },
      { game: valid, noticed: '7' },
      { game: valid, testedLink: 'yes' },
    ];

    for (const bad of badPayloads) {
      const store = memStore({
        [SAVE_KEY]: typeof bad === 'string' ? bad : JSON.stringify(bad),
      });
      expect(loadSave(store)).toBeNull();
    }
  });

  it('validates endings sets and tolerates non-array JSON or throwing storage', () => {
    expect([...loadEndings(memStore({ [ENDINGS_KEY]: '{"a":1}' }))]).toEqual([]);
    expect([...loadEndings(memStore({ [ENDINGS_KEY]: '123' }))]).toEqual([]);
    expect([...loadEndings(memStore({ [ENDINGS_KEY]: '["lamp","bogus","dark","lamp"]' }))]).toEqual(['lamp', 'dark']);

    const store = memStore();
    writeEndings(['dismissed', 'lamp'], store);
    expect([...loadEndings(store)]).toEqual(['dismissed', 'lamp']);

    const throwingStore: StorageLike = {
      getItem: () => { throw new Error('SecurityError'); },
      setItem: () => { throw new Error('QuotaExceededError'); },
      removeItem: () => { throw new Error('SecurityError'); },
    };
    expect(loadSave(throwingStore)).toBeNull();
    expect([...loadEndings(throwingStore)]).toEqual([]);
    expect(() => writeSave({ game: validNight1(), noticed: [], testedLink: false }, throwingStore)).not.toThrow();
    expect(() => writeEndings(['dark'], throwingStore)).not.toThrow();
    expect(() => clearSave(throwingStore)).not.toThrow();
  });
});

function validNight1() {
  const g = newGame();
  startNight(g, 1);
  return g;
}
