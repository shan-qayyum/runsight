# Runsight phase 3 plan — readable and quick on real programs

Written 2026-12-25. Direction: `docs/direction.md`. Phase 1 and 2 plans stay binding except where this plan changes them. Contract `src/core/types.ts` is unchanged by this phase.

## Why (from the 0.2.0 stress runs, 2026-12-11)

The picture on `test-workspace/stress.py` (41-deep recursion, 60 customers) is truthful but hard to read (screenshot `.vscode-test/stress-e2e/shots/stress-deep.png`):
- It does not fit: the canvas is 716 px wide in Python and up to 1,176 px in Node; the panel beside the editor is about 600 px, so values sit off the right edge and need sideways scrolling.
- Wire spaghetti: 8 frames each draw an arrow to the same `trail` list ("8 names"), and the `by_id` dict draws 6 more into the customers.
- Node steps are slow: next-step capture 1,380 ms at 17% CPU against a 1 s target. Profile: identity probes are 44 of 97 requests in Node and 25 of 68 in Python.

## Task G — batched identity probes

Files: `src/capture/capture.ts`, `src/capture/probes.ts`, their tests, `src/capture/fixtures/**`.
- When a frame's locals or an object's children are read, collect the variables that would be probed one by one today (object values with an `evaluateName`, not lazy, not already known by `variablesReference` in this pause, within the expansion limits), and probe them with one `evaluate` request:
  - Python (`debugpy`, `python`): `[id(<e1>), id(<e2>), …]`.
  - JS sessions: `JSON.stringify([<probe(e1)>, <probe(e2)>, …])` where each element is today's guarded single-object expression (it already returns -1 on failure, never throws).
- `probes.ts` gets `batchIdentityExpression(sessionType, evaluateNames[])` and `parseIdentityBatch(result, expectedCount)`: accept the adapter's display of the list (with or without surrounding quotes, as `[1, 2]` or `"[1,2]"`), return exactly `expectedCount` identities or null for the whole batch when the count does not match or any element is not an integer; `-1` elements become null for that element only.
- If the batch request fails or does not parse, fall back to today's one-by-one probes for that group, so a single bad name (Python raises for the whole list) never loses identities.
- Batches hold at most 25 names; a group of one uses today's single expression.
- `stats.probes` keeps meaning "values probed"; `stats.probeHits` "values identified". `stats.requests` falls.
- Tests first: one request for a frame with 5 objects (Python and JS), positional mapping, a `-1` element, a count mismatch and a request failure each falling back to single probes, lazy values still never probed, the per-pause reference cache still applied before batching.

## Task H — fit to panel and calm wires

Files: `src/webview/main.ts`, `src/webview/html.ts`, `src/webview/model.ts`, `src/webview/model.test.ts`, `scripts/webview-harness.mjs`, `src/webview/fixtures/**`.
- Fit: the stage (boxes and wires together) is scaled with a CSS transform so the layout width fits the panel width, never above 100% and never below 55%; below 55% it stays at 55% and scrolls. Header gets "Fit" and "100%" toggle buttons; the choice is kept with `vscode.setState` (and restored from `getState`) and re-applied on resize (`ResizeObserver`). Arrow geometry must be computed in unscaled stage coordinates so wires stay attached at any scale.
- Object labels: each drawn object gets a short label shown in its header, e.g. `list #1`, numbered in layout order (pure `objectLabels(snapshot, layout)` in `model.ts`).
- Calm wires: for an object referenced by more than 2 frame-local rows, draw an arrow only from the innermost such row; every other referencing frame row shows a small text chip "→ list #1" in place of its dot and draws no arrow. Rows inside objects keep their arrows. Pure `wirePlan(snapshot, layout)` in `model.ts` returns the arrows to draw and the chip text per row, with tests (8 frames sharing one list → 1 arrow and 7 chips; 2 frames → 2 arrows; object fields unaffected).
- Keyboard: `+` / `-` step the zoom by 10% within 55–100%, `0` goes back to Fit.
- All text via `textContent`; colours only from VS Code theme variables; reduced motion honoured; no new dependencies.
- Harness: the `deep` fixture must show 1 arrow + chips into the shared list and fit a 600 px wide viewport without horizontal scrolling at Fit.

## Verification

`npm run check`; `npm run test:integration` (stress test prints requests per capture: expect Node next-step requests to drop well below 97 and Python below 68); real-UI `scripts/e2e/stress-e2e.mjs` and `runsight-e2e.mjs`; `restricted-mode-check.mjs`; screenshot of the stress picture at a 600 px panel. Timings reported with CPU load.

## Commits

Author: Shan Qayyum.
