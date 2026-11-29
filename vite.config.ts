import { defineConfig } from 'vitest/config';

// Relative paths: itch.io serves the game from a subfolder.
export default defineConfig({
  base: './',
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
