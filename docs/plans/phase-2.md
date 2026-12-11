# Runsight phase 2 plan — readable on real-sized programs

Written 2026-12-11. Direction: `docs/direction.md`. Phase 1 plan `docs/plans/phase-1.md` stays binding except where this plan changes it. Contract: `src/core/types.ts` (phase 2 fields are marked "Phase 2"; do not edit).

## Why (measured, not guessed)

`src/test/integration/stress.test.ts` debugs `test-workspace/stress.py` and `stress.js` (60 customers with nested orders, a lookup map, a graph, a 30×30 matrix, a long string, recursion 40 deep) and stops at the deepest call. Measured 2026-12-11 with 0.1.1:

| | Python | Node |
|---|---|---|
| capture | 698 ms, 26 requests | 1,777 ms, 93 requests |
| frames kept | 8 of 41, all `depth`; `<module>` (where all the data lives) dropped | 8 of 41, all `global.depth`; module frame dropped |
| objects | 1 (the `trail` list, 41 rows tall) | 30, of which 29 are Node globals reached through `this` (global, console, Math, JSON, Intl, WebAssembly, Temporal, …); 15 untracked |
| `stats.truncated` | false (wrong: 33 frames were cut) | false (wrong) |

So the picture silently hid the program's data, filled up with runtime internals, and drew a 41-row wall. Each of those breaks the direction note's anti-goals.

## What phase 2 delivers

1. **Frames:** when a stack has more user frames than `maxFrames`, keep the innermost `maxFrames - keepOuterFrames` and the outermost `keepOuterFrames`, record the middle in `Snapshot.hiddenFrames`, and draw a "… 33 more calls of depth()" marker between them.
2. **Honest cuts:** hiding frames, capping fields, or capping expansion sets `stats.truncated`; the panel footer says what was left out in plain words.
3. **No runtime internals:** in JS sessions, `this` is not drawn when it is the global object.
4. **Bounded objects:** at most `maxFieldsPerObject` (12) rows per object, with `totalFields` set and a "… N more" row; at most `maxExpandedChildren` (6) child objects expanded per object, later child objects shown as their summary text.

## Task E — capture

Files: `src/capture/capture.ts`, `src/capture/filters.ts`, their tests, `src/capture/fixtures/**`.
- Stack: request `stackTrace` with `startFrame: 0, levels: maxFrames * 3` as now. If the response's `totalFrames` is a number larger than the frames received, fetch backwards from the end in windows of 20 frames (`startFrame = max(firstRequestEnd, end - 20)`, `levels: 20`), filtering with `isUserFrame`, until `keepOuterFrames` user frames are found or the first request's range is reached; at most 3 extra requests. (Amended 2026-12-11: a Node stack has ~7 non-user loader frames below the module frame, so fetching only the last 6 frames missed the module frame.) Filter both lists with `isUserFrame`, de-duplicate by frame `id`, keep stack order.
- Selection: if user frames ≤ `maxFrames`, keep all. Otherwise keep the first `maxFrames - keepOuterFrames` (innermost) and the last `keepOuterFrames` (outermost); `hiddenFrames = { afterIndex: <index of the last innermost kept frame>, count: <number of user frames left out, including any not fetched when totalFrames says so>, names: <distinct names of the hidden frames that were fetched, in stack order, at most 3> }`; set `stats.truncated`. If the adapter gives no `totalFrames`, use only what was fetched.
- `FrameView.index` stays the index in the kept `frames` array.
- `this`: in a frame's locals, drop a variable named `this` when its `type` is `global`, `Window` or `globalThis`, or its value text starts with `global` or `Window` (case-insensitive). Put the rule in `filters.ts` as `isGlobalThis(v)` and test it.
- Fields: keep at most `maxFieldsPerObject` children per object; when the adapter returned more, set `totalFields` to the number it returned (not counting hidden rows) and set the object's `truncated` and `stats.truncated`. If the variable has `indexedVariables`/`namedVariables` counts (DAP Variable fields), use their sum when it is larger than what was returned.
- Expansion: within one object, only the first `maxExpandedChildren` children that are objects are expanded and linked with `to`; later object children become `value` rows with the adapter's display text, and the parent is marked `truncated`. Frame locals are not limited by this (they are already few), only object children.
- Budgets and probes as in phase 1. Lazy values are still never probed.
- Update existing tests whose numbers change because `maxFieldsPerObject` dropped from 50 to 12; do not delete assertions, change them to the new rule and keep their intent.
- New tests: 41-deep stack with and without `totalFrames` (outermost frames fetched, `hiddenFrames` exact, truncated true); `this` as global dropped but `this` as a class instance kept; a 60-element list (12 fields kept, `totalFields` 60, 6 children expanded, the rest summary values); stats.truncated true for each kind of cut.

### Amendment after the first stress run (2026-12-11)

With tasks E and F in place, the stress captures were correct (module frame kept, 34 hidden calls, no runtime internals, cuts reported) but each one used the whole 2 s budget (Python 2,002 ms / 83 requests, Node 2,001 ms / 129 requests): the outer frame expanded 60 customers 4 levels deep. Two rules added in `capture.ts`, contract `CAPTURE_LIMITS.outerFrameDepth: 2`:
- Only the innermost (paused) frame is expanded to `maxDepth`; other frames to `outerFrameDepth`.
- Past a frame's depth limit, a value is shown as its summary text: no box, no identity probe, no request. (Before, an empty "cut" box was created and probed.)
Tests: `src/capture/depth.test.ts`; four structure tests in `capture.test.ts` opt into `outerFrameDepth: 4` because their chain sits in an outer frame.

## Task F — layout and panel

Files: `src/core/layout.ts`, `src/core/layout.test.ts`, `src/webview/main.ts`, `src/webview/html.ts`, `src/webview/model.ts`, `src/webview/model.test.ts`, `src/webview/fixtures/**`, `scripts/webview-harness.mjs`.
- Layout: when `hiddenFrames` is present, insert one box `{ id: 'gap', kind: 'gap', h: LAYOUT.gapH, w: frameW, x: frameX }` in the frame column right after frame `afterIndex` (frames stay innermost at the top). Frame box ids stay `frame:<n>`, with n counted from the outermost kept frame. Object height counts one extra row when `totalFields > fields.length`.
- Panel: draw the gap box as a quiet dashed marker: "… 33 more calls of depth()" (names joined with ", ", `+ others` when the hidden names were capped at 3). Draw a "… N more" row (N = totalFields − fields.length) at the end of a capped object. Footer: when `stats.truncated`, one plain sentence that names what was cut, e.g. "Showing 8 of 41 calls; some lists are cut to 12 items." (`model.ts` gets a pure `truncationNote(snapshot)` that builds it, with tests).
- Fixture: add `src/webview/fixtures/deep-steps.json` (contract-shaped, two snapshots of a 41-deep `depth` recursion with `hiddenFrames`, a `<module>` frame holding a `customers` list with `totalFields: 60`) and make the harness able to load it (`node scripts/webview-harness.mjs <out> deep`).
- All text via `textContent`. No new dependencies.

## Verification

- `npm run check`, `npm run test:integration` (stress assertions tightened: outermost frame present, `hiddenFrames.count` 34 (41 `depth` calls + the module frame − 8 kept), truncated true, no `global` object in JS, capture under `timeBudgetMs`).
- Real-UI: screenshot of the panel on `stress.py` and `stress.js` in a real VS Code window, plus the existing 6-step e2e and the Restricted Mode check.
