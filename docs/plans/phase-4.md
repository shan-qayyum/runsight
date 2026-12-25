# Runsight phase 4 plan — fix what the head-to-head exposed

Written 2026-12-25. Evidence: `research/10-head-to-head-2026-12-25.md`. Phase 1–3 plans stay binding except where this plan changes them. Contract `src/core/types.ts` is unchanged.

Why this and nothing else: Runsight was the only tool of five that drew a big program, a two-file program and a long run. It lost on two things a newcomer meets in the first minute: **starting it** (rivals: one click; Runsight: breakpoint + F5 + launch config) and **JavaScript noise** (4 of 9 boxes in `sample.js` were Node's module wrapper). Phase 4 fixes exactly those two, then prepares the listing.

## Task J — no module-wrapper noise in JavaScript pictures

Files: `src/capture/filters.ts`, `src/capture/filters.test.ts`, `src/capture/capture.ts`, `src/capture/capture.test.ts`, `src/capture/fixtures/**`, and any other `*.test.ts` that names JS frames (update expectations only where the frame name or wrapper rows change; never delete an assertion that still holds).

Observed today (js-debug, Node 26, CommonJS file): the top-level frame is named `<anonymous>` and its locals include `__dirname`, `__filename`, `exports`, `module`, `this` (= `module.exports`, shown as an empty object), so the picture draws `Module`, `module.paths`, `module.children` and `Symbol(kFormat)` rows. Function frames are named `global.total`.

- `filters.ts`: add `isCommonJsWrapper(vars: Variable[]): boolean` — true only when the frame's variables include **all four** of `exports`, `module`, `__filename`, `__dirname`. Add `hideCommonJsWrapper(vars)` that, when the wrapper is detected, drops exactly `exports`, `module`, `require`, `__filename`, `__dirname`, and `this`. When not detected, returns the list unchanged (a user's own variable called `module` in an ordinary function stays drawn).
- `capture.ts`: apply it to each frame's collected locals before probing. When the wrapper was detected, the frame's display name becomes `<module>` (matching Python), whatever js-debug called it.
- Frame names: strip a leading `global.` (js-debug's prefix for plain functions) so `global.total` shows as `total`. Nothing else is renamed (`Customer.addOrder` stays).
- ES modules have no wrapper; they must be unaffected (test with a fixture whose top frame has no `module`/`exports`).
- Tests first: wrapper detected and removed; partial set (e.g. only `module`) untouched; `this` kept in non-wrapper frames; `global.` stripped; `Customer.addOrder` kept; a capture test on a Node fixture showing the module frame named `<module>` with only user variables and no `Module`/`Array` objects from `module.paths`.
- Run `npm run check` (unit tests, typecheck, build). Do **not** run `npm run test:integration` (Task K uses the VS Code test profile at the same time); it runs after both are merged.

## Task K — one click to start: "Runsight: Draw This File"

Files: `package.json` (contributes only), new `src/adapter/start.ts`, `src/adapter/start.test.ts` (pure parts, vitest), `src/adapter/controller.ts` (register the command only), `src/test/integration/debug.test.ts` (new tests appended), `test-workspace/**` only if a new sample is needed.

Behaviour of command `runsight.drawFile` (title "Draw This File", category "Runsight", icon `$(eye)`):
1. Uses the active text editor. If none, or the document is untitled, or its language is not `python` / `javascript`, show an information message saying which files are supported and stop.
2. Saves the document if it is dirty (like VS Code's own Run Python File).
3. Builds a launch configuration in code (no launch.json needed), as a pure function `buildLaunchConfig({ languageId, filePath, workspaceFolderPath, hasBreakpointsInFile })` in `start.ts`:
   - Python: `{ type: 'debugpy', request: 'launch', name: 'Runsight: <file name>', program, cwd, console: 'internalConsole', justMyCode: true, stopOnEntry }`.
   - JavaScript: `{ type: 'node', request: 'launch', name: 'Runsight: <file name>', program, cwd, console: 'internalConsole', skipFiles: ['<node_internals>/**'], stopOnEntry }`.
   - `cwd` = the workspace folder containing the file, else the file's directory.
   - `stopOnEntry` = `true` when the file has no enabled source breakpoints, so the picture appears at the first line; `false` when it has some, so the program runs to them.
4. For Python, if `vscode.extensions.getExtension('ms-python.debugpy')` is undefined, show a warning: "Runsight needs Microsoft's Python Debugger extension to run Python files." with a button "Show Extension" that runs `workbench.extensions.search` with `ms-python.debugpy`. Never install anything automatically.
5. Starts with `vscode.debug.startDebugging(folderOrUndefined, config)`; if it returns false, show an error message. The panel opens through the existing first-pause logic; also call the existing open-panel path immediately so the user sees "Reading your program…" right away.
6. `package.json`: the command; `menus.editor/title` entry with `"when": "resourceLangId == python || resourceLangId == javascript"`, `"group": "navigation"`; `menus.commandPalette` entry with the same `when`. Do not change `activationEvents` beyond what VS Code needs for a contributed command.
- Tests first: unit tests for `buildLaunchConfig` (both languages, cwd fallback, stopOnEntry both ways, name). Integration tests (append to `debug.test.ts`): run the command on `test-workspace/sample.py` and `sample.js` with no breakpoints → a snapshot arrives whose innermost frame is the file's top level at its first executable line (Python `<module>` line 1; JS: the first statement line — read it from the file, do not hard-code a guess), then stop the session. Then with a breakpoint on `sample.py` line 16 → the snapshot's innermost frame is `total` at line 16.
- Run `npm run check`, then `npm run test:integration` (you own the VS Code test profile during this task). Report the exact output.

## Task L — listing and README

- `README.md` for the Marketplace: what it is in one line, a screenshot of a real-sized program, one-click usage, when to use Runsight vs Python-Tutor-style tools (honest, from research/10), limits, privacy (nothing leaves the machine; the JS identity probe), requirements.
- `CHANGELOG.md`, an icon (128×128 PNG, drawn by us), `categories`, `keywords`, `galleryBanner`.
- `docs/publishing.md`: exact publishing steps (publisher account, `publisher` id swap, vsix upload).

## Verification

`npm run check`; `npm run test:integration`; real-UI e2e (`runsight-e2e.mjs`, `stress-e2e.mjs`), `restricted-mode-check.mjs`; re-run the head-to-head JS cell and the one-click start in the comparison profile with screenshots.

## Commits

Author: Shan Qayyum. Version 0.4.0, bumped with node (never PowerShell `Set-Content`).
