// Real-code sweep: eight ordinary programs (test-workspace/sweep) drawn through the eye button in a real
// VS Code window, with checks for every kind of noise or lie found on 2026-12-25. Throwaway profile.
// Usage: node scripts/e2e/sweep-e2e.mjs <vsix>   (screenshots of each picture in .vscode-test/sweep-e2e/shots)
import { createRequire } from 'node:module';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const require = createRequire('C:/Users/hp/career-ops/package.json');
const { _electron } = require('playwright');

const ROOT = 'C:\\Users\\hp\\runsight';
const BASE = join(ROOT, '.vscode-test', 'sweep-e2e');
const EXT = join(BASE, 'ext');
const DATA = join(BASE, 'data');
const WS = join(BASE, 'ws');
const SHOTS = join(BASE, 'shots');
const CODE = 'C:\\Users\\hp\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe';
const CLI = 'C:\\Users\\hp\\AppData\\Local\\Programs\\Microsoft VS Code\\bin\\code.cmd';
const PY = 'C:\\Users\\hp\\AppData\\Local\\Programs\\Python\\Python312\\python.exe';
const vsix = process.argv[2];
if (!vsix) throw new Error('usage: node scripts/e2e/sweep-e2e.mjs <vsix>');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

rmSync(BASE, { recursive: true, force: true });
for (const d of [EXT, join(DATA, 'User'), WS, SHOTS]) mkdirSync(d, { recursive: true });
cpSync('C:\\Users\\hp\\adhd-flow\\.vscode-test\\vz\\ext', EXT, { recursive: true });
execFileSync('cmd.exe', ['/c', CLI, '--extensions-dir', EXT, '--user-data-dir', DATA, '--install-extension', vsix], { stdio: 'ignore' });
cpSync(join(ROOT, 'test-workspace', 'sweep'), WS, { recursive: true });
writeFileSync(join(DATA, 'User', 'settings.json'), JSON.stringify({
  'workbench.startupEditor': 'none', 'security.workspace.trust.enabled': false, 'update.mode': 'none',
  'extensions.autoUpdate': false, 'telemetry.telemetryLevel': 'off', 'window.restoreWindows': 'none',
  'editor.minimap.enabled': false, 'git.enabled': false, 'window.dialogStyle': 'custom',
  'chat.commandCenter.enabled': false, 'workbench.secondarySideBar.defaultVisibility': 'hidden',
  'python.languageServer': 'None', 'python.defaultInterpreterPath': PY,
}, null, 2));

// Noise that must never be drawn in any program (each was seen in a real picture before it was fixed).
const NEVER = [
  [/gi_code|gi_frame|co_argcount|co_flags|f_locals/, 'CPython generator/code/frame internals'],
  [/__dirname|__filename|Symbol\(k/, "Node's module wrapper"],
  [/\bglobal\.\w/, "js-debug's global. prefix"],
  [/\b\d{12,}\b/, 'an internal id number used as a row name'],
];

// Per program: the extra checks on the panel text.
const PROGRAMS = {
  'bank.py': [[(t) => /Account #\d/.test(t) && /'bo has only 20'/.test(t), 'accounts and the failed withdrawal are drawn']],
  'bfs.py': [[(t) => t.includes('•'), 'set members are shown as •']],
  'mergesort.py': [[(t) => (t.match(/merge_sort line/g) ?? []).length >= 3, 'three merge_sort calls are drawn']],
  'records.py': [[(t) => /Order #\d/.test(t) && /paid True/.test(t), 'the dataclass is drawn with its fields']],
  'gen.py': [
    [(t) => (t.match(/<function <lambda>>/g) ?? []).length >= 3, 'the three lambdas in a list are drawn, not dropped'],
    [(t) => !/generator #\d/.test(t), 'a generator is a text row, not a box'],
  ],
  'crash.py': [[(t) => /Stopped on an error:.*ZeroDivisionError/.test(t), 'the error is named at the crash']],
  'shop.js': [
    [(t) => !/key\s+'pen'\s+value/.test(t), 'Map entries are rows, not {key, value} boxes'],
    [(t) => /'pen'/.test(t) && /'sale'/.test(t), 'Map keys and Set values are shown'],
  ],
  'closures.js': [[(t) => /load line \d+/.test(t), 'the async function is drawn']],
  'orders.ts': [[(t) => /addItem line \d+/.test(t) && /<module> line \d+/.test(t) && /'pen'/.test(t), 'a TypeScript file is drawn through the eye button']],
  'handlers.py': [[(t) => (t.match(/<function on_save>/g) ?? []).length >= 2 && (t.match(/<function on_close>/g) ?? []).length >= 2 && /'count'/.test(t), 'functions in a dict with int keys and in a list subclass are drawn, not dropped']],
  'registry.js': [[(t) => /'pen'/.test(t) && !/key\s+'pen'\s+value/.test(t), 'a Map subclass shows its entries as rows, not {key, value} boxes']],
  'app.js': [
    [(t) => /handler line \d+/.test(t) && /<module> line \d+/.test(t), "the user's handler and top level are drawn"],
    [(t) => !/\brun line\b/.test(t) && !/'router'/.test(t), "the library's frame and its internals are not drawn"],
  ],
};

const app = await _electron.launch({ executablePath: CODE, args: [`--user-data-dir=${DATA}`, `--extensions-dir=${EXT}`, '--disable-workspace-trust', '--skip-welcome', '--skip-release-notes', '--new-window', WS], timeout: 90000 });
const page = await app.firstWindow();
await page.setViewportSize({ width: 1600, height: 950 }).catch(() => {});
await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
await sleep(4000);
const skip = page.getByText('Continue without Signing In');
if (await skip.count()) { await skip.first().click(); await sleep(1000); }
await page.keyboard.press('Escape');

async function palette(label) {
  await page.keyboard.press('Control+Shift+P');
  await sleep(400);
  await page.keyboard.type(label, { delay: 15 });
  await sleep(800);
  const rows = page.locator('.quick-input-list .monaco-list-row');
  const texts = await rows.allInnerTexts();
  const i = texts.findIndex((t) => t.split('\n')[0].trim().toLowerCase() === label.toLowerCase());
  if (i < 0) { await page.keyboard.press('Escape'); return; }
  await rows.nth(i).click();
}

async function panelText(want, tries = 90) {
  for (let i = 0; i < tries; i += 1) {
    for (const f of page.frames()) {
      try {
        const t = await f.locator('body').innerText({ timeout: 400 });
        if (/^Runsight/.test(t.trim()) && want.test(t)) return { frame: f, text: t };
      } catch { /* detached */ }
    }
    await sleep(500);
  }
  return null;
}

let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) failed += 1; };

for (const [file, checks] of Object.entries(PROGRAMS)) {
  await palette('Debug: Stop'); await sleep(1500);
  await palette('Debug: Remove All Breakpoints'); await sleep(300);
  await palette('View: Close All Editors'); await sleep(800);
  await page.keyboard.press('Control+P');
  await page.keyboard.type(file, { delay: 15 });
  await sleep(900);
  await page.locator('.quick-input-list .monaco-list-row').filter({ hasText: file }).first().click();
  await page.locator(`.tab.active[aria-label^="${file}"]`).first().waitFor({ timeout: 10000 });
  const lines = readFileSync(join(WS, file), 'utf8').split(/\r?\n/);
  const mark = lines.findIndex((l) => l.includes('DRAW_HERE')) + 1;
  if (mark > 0) {
    await page.locator('.monaco-editor .view-lines').first().click();
    await page.keyboard.press('Control+G');
    await page.keyboard.type(String(mark));
    await page.keyboard.press('Enter');
    await page.keyboard.press('F9');
    await sleep(400);
  }
  await page.locator('.editor-actions [aria-label*="Draw This File"]').first().click();
  let got = await panelText(mark > 0 ? new RegExp(`line ${mark}\\b`) : /Step \d+ of \d+/);
  if (got && file === 'crash.py') {
    await page.keyboard.press('F5'); // from the first line on to the uncaught exception
    got = (await panelText(/average line/, 40)) ?? got;
  }
  await sleep(2000);
  const text = got ? (await got.frame.locator('body').innerText().catch(() => got.text)).replace(/\s+/g, ' ') : '';
  await page.mouse.move(700, 940);
  await page.screenshot({ path: join(SHOTS, `${file.replace('.', '-')}.png`), clip: { x: 976, y: 36, width: 622, height: 568 } });
  check(got !== null, `${file}: a picture appears${mark > 0 ? ` at line ${mark}` : ''}`);
  for (const [re, what] of NEVER) check(!re.test(text), `${file}: no ${what}`);
  for (const [fn, what] of checks) check(fn(text), `${file}: ${what}`);
}

await palette('Debug: Stop');
await app.close().catch(() => {});
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
