import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface MockParam {
  value: number;
  targets: number[];
  setValueAtTime(v: number): void;
  setTargetAtTime(v: number): void;
  linearRampToValueAtTime(v: number): void;
  exponentialRampToValueAtTime(v: number): void;
  cancelScheduledValues(): void;
}

function makeParam(initial = 0): MockParam {
  return {
    value: initial,
    targets: [],
    setValueAtTime(v) { this.value = v; },
    setTargetAtTime(v) { this.value = v; this.targets.push(v); },
    linearRampToValueAtTime(v) { this.value = v; },
    exponentialRampToValueAtTime(v) { this.value = v; },
    cancelScheduledValues() {},
  };
}

describe('audio lifecycle and power management', () => {
  let contexts: {
    state: 'running' | 'suspended';
    oscCount: number;
    bufSrcCount: number;
    suspendCalls: number;
    resumeCalls: number;
    gains: { gain: MockParam }[];
  }[] = [];

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    contexts = [];
    const gObj = globalThis as Record<string, unknown>;
    gObj.AudioContext = class {
      state: 'running' | 'suspended' = 'running';
      sampleRate = 8000;
      currentTime = 0;
      destination = {};
      oscCount = 0;
      bufSrcCount = 0;
      suspendCalls = 0;
      resumeCalls = 0;
      gains: { gain: MockParam }[] = [];

      constructor() {
        contexts.push(this);
      }
      createGain() {
        const node = { gain: makeParam(1), connect: (dest: unknown) => dest };
        this.gains.push(node);
        return node;
      }
      createBiquadFilter() {
        const node = { type: 'lowpass', frequency: makeParam(350), Q: makeParam(1), connect: (dest: unknown) => dest };
        return node;
      }
      createStereoPanner() {
        const node = { pan: makeParam(0), connect: (dest: unknown) => dest };
        return node;
      }
      createOscillator() {
        this.oscCount++;
        const node = { type: 'sine', frequency: makeParam(440), connect: (dest: unknown) => dest, start() {}, stop() {} };
        return node;
      }
      createBuffer(_ch: number, len: number, sr: number) {
        const arr = new Float32Array(len);
        return { duration: len / sr, getChannelData: () => arr };
      }
      createBufferSource() {
        this.bufSrcCount++;
        const node = { buffer: null, loop: false, connect: (dest: unknown) => dest, start() {} };
        return node;
      }
      suspend() {
        this.suspendCalls++;
        this.state = 'suspended';
        return Promise.resolve();
      }
      resume() {
        this.resumeCalls++;
        this.state = 'running';
        return Promise.resolve();
      }
    };
  });

  afterEach(() => {
    vi.useRealTimers();
    delete (globalThis as Record<string, unknown>).AudioContext;
  });

  it('defers AudioContext creation while muted until unmuted', async () => {
    const audio = await import('../src/audio.ts');
    audio.setMuted(true);
    audio.unlock();
    expect(contexts.length).toBe(0);

    audio.setMuted(false);
    audio.unlock();
    expect(contexts.length).toBe(1);
    expect(contexts[0]!.oscCount).toBe(7);
    expect(contexts[0]!.bufSrcCount).toBe(4);
  });

  it('suspends DSP after fade-out on mute or hidden tab and skips SFX while inactive', async () => {
    const audio = await import('../src/audio.ts');
    audio.unlock();
    const ctx = contexts[0]!;
    const master = ctx.gains[0]!;
    const baseOsc = ctx.oscCount;
    const baseSrc = ctx.bufSrcCount;

    audio.bed(1, { wind: 1, people: 1, birds: 1, moon: 1, trees: 1, sky: 1 });
    const hum = ctx.gains[1]!;
    expect(hum.gain.targets.length).toBe(1);
    // Identical state signature is deduplicated
    audio.bed(1, { wind: 1, people: 1, birds: 1, moon: 1, trees: 1, sky: 1 });
    expect(hum.gain.targets.length).toBe(1);

    // Mute fades master to 0, blocks discrete SFX, and suspends after 120ms
    audio.setMuted(true);
    expect(master.gain.value).toBe(0);
    audio.sfx.step(true);
    audio.sfx.nightBird();
    expect(ctx.oscCount).toBe(baseOsc);
    expect(ctx.bufSrcCount).toBe(baseSrc);
    expect(ctx.suspendCalls).toBe(0);

    vi.advanceTimersByTime(130);
    expect(ctx.suspendCalls).toBe(1);
    expect(ctx.state).toBe('suspended');

    // Keyboard/pointer unlock while muted does not wake the suspended AudioContext
    audio.unlock();
    expect(ctx.resumeCalls).toBe(0);

    // Unmuting resumes AudioContext, restores master gain, and refreshes bed signature
    audio.setMuted(false);
    expect(ctx.resumeCalls).toBe(1);
    expect(ctx.state).toBe('running');
    expect(master.gain.value).toBeCloseTo(0.82);
    audio.bed(1, { wind: 1, people: 1, birds: 1, moon: 1, trees: 1, sky: 1 });
    expect(hum.gain.targets.length).toBe(2);

    // Hiding tab suspends; unhiding while muted stays suspended
    audio.setHidden(true);
    vi.advanceTimersByTime(130);
    expect(ctx.state).toBe('suspended');
    audio.setMuted(true);
    audio.setHidden(false);
    expect(ctx.state).toBe('suspended');
  });
});
