import { defineConfig } from 'vitest/config'
import { resolve } from 'node:path'
export default defineConfig({
  resolve: {
    alias: Object.fromEntries(
      ['config', 'shared', 'database', 'ui'].map((name) => [
        '@krikbuzz/' + name,
        resolve('packages', name, 'src/index.ts'),
      ]),
    ),
  },
  test: { testTimeout: 20000, hookTimeout: 20000 },
})
