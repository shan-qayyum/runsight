// End-to-end: a user debugs sample.py in a real VS Code window with Runsight installed.
// Throwaway profile; Python debugger comes from the short-path test profile (long paths are off on this machine).
// Usage: node scripts/e2e/runsight-e2e.mjs <vsix>
import { createRequire } from 'node:module';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const require = createRequire('C:/Users/hp/career-ops/package.json');
const { _electron } = require('playwright');

const ROOT = 'C:\\Users\\hp\\runsight';
const E2E = join(ROOT, '.vscode-test', 'e2e');
const EXT = join(E2E, 'ext');
const DATA = join(E2E, 'data');
const WS = join(E2E, 'ws');
const SHOTS = join(E2E, 'shots');
const CODE = 'C:\\Users\\hp\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe';
const CLI = 'C:\\Users\\hp\\AppData\\Local\\Programs\\Microsoft VS Code\\bin\\code.cmd';
const PY = 'C:\\Users\\hp\\AppData\\Local\\Programs\\Python\\Python312\\python.exe';
const vsix = process.argv[2];

// Fresh profile: debugpy and friends copied from the short-path profile, then Runsight from the vsix.
rmSync(E2E, { recursive: true, force: true });
for (const d of [EXT, join(DATA, 'User'), join(WS, '.vscode'), SHOTS]) mkdirSync(d, { recursive: true });
cpSync('C:\\Users\\hp\\adhd-flow\\.vscode-test\\vz\\ext', EXT, { recursive: true });
execFileSync('cmd.exe', ['/c', CLI, '--extensions-dir', EXT, '--user-data-dir', DATA, '--install-extension', vsix], { stdio: 'ignore' });
cpSync(join(ROOT, 'test-workspace', 'sample.py'), join(WS, 'sample.py'));
writeFileSync(join(WS, '.vscode', 'launch.json'), JSON.stringify({ version: '0.2.0', configurations: [{ name: 'Run sample', type: 'debugpy', request: 'launch', program: '${workspaceFolder}/sample.py', python: PY, console: 'internalConsole', justMyCode: true }] }, null, 2));
writeFileSync(join(DATA, 'User', 'settings.json'), JSON.stringify({
  'workbench.startupEditor': 'none', 'security.workspace.trust.enabled': false, 'update.mode': 'none',
  'extensions.autoUpdate': false, 'telemetry.telemetryLevel': 'off', 'window.restoreWindows': 'none',
  'workbench.tips.enabled': false, 'editor.minimap.enabled': false, 'git.enabled': false,
  'window.dialogStyle': 'custom', 'chat.commandCenter.enabled': false,
  'workbench.secondarySideBar.defaultVisibility': 'hidden', 'python.languageServer': 'None',
}, null, 2));

const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let shotNo = 0;
const shot = async (page, name) => { shotNo += 1; await page.screenshot({ path: join(SHOTS, `${String(shotNo).padStart(2, '0')}-${name}.png`) }); };
const step = async (name, fn) => {
  try { const d = await fn(); results.push({ name, ok: true }); console.log(`PASS  ${name}${d ? ` — ${d}` : ''}`); }
  catch (e) { results.push({ name, ok: false }); console.log(`FAIL  ${name} — ${String(e?.message ?? e).split('\n')[0]}`); await shot(page, 'FAIL').catch(() => {}); }
};
const expect = (c, m) => { if (!c) throw new Error(m); };

const app = await _electron.launch({ executablePath: CODE, args: [`--user-data-dir=${DATA}`, `--extensions-dir=${EXT}`, '--disable-workspace-trust', '--skip-welcome', '--skip-release-notes', '--new-window', WS], timeout: 90000 });
const page = await app.firstWindow();
await page.setViewportSize({ width: 1500, height: 900 }).catch(() => {});
await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
await sleep(4000);
// A fresh profile may still show the first-run sign-in screen; dismiss it like a user would.
const skipSignIn = page.getByText('Continue without Signing In');
if (await skipSignIn.count()) { await skipSignIn.first().click(); await sleep(1500); }

// The panel's content lives in nested webview iframes; find the frame that has Runsight's root.
const panelFrame = async (timeout = 20000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    for (const f of page.frames()) {
      try { if (await f.locator('text=/Step \\d+ of \\d+/').count()) return f; } catch { /* detached */ }
    }
    await sleep(300);
  }
  throw new Error('Runsight panel content not found');
};
const panelText = async () => (await (await panelFrame()).locator('body').innerText()).replace(/\s+/g, ' ');

await step('1. Open sample.py and set a breakpoint on line 17 (F9)', async () => {
  await page.keyboard.press('Escape'); // close any first-run popup (e.g. "Updates Disabled")
  await page.keyboard.press('Control+P');
  await page.keyboard.type('sample.py', { delay: 20 });
  await sleep(800);
  await page.locator('.quick-input-list .monaco-list-row').filter({ hasText: 'sample.py' }).first().click();
  await page.locator('.tab.active:has-text("sample.py")').waitFor({ timeout: 10000 });
  await page.locator('.monaco-editor .view-lines').first().click(); // put keyboard focus in the editor
  await page.keyboard.press('Control+G');
  await page.keyboard.type('17');
  await page.keyboard.press('Enter');
  await sleep(300);
  await page.keyboard.press('F9');
  await sleep(600);
  const bp = await page.locator('.codicon-debug-breakpoint').count();
  expect(bp >= 1, 'no breakpoint glyph shown');
  return `${bp} breakpoint glyph(s)`;
});

await step('2. F5 starts debugging; Runsight opens beside the editor on the first pause', async () => {
  await page.keyboard.press('F5');
  const f = await panelFrame(60000);
  await sleep(1500);
  const text = await panelText();
  await shot(page, 'first-pause');
  expect(/total/.test(text), `panel text: ${text.slice(0, 160)}`);
  void f;
  return text.slice(0, 140);
});

await step('3. Two more F5 presses go deeper into the recursion: 3 total() frames drawn', async () => {
  for (let k = 0; k < 2; k += 1) { await page.keyboard.press('F5'); await sleep(2500); }
  const text = await panelText();
  await shot(page, 'deep-recursion');
  const totals = (text.match(/total/g) ?? []).length;
  expect(totals >= 3, `only ${totals} "total" labels: ${text.slice(0, 200)}`);
  expect(/2 names/.test(text), 'no "2 names" tag for the shared list');
  expect(!/len\(\)|\(return\)/.test(text), 'noise rows visible');
  return `${totals} "total" labels; "2 names" shown; ${text.match(/Step \d+ of \d+/)?.[0]}`;
});

await step('4. Back button rewinds one step; Live returns', async () => {
  const f = await panelFrame();
  const before = (await panelText()).match(/Step (\d+) of (\d+)/);
  await f.getByRole('button', { name: /Back/ }).click();
  await sleep(900);
  const mid = (await panelText()).match(/Step (\d+) of (\d+)/);
  await shot(page, 'rewound');
  await f.getByRole('button', { name: /Live/ }).click();
  await sleep(900);
  const after = (await panelText()).match(/Step (\d+) of (\d+)/);
  expect(before && mid && Number(mid[1]) === Number(before[1]) - 1, `back went ${before?.[0]} -> ${mid?.[0]}`);
  expect(after && after[1] === before[1], `live went to ${after?.[0]}`);
  return `${before[0]} -> ${mid[0]} -> ${after[0]}`;
});

await step('5. Clicking a frame jumps the editor to its line', async () => {
  const f = await panelFrame();
  // The outermost frame is <module>, paused at line 26 (result = total(head)); the editor sits on 17 before the click.
  const moduleFrame = f.locator('.frame').filter({ hasText: '<module>' }).first();
  await moduleFrame.click();
  await sleep(1500);
  const ln = (await page.locator('.statusbar-item:has-text("Ln ")').first().textContent())?.trim() ?? '';
  expect(/Ln 26\b/.test(ln), `expected the editor on line 26, status bar says "${ln}"`);
  return `status bar after clicking <module>: ${ln}`;
});

await step('6. Stopping the session keeps the picture browsable', async () => {
  await page.keyboard.press('Shift+F5');
  await sleep(2500);
  const text = await panelText().catch(() => '');
  await shot(page, 'ended');
  expect(/Step \d+ of \d+/.test(text), `after stop: ${text.slice(0, 160)}`);
  return text.match(/Step \d+ of \d+/)?.[0];
});

await app.close().catch(() => {});
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
