// Builds everything Vercel needs using the "Build Output API v3":
//   .vercel/output/static/            <- the React site (from `vite build`)
//   .vercel/output/functions/api.func <- the whole Express server bundled into ONE file
// Bundling into one file avoids Vercel's TypeScript/relative-import problems and keeps cold starts small.
import { build } from 'esbuild';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const out = '.vercel/output';
const fn = `${out}/functions/api.func`;

console.log('1/3  Building the website (vite build)…');
execSync('npx vite build', { stdio: 'inherit' });
if (!existsSync('dist/index.html')) throw new Error('vite build did not produce dist/index.html');

rmSync(out, { recursive: true, force: true });
mkdirSync(fn, { recursive: true });

console.log('2/3  Bundling the API server into one file…');
await build({
  entryPoints: ['server/vercelEntry.ts'],
  outfile: `${fn}/index.js`,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  external: ['bufferutil', 'utf-8-validate'], // optional native add-ons of `ws`
  footer: { js: 'module.exports = module.exports.default || module.exports;' },
  logLevel: 'info',
});
writeFileSync(`${fn}/package.json`, JSON.stringify({ type: 'commonjs' }));
writeFileSync(
  `${fn}/.vc-config.json`,
  JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.js', launcherType: 'Nodejs', maxDuration: 60 }, null, 2)
);

console.log('3/3  Writing static files and routes…');
cpSync('dist', `${out}/static`, { recursive: true });
writeFileSync(
  `${out}/config.json`,
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: '/api/(.*)', dest: '/api' },
        { handle: 'filesystem' },
        { src: '/(.*)', dest: '/index.html' },
      ],
    },
    null,
    2
  )
);
console.log('Done: .vercel/output is ready.');
