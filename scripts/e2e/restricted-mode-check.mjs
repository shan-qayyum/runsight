// Proves extensions start in an untrusted folder (VS Code Restricted Mode).
// Without `capabilities.untrustedWorkspaces`, VS Code silently disables an extension there.
// Throwaway profile; your own VS Code is not touched.
// Usage: node scripts/e2e/restricted-mode-check.mjs <vsix> [<vsix> ...]   (each "<publisher>.<name>" must start)
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire('C:/Users/hp/career-ops/package.json');
const { _electron } = require('playwright');
const CODE = 'C:\\Users\\hp\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe';
const CLI = 'C:\\Users\\hp\\AppData\\Local\\Programs\\Microsoft VS Code\\bin\\code.cmd';
const BASE = 'C:\\Users\\hp\\runsight\\.vscode-test\\restricted';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const vsixes = process.argv.slice(2);
if (vsixes.length === 0) {
  console.error('Pass at least one .vsix');
  process.exit(2);
}

rmSync(BASE, { recursive: true, force: true });
const data = join(BASE, 'data');
const ext = join(BASE, 'ext');
const ws = join(BASE, 'untrusted-folder');
for (const d of [join(data, 'User'), ext, ws]) mkdirSync(d, { recursive: true });
writeFileSync(join(ws, 'main.js'), 'const x = 1;\n');
writeFileSync(join(data, 'User', 'settings.json'), JSON.stringify({
  'security.workspace.trust.enabled': true,
  'security.workspace.trust.startupPrompt': 'never',
  'workbench.startupEditor': 'none',
  'update.mode': 'none',
  'telemetry.telemetryLevel': 'off',
}));
const ids = [];
for (const v of vsixes) {
  const out = execFileSync('cmd.exe', ['/c', CLI, '--extensions-dir', ext, '--user-data-dir', data, '--install-extension', v], { encoding: 'utf8' });
  if (!/successfully installed/i.test(out)) throw new Error(`install failed for ${v}: ${out}`);
}
for (const line of execFileSync('cmd.exe', ['/c', CLI, '--extensions-dir', ext, '--user-data-dir', data, '--list-extensions'], { encoding: 'utf8' }).split(/\r?\n/)) {
  if (line.trim()) ids.push(line.trim());
}

const app = await _electron.launch({ executablePath: CODE, args: [`--user-data-dir=${data}`, `--extensions-dir=${ext}`, '--skip-welcome', '--skip-release-notes', '--new-window', ws], timeout: 90000 });
const page = await app.firstWindow();
await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
const restricted = await page.locator('text=/Restricted Mode/').first().waitFor({ timeout: 20000 }).then(() => true, () => false);

// Wait for the extension host log to mention every extension (or give up after 45 s).
const logFile = () => {
  const logs = join(data, 'logs');
  if (!existsSync(logs)) return null;
  const dirs = readdirSync(logs).map((d) => join(logs, d)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  for (const d of dirs) for (const w of readdirSync(d).filter((x) => x.startsWith('window'))) {
    const f = join(d, w, 'exthost', 'exthost.log');
    if (existsSync(f)) return f;
  }
  return null;
};
const activated = (text, id) => text.toLowerCase().includes(`_doactivateextension ${id.toLowerCase()}`);
let text = '';
for (let t = 0; t < 45; t += 1) {
  const f = logFile();
  text = f ? readFileSync(f, 'utf8') : '';
  if (ids.every((id) => activated(text, id))) break;
  await sleep(1000);
}
await app.close().catch(() => {});

console.log(`Restricted Mode banner shown: ${restricted}`);
let ok = restricted;
if (!restricted) console.log('FAIL  the folder did not open in Restricted Mode, so this run proves nothing');
for (const id of ids) {
  const yes = activated(text, id);
  ok = ok && yes;
  console.log(`${yes ? 'PASS' : 'FAIL'}  ${id} ${yes ? 'activated' : 'did NOT activate'} in an untrusted folder`);
}
process.exit(ok ? 0 : 1);
