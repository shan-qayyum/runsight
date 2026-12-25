import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/core/**/*.test.ts', 'src/capture/**/*.test.ts', 'src/webview/**/*.test.ts', 'src/adapter/**/*.test.ts'],
    environment: 'node',
  },
});
