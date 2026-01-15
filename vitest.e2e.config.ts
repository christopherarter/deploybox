import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Only run e2e tests
    include: ['**/*.e2e.test.ts'],
    // Longer timeout for real API calls
    testTimeout: 300000, // 5 minutes
  },
})
