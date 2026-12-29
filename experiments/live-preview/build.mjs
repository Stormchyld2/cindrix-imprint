import esbuild from 'esbuild';
import sveltePlugin from 'esbuild-svelte';
const common = { bundle: true, format: 'iife', logLevel: 'error', sourcemap: false };
await esbuild.build({ ...common, entryPoints: ['src/main.ts'], outfile: 'public/app.js', plugins: [sveltePlugin({ compilerOptions: { css: 'injected' } })], conditions: ['svelte', 'browser'] });
await esbuild.build({ ...common, entryPoints: ['src/frame-paged.ts'], outfile: 'public/frame-paged.js' });
await esbuild.build({ ...common, entryPoints: ['src/frame-vv.ts'], outfile: 'public/frame-vv.js' });
console.log('built');
