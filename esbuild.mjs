import { build } from 'esbuild';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const withTests = process.argv.includes('--tests');

const node = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  external: ['vscode'],
  sourcemap: true,
  logLevel: 'info',
};

// Extension host code.
await build({ ...node, entryPoints: ['src/extension.ts'], outfile: 'dist/extension.js' });

// Webview script: runs in the browser sandbox of the panel, no Node, no vscode module.
await build({
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  sourcemap: true,
  logLevel: 'info',
  entryPoints: ['src/webview/main.ts'],
  outfile: 'dist/webview.js',
});

if (withTests) {
  const dir = 'src/test/integration';
  const entries = existsSync(dir)
    ? readdirSync(dir).filter((f) => f.endsWith('.test.ts')).map((f) => join(dir, f))
    : [];
  if (entries.length === 0) {
    console.error(`No integration tests found in ${dir}`);
    process.exit(1);
  }
  await build({ ...node, entryPoints: entries, outdir: 'out/test', external: ['vscode', 'mocha'] });
}
