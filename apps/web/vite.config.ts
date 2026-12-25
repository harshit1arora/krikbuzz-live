import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'
export default defineConfig({
  plugins: [
    tailwindcss(),
    {
      name: 'krikbuzz-offline',
      apply: 'build',
      enforce: 'post',
      generateBundle(_, bundle) {
        const local = (file: string) => readFileSync(new URL(file, import.meta.url))
        const source = local('./sw.js').toString()
        const files = readdirSync(new URL('./public/', import.meta.url)).filter((f) =>
          /\.(png|svg|webmanifest)$/.test(f),
        )
        const assets = Object.keys(bundle)
          .filter((f) => f.startsWith('assets/') && !f.endsWith('.map'))
          .sort()
        const shell = JSON.stringify(['/', ...files.concat(assets).map((f) => '/' + f)])
        const version = createHash('sha256')
          .update(source)
          .update(shell)
          .update(local('./index.html'))
        for (const file of files) version.update(local('./public/' + file))
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: source
            .replaceAll('__SHELL__', shell)
            .replaceAll('__VERSION__', JSON.stringify(version.digest('hex').slice(0, 20))),
        })
      },
    },
  ],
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
