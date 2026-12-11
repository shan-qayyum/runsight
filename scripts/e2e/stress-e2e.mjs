// Real-UI check on a real-sized program: debug stress.py 41 calls deep and confirm the panel stays readable
// and honest (module data visible, hidden calls marked, long lists capped, cut stated). Throwaway profile.
// Usage: node scripts/e2e/stress-e2e.mjs <vsix>
import { createRequire } from 'node:module';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const require = createRequire('C:/Users/hp/career-ops/package.json');
const { _electron } = require('playwright');

const ROOT = 'C:\\Users\\hp\\runsight';
const E2E = join(ROOT, '.vscode-test', 'stress-e2e');
const EXT = join(E2E, 'ext');
const DATA = join(E2E, 'data');
const WS = join(E2E, 'ws');
const SHOTS = join(E2E, 'shots');
const CODE = 'C:\\Users\\hp\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe';
const CLI = 'C:\\Users\\hp\\AppData\\Local\\Programs\\Microsoft VS Code\\bin\\code.cmd';
const PY = 'C:\\Users\\hp\\AppData\\Local\\Programs\\Python\\Python312\\python.exe';
const vsix = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

rmSync(E2E, { recursive: true, force: true });
for (const d of [EXT, join(DATA, 'User'), join(WS, '.vscode'), SHOTS]) mkdirSync(d, { recursive: true });
cpSync('C:\\Users\\hp\\adhd-flow\\.vscode-test\\vz\\ext', EXT, { recursive: true });
execFileSync('cmd.exe', ['/c', CLI, '--extensions-dir', EXT, '--user-data-dir', DATA, '--install-extension', vsix], { stdio: 'ignore' });
cpSync(join(ROOT, 'test-workspace', 'stress.py'), join(WS, 'stress.py'));
const marker = readFileSync(join(WS, 'stress.py'), 'utf8').split(/\r?\n/).findIndex((l) => l.includes('STRESS_BREAKPOINT')) + 1;
writeFileSync(join(WS, '.vscode', 'launch.json'), JSON.stringify({ version: '0.2.0', configurations: [{ name: 'Run stress', type: 'debugpy', request: 'launch', program: '${workspaceFolder}/stress.py', python: PY, console: 'internalConsole', justMyCode: true }] }, null, 2));
writeFileSync(join(DATA, 'User', 'settings.json'), JSON.stringify({
  'workbench.startupEditor': 'none', 'security.workspace.trust.enabled': false, 'update.mode': 'none',
  'extensions.autoUpdate': false, 'telemetry.telemetryLevel': 'off', 'window.restoreWindows': 'none',
  'editor.minimap.enabled': false, 'git.enabled': false, 'window.dialogStyle': 'custom',
  'chat.commandCenter.enabled': false, 'workbench.secondarySideBar.defaultVisibility': 'hidden', 'python.languageServer': 'None',
}, null, 2));

const app = await _electron.launch({ executablePath: CODE, args: [`--user-data-dir=${DATA}`, `--extensions-dir=${EXT}`, '--disable-workspace-trust', '--skip-welcome', '--skip-release-notes', '--new-window', WS], timeout: 90000 });
const page = await app.firstWindow();
await page.setViewportSize({ width: 1600, height: 950 }).catch(() => {});
await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
await sleep(4000);
const skip = page.getByText('Continue without Signing In');
if (await skip.count()) { await skip.first().click(); await sleep(1000); }
await page.keyboard.press('Escape');

let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) failed += 1; };

await page.keyboard.press('Control+P');
await page.keyboard.type('stress.py', { delay: 20 });
await sleep(800);
await page.locator('.quick-input-list .monaco-list-row').filter({ hasText: 'stress.py' }).first().click();
await page.locator('.tab.active:has-text("stress.py")').waitFor({ timeout: 10000 });
await page.locator('.monaco-editor .view-lines').first().click();
await page.keyboard.press('Control+G');
await page.keyboard.type(String(marker));
await page.keyboard.press('Enter');
await page.keyboard.press('F9');
await sleep(500);
await page.keyboard.press('F5');

// Find the Runsight panel frame and wait for a picture.
let frame = null;
for (let t = 0; t < 120 && !frame; t += 1) {
  for (const f of page.frames()) {
    try { if (await f.locator('text=/Step \\d+ of \\d+/').count()) { frame = f; break; } } catch { /* detached */ }
  }
  if (!frame) await sleep(500);
}
check(frame !== null, 'Runsight panel shows a picture at the 41-deep pause');
if (frame) {
  await sleep(2500);
  const text = (await frame.locator('body').innerText()).replace(/\s+/g, ' ');
  await page.screenshot({ path: join(SHOTS, 'stress-deep.png') });
  check(/more calls? of depth\(\)/.test(text), `hidden calls marked ("${text.match(/… ?\d+ more calls?[^.]*?\)/)?.[0] ?? 'not found'}")`);
  check(/<module>/.test(text) && /customers/.test(text), 'module frame with customers visible');
  check(/… ?\d+ more/.test(text), 'long objects capped with "… N more"');
  const note = await frame.locator('footer').innerText().catch(() => '');
  check(/Showing \d+ of \d+ calls/.test(note), `footer states the cut: "${note.trim()}"`);
  check(!/\bconsole\b|WebAssembly|builtins/.test(text), 'no runtime internals drawn');
}
await app.close().catch(() => {});
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
