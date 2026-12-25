import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'
export default defineConfig({
  plugins: [tailwindcss()],
  resolve: {
    alias: {
      '@krikbuzz/shared': fileURLToPath(
        new URL('../../packages/shared/src/index.ts', import.meta.url),
      ),
      '@krikbuzz/ui': fileURLToPath(new URL('../../packages/ui/src/index.ts', import.meta.url)),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 4380,
    strictPort: true,
    proxy: { '/ws': { target: 'ws://127.0.0.1:4300', ws: true }, '/api': 'http://127.0.0.1:4300' },
  },
})
