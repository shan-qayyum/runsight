// Fails if the packaged extension would be missing a file it loads at runtime.
// Guards against .vscodeignore dropping a bundle (it once dropped dist/webview.js, leaving the panel blank).
import { execSync } from 'node:child_process';

const REQUIRED = ['package.json', 'dist/extension.js', 'dist/webview.js', 'media/icon.png', 'LICENSE'];
// A fixed command string (no user input), run through the shell so npx resolves on Windows.
const out = execSync('npx vsce ls --no-dependencies', { encoding: 'utf8' });
const files = new Set(out.split(/\r?\n/).map((l) => l.trim().replace(/\\/g, '/')).filter(Boolean));
const missing = REQUIRED.filter((f) => !files.has(f));
if (missing.length > 0) {
  console.error(`Package is missing: ${missing.join(', ')}\nPackaged files:\n${[...files].join('\n')}`);
  process.exit(1);
}
console.log(`Package contains all runtime files (${REQUIRED.join(', ')}); ${files.size} files total.`);
