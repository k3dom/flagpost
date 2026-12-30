import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    globalSetup: './test/build.ts',
    testTimeout: 20_000,
    // Each file with browser tests runs a Chromium
    maxWorkers: 4,
  },
})
