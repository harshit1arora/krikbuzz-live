import { build } from 'esbuild'
await build({
  entryPoints: {
    admin: 'apps/server/src/admin.ts',
    server: 'apps/server/src/index.ts',
    worker: 'apps/worker/src/index.ts',
    migrate: 'packages/database/src/migrate.ts',
  },
  platform: 'node',
  format: 'esm',
  packages: 'external',
  bundle: true,
  outdir: 'dist',
  outExtension: { '.js': '.mjs' },
  target: 'node22',
  tsconfig: 'tsconfig.json',
  logLevel: 'info',
})
