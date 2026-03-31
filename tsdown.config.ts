import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: [
    './src/index.ts',
    './src/client/index.ts',
    './src/server/index.ts',
    './src/facilitator/index.ts',
  ],
  format: ['esm'],
  outDir: 'dist',
  clean: true,
  dts: true,
  sourcemap: true,
  minify: false,
  splitting: true,
  treeshake: true,
});
