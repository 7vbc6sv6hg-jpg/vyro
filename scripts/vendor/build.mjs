// Bygger src/vendor/fitimport.js. Kræver: npm i --no-save esbuild @garmin/fitsdk@21.223.0 fflate@0.8.4 (i NODE_PATH-mappen)
import { createRequire } from 'node:module';
const modules = process.env.VENDOR_MODULES || new URL('../../node_modules', import.meta.url).pathname;
const { build } = createRequire(modules + '/')('esbuild');
await build({ entryPoints: [new URL('./fitimport.src.js', import.meta.url).pathname], bundle: true, format: 'esm', minify: true, target: 'es2020',
  nodePaths: [modules], outfile: new URL('../../src/vendor/fitimport.js', import.meta.url).pathname, legalComments: 'eof' });
console.log('src/vendor/fitimport.js bygget');
