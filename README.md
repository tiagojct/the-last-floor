# The Last Floor

A small browser game for [Game Off 2026](https://itch.io/jam/game-off-2026), theme SHIFT. You work the night shift as a cleaner. You switch off a building from the top floor down. Each floor takes something from the world outside, and the last switch takes the light. On some nights somebody asks you to leave a light on, and the contract allows two. A game has six nights and three endings.

## Play

- Arrow keys or A and D: walk (`Shift` to walk briskly). Walking sweeps the dust.
- Space, Enter or E: use or inspect the thing next to you, or speak with someone. On the last Friday, hold to put out the fourth-floor lamp or throw the lobby switch.
- Up and Down (or W and S) at the lift or the stairs: change floor, or choose a line in conversation (`1`–`4` also selects).
- Mouse or touch: go to a place (double-click to walk briskly), use a thing, inspect the street and sky outside, or hold when prompted.
- M: sound on or off.

Progress saves automatically at the start of each night (`Continue` on the title screen), and completed endings (`I` to `III`) are recorded in `localStorage`.

## Build

Node 22 or later.

1. Run `npm install`.
2. Run `npm run dev` to play it locally.
3. Run `npm test` to run the rule, storage, audio, drawing, and game-loop tests.
4. Run `npm run zip` to build `dist/` and package `the-last-floor.zip` for itch.io.

TypeScript, HTML5 Canvas, and WebAudio, with no external runtime dependencies or asset files.

## Architecture

- `src/state.ts` — Night rules, dust, contract strikes, lamp fates, and ending resolution.
- `src/layout.ts` — Building geometry, interactable coordinates, and window zones.
- `src/text.ts` — Narrative openings, room observations, dialogues, and endings.
- `src/draw.ts` — Procedural `480x270` pixel-art renderer and cached sky layers.
- `src/audio.ts` — Procedural WebAudio ambient Creation soundscape, foley, and mute/tab power lifecycle.
- `src/storage.ts` — Validated `localStorage` persistence for checkpoints and unlocked endings.
- `src/main.ts` — Game loop, input handling, scene transitions, and DOM HUD updates.
- `tests/` — Vitest suites covering domain rules, storage validation, audio lifecycle, rendering, and multi-night play.

## Use of AI

The game is based on an unpublished short story by Tiago Jacinto; all text in this repository was written anew for the game. Claude Code and Google Antigravity were used to write the TypeScript code, game text, procedural pixel-art renderer, WebAudio synthesis, and tests under Tiago Jacinto's direction.

## License

Source code is licensed under the [MIT License](LICENSE). Story concept and game text copyright (c) 2026 Tiago Jacinto.
