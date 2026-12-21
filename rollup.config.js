import commonjs from '@rollup/plugin-commonjs';
import terser from '@rollup/plugin-terser';

// The ES module entry (src/index.mjs) and the types are copied by "npm run build".
export default {
  input: 'src/index.js',
  output: {
    file: 'dist/index.js',
    format: 'cjs',
    exports: 'default',
    sourcemap: true,
  },
  plugins: [commonjs(), terser()],
  external: ['dns', 'crypto', 'url'],
};
