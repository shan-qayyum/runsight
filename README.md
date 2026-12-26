# Runsight

**See your real program as a picture while you debug it.** Runsight draws the call stack and the lists, dicts and objects beside your code, with arrows for what points where, and shows what each step changed. Python, JavaScript and TypeScript (Node).

![Runsight drawing a 41-call-deep recursion over 60 customer records, with the hidden calls and cut lists stated](media/readme/stress.png)

## Start in one click

Open a Python, JavaScript or TypeScript file and click the **eye** button at the top right of the editor (or run **Runsight: Draw This File**). Runsight starts the debugger for that file and draws it at the first line; step with **F10** / **F11** and watch the picture change.

Want to start somewhere specific? Put a breakpoint on a line (**F9**) first; Runsight then runs to it. Any debug session you start yourself (F5, launch.json, tests) is drawn too.

## What it shows

- **Calls** on the left, innermost first, each with its line and its variables. Click a call to jump to that line.
- **Objects** on the right. The same object keeps the same box from step to step, so you see it being created, shared by two names, changed and dropped.
- **What changed** on each step is highlighted. **Back** / **Forward** rewind through the pauses you made.
- **Errors** are named: when your program stops on an exception, the panel says what was thrown above the picture of that moment.
- **Honest cuts.** Big programs are trimmed so the picture stays readable, and the picture says what it left out ("… 34 more calls of depth()", "Showing 8 of 42 calls; some lists are cut to 12 items").

## When to use Runsight, and when not

Runsight runs on top of VS Code's own debugger, so it works on code of any size, across files, and after long runs: whatever your debugger can pause, it can draw.

Tools in the Python Tutor style record the whole run first and replay it. That is great for a 20-line exercise, and they let you scrub the whole run from start to end, which Runsight does not. In a side-by-side test on 2026-12-25 (four such extensions, five programs), the three record-and-replay tools stopped at step limits on a program with a 200,000-pass loop, and none of the four drew the deepest point of a program with 60 records and a 41-call recursion in a usable way. Runsight drew both in a few seconds. The full write-up with screenshots: [research/10-head-to-head-2026-12-25.md](https://github.com/shan-qayyum/runsight/blob/main/research/10-head-to-head-2026-12-25.md).

So: for a tiny exercise, use whatever you like. For your own project, unfamiliar code or code an AI wrote for you, use Runsight.

## Requirements

- VS Code 1.140 or newer.
- Python: Microsoft's **Python Debugger** extension (`ms-python.debugpy`). Runsight points you to it if it is missing.
- JavaScript: nothing extra (VS Code's built-in Node debugger). Node must be installed.
- TypeScript (`.ts`): the same debugger, with Node running the file directly. That needs Node 22.18 or newer (on Node 23: 23.6 or newer); Runsight checks before it starts.

## Privacy

Nothing leaves your computer: no account, no network calls, no telemetry. To tell which values are the same object, Runsight asks your paused program for object identities (`id()` in Python; in JavaScript it keeps a `WeakMap` on `globalThis` while you debug). Turn that off with `runsight.identityProbe`; boxes then cannot follow an object between steps.

## Settings

- `runsight.openOnPause` (default `true`): open the picture the first time a session pauses.
- `runsight.identityProbe` (default `true`): see Privacy.
- `runsight.maxObjects` (default `150`, 10–500): most objects drawn per pause; larger programs are cut with a notice.

## Known limits

- Rewind covers the pauses you made, not every line the program ran.
- With no breakpoint of your own in a JavaScript or TypeScript file, **Draw This File** adds a temporary one on the first statement and removes it at the first pause. Adding it turns breakpoints back on if you had deactivated all of them (VS Code does this, and gives extensions no way to read that setting).
- Python, JavaScript and TypeScript on Node only.
- TypeScript is run by Node itself, so syntax Node cannot strip (`enum`, `namespace` with values, parameter properties, decorators) does not run that way, and neither does `.tsx`; `tsconfig.json` is not read. For such code, compile to JavaScript and draw that, or debug with your own launch configuration and source maps (not tested with Runsight yet).
- At "Fit" on a narrow panel the text gets small; use **100%** or widen the panel.
- Only what the debugger exposes can be drawn.
- JavaScript only pauses on an uncaught error if you turn on the Node debugger's exception breakpoints (Run and Debug view → Breakpoints → Uncaught Exceptions); Python pauses on its own.
- In Python, an object's attribute that holds a function or a class (`self.callback = ...`) is not shown: the debugger lists it with the class's methods.

## Develop

- `npm run check`: typecheck, unit tests, build, package check.
- `npm run test:integration`: real Python and Node debug sessions in an installed VS Code (paths in `.vscode-test.mjs`; override the VS Code binary with `RUNSIGHT_VSCODE_PATH`; needs `ms-python.debugpy` in the extensions folder configured there).
- Real-UI checks: `node scripts/e2e/runsight-e2e.mjs <vsix>`, `node scripts/e2e/stress-e2e.mjs <vsix>`, `node scripts/e2e/restricted-mode-check.mjs <vsix>`, and the real-code sweep `node scripts/e2e/sweep-e2e.mjs <vsix>`.

## License

[MIT](LICENSE). Source and issues: https://github.com/shan-qayyum/runsight
