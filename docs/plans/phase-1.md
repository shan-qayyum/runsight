# Runsight phase 1 plan — the picture

Written 2026-11-14. Direction: `docs/direction.md`. Contract: `src/core/types.ts` (fixed; do not edit). Spike evidence: `docs/spike/` (capture code and the prototype page).

## What phase 1 delivers

While the user debugs Python (debugpy) or JavaScript/TypeScript on Node (js-debug), a "Runsight" panel beside the editor shows the paused program: frames on the left, objects on the right, arrows for references. Between pauses, objects keep their box and animate: new ones fade in, changed ones flash with the changed rows marked, removed ones fade out, shared objects show "N names". The user can step back and forward through the pauses already captured, and click a frame to jump to its line.

## Rules for every task

- TypeScript strict, no `any`, no `@ts-ignore`, no eslint-disable, no new dependencies, no git commands.
- `src/core` and `src/capture` are pure: no `vscode` import, no `Date.now()` (time comes in through parameters), no I/O, never mutate inputs.
- Imports are extensionless relative paths (`from '../core/types'`); moduleResolution is Bundler.
- Never weaken or delete a test to make it pass.
- Proof for every task: `npm run typecheck` and `npm test` pass (errors in other tasks' files that are mid-write are reported, not fixed).

## Task A — core

Files: `src/core/diff.ts`, `src/core/layout.ts`, `src/core/history.ts`, each with a `*.test.ts`.

`diffSnapshots(prev: Snapshot | null, next: Snapshot): Diff | null`
- `null` when `prev` is null.
- Only objects whose `stable` is true in the snapshot(s) concerned take part: `created` = stable keys in next not in prev; `removed` = stable keys in prev not in next; `changed` = stable keys in both whose fields differ, mapped to the sorted names of fields that were added, removed, or changed `value` or `to`.
- Frames are matched from the outermost (last element of `frames`) inward by `name`; the matched count is the common prefix. `framesPushed = next.frames.length - common`, `framesPopped = prev.frames.length - common`.
- `changedLocals`: for each matched frame, keyed by its index in `next.frames` (innermost = 0), the sorted names of locals that are new or whose `value`/`to` changed. Omit frames with no changes. A local pointing at an unstable key (`ref:…`) counts as changed only if its displayed `value` text changed or it changed between `to` and `value`.

`layoutSnapshot(s: Snapshot): Layout` (use `LAYOUT`)
- Frames: one box each, innermost at the top. Box id `frame:<n>` where n = depth from the outermost (outermost frame = `frame:0`). x = `frameX`, width `frameW`, height = `headerH + rowH * max(1, locals.length)`, stacked from y = `pad` with `frameGap` between.
- Objects: reached breadth-first starting from the frames innermost-first, locals in order, then fields in order. Column = min(depth, `maxColumns` - 1) where an object referenced directly by a frame local has depth 0. x = `objectX + column * (objectW + columnGap)`, width `objectW`, height = `headerH + rowH * max(1, fields.length)`, stacked per column from y = `pad` with `rowGap` between. Unreachable objects get no box. Each object appears once (first reach wins).
- `width`/`height` = the furthest box edge + `pad`.

History (pure functions over `interface History { items: Snapshot[]; cursor: number }`, cursor -1 when empty):
- `emptyHistory()`, `pushSnapshot(h, s, limit = HISTORY_LIMIT)`: append. If the cursor was at the last item (or the history was empty) it moves to the new last item ("live"); otherwise it stays on the same snapshot. When over `limit`, drop the oldest and shift the cursor; if the snapshot under the cursor was dropped, the cursor goes to 0.
- `goTo(h, index)` clamps; `step(h, delta)`; `toLive(h)`; `current(h): Snapshot | null`; `previousOfCursor(h): Snapshot | null` (the item before the cursor, used for the diff); `isLive(h)`.

## Task B — capture

Files: `src/capture/dap.ts`, `src/capture/filters.ts`, `src/capture/probes.ts`, `src/capture/capture.ts`, each with tests (fake DAP client from hand-written fixtures).

`dap.ts`: `interface DapClient { request(command: string, args: Record<string, unknown>): Promise<unknown> }` and the minimal DAP response types used (StackFrame, Scope, Variable, EvaluateResponse body), with runtime guards: responses are untrusted input — malformed parts are skipped, never thrown.

`filters.ts`
- `isUserFrame(f)`: false when `f.presentationHint` is `"label"` or `"subtle"`, or `f.source?.presentationHint === "deemphasize"`, or the source path contains `node:internal`, `node_internals`, `<node_internals>`, `site-packages`, `dist-packages`, or `\lib\python` / `/lib/python` (case-insensitive). Frames without a source are user frames only if their name is not empty.
- `pickLocalScopes(scopes)`: scopes with `presentationHint === "locals"`, or whose name starts with "Local" or "Block" (case-insensitive); never "Global", "Globals", "Script", "Module", or any scope with `expensive: true`.
- `isHiddenVariable(v)`: names `special variables`, `function variables`, `class variables`, `protected variables`, `[[Prototype]]`, `__proto__`, `[[Scopes]]`, `[[FunctionLocation]]`, `[[Entries]]`, any name starting with `__` and ending with `__` (Python dunders), and types `function`, `module`, `type`, `builtin_function_or_method`, `method`, `Function` (case-sensitive per adapter output). Amended 2026-11-14 after review: also hide debugpy's `len()` row and `(return) <fn>` rows (noise in the picture), and never run the identity probe on a variable whose `presentationHint.lazy` is true (re-evaluating its path could run a getter in the user's program).

`probes.ts`
- `identityExpression(sessionType, evaluateName)`: `debugpy` and `python` → `id(<evaluateName>)`. `node`, `pwa-node`, `node-terminal`, `pwa-chrome`, `chrome`, `pwa-msedge`, `msedge` → an expression that keeps `globalThis.__runsight = { m: WeakMap, n: number }`, tags the object on first sight and returns its number; for non-objects (typeof not object/function or null) it returns -1. Anything else → null. Never build the expression when `evaluateName` is empty.
- `parseIdentity(result)`: accepts an optional sign and digits only (trimmed); `-1`, empty, or anything else → null.

`captureSnapshot(client, opts): Promise<Snapshot>` with `opts = { sessionType, threadId, seq, now: () => number, identityProbe: boolean, limits?: Partial<typeof CAPTURE_LIMITS> }`, plus an optional `signal?: { cancelled: boolean }`.
- `stackTrace` (levels: limits.maxFrames * 3) → keep user frames, at most `maxFrames`. For each: `scopes` → `pickLocalScopes` → `variables` for each picked scope; locals keep adapter order, hidden ones dropped.
- A variable with `variablesReference > 0` becomes an object: key from the probe (`id:<n>`, `stable: true`) when `identityProbe` is on and an `evaluate` (context `"watch"`, the frame's id) returns a parsable identity; otherwise `ref:<variablesReference>@<seq>`, `stable: false`. If the key already exists, link to it and do not expand again (cycles and aliases are safe). Expand children with `variables` up to `maxDepth`, `maxFieldsPerObject`, `maxObjects`.
- Budgets: count every request; stop expanding (mark `stats.truncated` and the affected object's `truncated`) when `maxRequests` or `timeBudgetMs` (measured with `now`) is hit. `summary`/`value` text is cut to `valueTextMax` with "…".
- A failing request for one variable/scope/probe skips that item. A failing `stackTrace` throws `CaptureError`. If `signal.cancelled` turns true, throw `CaptureCancelled` at the next request boundary.
- `stats`: ms, requests, truncated, probes, probeHits.
Tests must include: a Python-shaped session (list, dict, class instance, alias, linked chain, recursion frames), a JS-shaped session with a `node:internal` frame and Global/Script scopes that must be skipped, a cycle (`a.next = a`), probe failure → unstable keys, a budget hit → truncated, a malformed adapter response, and cancellation.

## Task C — webview

Files: `src/webview/html.ts` (extension side, no `vscode` import: builds the panel HTML string), `src/webview/main.ts` (browser side), `src/webview/model.ts` (pure helpers) with `model.test.ts`, `src/webview/fixtures/python-steps.json` (contract-shaped snapshots from a real debugpy session), `scripts/webview-harness.mjs`.

- `webviewHtml({ scriptUri, cspSource, nonce })`: strict CSP (`default-src 'none'`; scripts only with the nonce; styles from `cspSource` plus the one inline `<style>` with the nonce; no remote anything). Colours come only from VS Code theme variables (`--vscode-editor-background`, `--vscode-foreground`, `--vscode-descriptionForeground`, `--vscode-charts-blue`, `--vscode-charts-green`, `--vscode-charts-yellow`, `--vscode-charts-purple`, `--vscode-panel-border`, `--vscode-focusBorder`, …) so it fits any theme.
- `main.ts`: posts `{type:'ready'}`; renders `show` messages: absolutely positioned boxes from `layout` that persist by id across messages and move with a CSS transform transition; `diff.created` fade in with a "new" tag, `diff.changed` flash and mark the changed rows, removed boxes fade out; `diff.changedLocals` mark rows in frames; objects with `stable: false` get a dashed border, a "not tracked" tooltip, and are never animated as moving (they are replaced). "N names" tag when an object is referenced by more than one frame local. SVG arrows from each reference row to its target box, drawn after positions settle. Header: "Step i of total", a "Live" or "Rewound" pill, buttons Back / Forward / Live posting `goto`, keyboard ← → and End. Clicking a frame posts `reveal`. `status` messages show a centred plain-English message. All text via `textContent` (never untrusted HTML). Honour `prefers-reduced-motion`. Truncation shows "Showing the first N objects" when `stats.truncated`.
- `model.ts` (pure, tested): `aliasCounts(snapshot)`, `arrowPath(x1, y1, x2, y2)` (cubic curve; when the target is left of the source, loop out to the right), `stepLabel(index, total)`, `formatValue(text, max)`.
- Harness: `node scripts/webview-harness.mjs <outDir>` writes a standalone HTML page that inlines `dist/webview.js`, stubs `acquireVsCodeApi`, uses `layoutSnapshot`/`diffSnapshots` from `src/core` (after esbuild bundles it, or a tiny esbuild call inside the harness) on the fixture and lets ← → move between steps. It must open in Chrome with no console errors.

## Task D — extension wiring (after A, B, C land)

Files: `src/extension.ts`, `src/adapter/**`, `src/test/integration/**`, `.vscode-test.mjs`, README.md.
- A `DebugAdapterTrackerFactory` for `*`: on `stopped` → cancel any capture in flight, capture with a `DapClient` over `session.customRequest`, push history, post `show` (diff against `previousOfCursor`, layout of the current snapshot). On `continued` → `status: running`. On session end → `status: ended`, history stays browsable.
- The panel opens beside the editor on the first pause when `runsight.openOnPause` is true, and with the `runsight.open` command at any time; one panel per window; `retainContextWhenHidden`.
- `goto` and the three commands move the cursor; `reveal` opens the frame's source at its line.
- Settings `runsight.identityProbe` and `runsight.maxObjects` pass through to capture.
- Integration tests in the installed VS Code with a throwaway profile that has `ms-python.debugpy` (`.vscode-test/vz`): a Python and a Node session on `test-workspace/sample.*` produce snapshots with user frames only, stable keys for the list and the nodes, an alias counted twice, and the recursion frames.
- Run a real-UI end-to-end check with Playwright screenshots of the panel during a session.

## Not in phase 1

Java and other languages, collapsing large collections, pinning, following one object, value editing, the Marketplace listing.
