import { defineConfig } from 'tsup';

// dist/ is cleared by the build script, so both configs can run in parallel without `clean`.
export default defineConfig([
  {
    entry: ['src/index.ts'],
    format: ['esm', 'cjs'],
    dts: true,
    minify: true,
    target: 'es2020',
    // Let CommonJS users call require('qrmake')('text') directly.
    footer: ({ format }) =>
      format === 'cjs' ? { js: 'var __d=module.exports.default;for(var __k in module.exports)if(!(__k in __d))__d[__k]=module.exports[__k];__d.default=__d;module.exports=__d;' } : {},
  },
  {
    // The `qrmake` command. ESM only; bundles its own copy of the library code.
    entry: ['src/cli.ts'],
    format: ['esm'],
    dts: false,
    minify: true,
    target: 'node20',
    banner: { js: '#!/usr/bin/env node' },
  },
]);
