import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Exclude e2e tests by default - run them explicitly with:
    // npm run test:e2e
    exclude: ['**/node_modules/**', '**/dist/**', '**/*.e2e.test.ts'],
  },
})
