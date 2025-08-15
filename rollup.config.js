import { nodeResolve } from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import terser from '@rollup/plugin-terser';

export default [
  // CommonJS build
  {
    input: 'src/index.js',
    output: {
      file: 'dist/index.js',
      format: 'cjs',
      sourcemap: true,
    },
    plugins: [nodeResolve(), commonjs(), terser()],
    external: ['dns', 'crypto', 'dns2'],
  },

  // ESM build
  {
    input: 'src/index.js',
    output: {
      file: 'dist/index.mjs',
      format: 'esm',
      sourcemap: true,
    },
    plugins: [nodeResolve(), commonjs(), terser()],
    external: ['dns', 'crypto', 'dns2'],
  },
];
