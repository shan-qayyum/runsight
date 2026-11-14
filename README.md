# Runsight

See your program run. While you debug Python (debugpy) or JavaScript/TypeScript on Node, Runsight draws the call stack and the objects beside your code and animates what each step changes.

## Use

1. Start a debug session and pause (breakpoint or step). The "Runsight" panel opens beside the editor (setting `runsight.openOnPause`), or run **Runsight: Open Picture**.
2. Frames are on the left, objects on the right, arrows show references. Click a frame to jump to its line.
3. Step through earlier pauses with **Previous Step in Picture** / **Next Step in Picture** / **Jump to Live Step** (or the panel buttons and the arrow keys).

## Settings

- `runsight.openOnPause` (default true)
- `runsight.identityProbe` (default true): asks the debugged program which values are the same object. In JavaScript this keeps a WeakMap on `globalThis` while debugging.
- `runsight.maxObjects` (default 150, 10 to 500)

## Develop

- `npm run check`: typecheck, unit tests, build.
- `npm run test:integration`: runs real Python and Node debug sessions in an installed VS Code. Paths are set in `.vscode-test.mjs`; override the VS Code binary with `RUNSIGHT_VSCODE_PATH`. Needs `ms-python.debugpy` in the extensions dir configured there.
