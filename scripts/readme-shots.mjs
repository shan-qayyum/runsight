// Takes the README screenshots from a real VS Code window with the packaged extension installed.
// Usage: node scripts/readme-shots.mjs <vsix>   (writes media/readme/*.png; throwaway profile in .vscode-test)
import { createRequire } from 'node:module';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const require = createRequire('C:/Users/hp/career-ops/package.json');
const { _electron } = require('playwright');

const ROOT = 'C:\\Users\\hp\\runsight';
const BASE = join(ROOT, '.vscode-test', 'readme');
const EXT = join(BASE, 'ext');
const DATA = join(BASE, 'data');
const WS = join(BASE, 'ws');
const OUT = join(ROOT, 'media', 'readme');
const CODE = 'C:\\Users\\hp\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe';
const CLI = 'C:\\Users\\hp\\AppData\\Local\\Programs\\Microsoft VS Code\\bin\\code.cmd';
const PY = 'C:\\Users\\hp\\AppData\\Local\\Programs\\Python\\Python312\\python.exe';
const vsix = process.argv[2];
if (!vsix) throw new Error('usage: node scripts/readme-shots.mjs <vsix>');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

rmSync(BASE, { recursive: true, force: true });
for (const d of [EXT, join(DATA, 'User'), join(WS, '.vscode'), OUT]) mkdirSync(d, { recursive: true });
cpSync('C:\\Users\\hp\\adhd-flow\\.vscode-test\\vz\\ext', EXT, { recursive: true });
execFileSync('cmd.exe', ['/c', CLI, '--extensions-dir', EXT, '--user-data-dir', DATA, '--install-extension', vsix], { stdio: 'ignore' });
for (const f of ['stress.py', 'sample.py']) cpSync(join(ROOT, 'test-workspace', f), join(WS, f));
writeFileSync(join(DATA, 'User', 'settings.json'), JSON.stringify({
  'workbench.startupEditor': 'none', 'security.workspace.trust.enabled': false, 'update.mode': 'none',
  'extensions.autoUpdate': false, 'telemetry.telemetryLevel': 'off', 'window.restoreWindows': 'none',
  'editor.minimap.enabled': false, 'git.enabled': false, 'window.dialogStyle': 'custom',
  'chat.commandCenter.enabled': false, 'workbench.secondarySideBar.defaultVisibility': 'hidden',
  'python.languageServer': 'None', 'python.defaultInterpreterPath': PY, 'workbench.activityBar.location': 'hidden',
  'editor.fontSize': 14, 'breadcrumbs.enabled': false,
}, null, 2));

const app = await _electron.launch({ executablePath: CODE, args: [`--user-data-dir=${DATA}`, `--extensions-dir=${EXT}`, '--disable-workspace-trust', '--skip-welcome', '--skip-release-notes', '--new-window', WS], timeout: 90000 });
const page = await app.firstWindow();
await page.setViewportSize({ width: 1440, height: 860 }).catch(() => {});
await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
await sleep(4000);
const skip = page.getByText('Continue without Signing In');
if (await skip.count()) { await skip.first().click(); await sleep(1000); }
await page.keyboard.press('Escape');

async function openFile(name) {
  await page.keyboard.press('Control+P');
  await page.keyboard.type(name, { delay: 20 });
  await sleep(800);
  await page.locator('.quick-input-list .monaco-list-row').filter({ hasText: name }).first().click();
  await page.locator(`.tab.active[aria-label^="${name}"]`).first().waitFor({ timeout: 10000 });
}

async function pictureFrame() {
  for (let t = 0; t < 120; t += 1) {
    for (const f of page.frames()) {
      try { if (await f.locator('text=/Step \\d+ of \\d+/').count()) return f; } catch { /* detached */ }
    }
    await sleep(500);
  }
  throw new Error('no Runsight picture appeared');
}

// 1. The hero: stress.py paused 41 calls deep.
await openFile('stress.py');
const marker = readFileSync(join(WS, 'stress.py'), 'utf8').split(/\r?\n/).findIndex((l) => l.includes('STRESS_BREAKPOINT')) + 1;
await page.locator('.monaco-editor .view-lines').first().click();
await page.keyboard.press('Control+G');
await page.keyboard.type(String(marker));
await page.keyboard.press('Enter');
await page.keyboard.press('F9');
await sleep(400);
await page.keyboard.press('Control+Shift+P');
await page.keyboard.type('Runsight: Draw This File', { delay: 15 });
await sleep(800);
await page.locator('.quick-input-list .monaco-list-row').filter({ hasText: 'Draw This File' }).first().click();
await pictureFrame();
await sleep(3000);
await page.keyboard.press('Control+J'); // hide the bottom panel for a clean shot
await page.mouse.move(700, 845); // park the pointer on the status bar so no tooltip shows
await sleep(1200);
await page.screenshot({ path: join(OUT, 'stress.png') });
console.log('wrote', join(OUT, 'stress.png'));

await app.close().catch(() => {});
