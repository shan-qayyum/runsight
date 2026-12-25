# Runsight phase 5 plan — real code reads right

Written 2026-12-25. Evidence: a sweep of eight ordinary programs (`.vscode-test/cmp/ws/sweep/*.py|js`, screenshots `.vscode-test/cmp/shots/sweep-*.png`) run through Runsight 0.4.0 with the real eye button. Phase 1–4 plans stay binding except where this plan changes them.

## What the sweep found

1. **The picture lies about containers of functions.** `squares = [lambda x, k=k: x * k for k in range(3)]` is drawn as `list #1 — nothing yet`: `isHiddenVariable` hides values of type `function` everywhere, including list elements, so the three lambdas vanish.
2. **Interpreter internals are expanded.** A Python generator (`stream = evens(10)`) is drawn as a box whose `gi_code` / `gi_frame` rows open `code`, `frame`, `bytes` and `tuple` boxes (`co_argcount`, `co_flags`, `f_locals`…): seven boxes of CPython guts.
3. **JavaScript Map and Set entries become boxes.** js-debug lists a `Map`'s entries as children `0`, `1`, … each an object with children `key` and `value`, plus `size`; a `Set`'s entries as `0`, `1`, … each an object with child `value`, plus `size`. In `shop.js` that adds four `{key, value}` / `{value}` boxes between the Map/Set and the real objects.
4. **A crash shows no error.** At an uncaught exception (`crash.py`, ZeroDivisionError) the picture is right but nothing in the panel says what went wrong.
(Already fixed in the webview: Python set members are shown as `•` instead of their internal numbers, and `<function …>` / `<generator object …>` reprs are shortened for display.)

## Task M — containers never lose values; internals are never opened

Files: `src/capture/filters.ts`, `src/capture/capture.ts`, their tests, `src/capture/fixtures/**`.

- M1. Type-based hiding (`function`, `module`, `type`, `builtin_function_or_method`, `method`, `Function`) applies to **frame locals only**. Children of an object (list/tuple/dict/set elements and attributes) are never dropped for their type; pseudo-rows (`special variables`, `function variables`, `class variables`, `protected variables`, `[[Prototype]]`, `__proto__`, `[[Scopes]]`, `[[FunctionLocation]]`, dunder names, `len()`, `(return) …`) are still dropped everywhere.
- M2. Values of these types are always drawn as **plain text rows, never as boxes** (no expansion, no identity probe, no requests), wherever they appear: Python `function`, `method`, `builtin_function_or_method`, `type`, `module`, `generator`, `coroutine`, `async_generator`, `code`, `frame`, `traceback`, `cell`; JS `function` / `Function`. (Frame locals of the first group stay hidden as today; a local holding a generator is shown as a text row.)
- M3. JavaScript Map / Set flattening (session types `node`, `pwa-node`, `pwa-chrome`, `chrome`, `pwa-msedge` and anything else js-debug reports): when expanding an object whose `type` is `Map` or `WeakMap`, each index-named child whose own children are exactly `key` and `value` becomes one row named by the key's display text (cut to 40 characters) whose value is the entry's `value` (box or text as usual). For `Set` / `WeakSet`, each index-named child whose only child is `value` becomes a row named by its index whose value is that `value`. `size` stays. The entry wrapper objects are never drawn. Verify the real shape first (a throwaway integration probe against `test-workspace`), and if js-debug's shape differs from the description above, follow the real shape and say so.
- Budget: the flattening costs the same requests as today (each entry is already expanded); count them in the existing request accounting.
- Tests first, unit (fake DAP): a list of three functions keeps three text rows; a generator local is one text row and no objects; a Map with two entries yields two rows keyed `'pen'`/`'ink'` pointing at the item objects and no `{key, value}` objects; a Set yields `0`, `1` rows with the values; pseudo-rows inside objects still dropped.

## Task O — say what went wrong at a crash (after M)

Files: `src/core/types.ts` (contract, additive only), `src/adapter/controller.ts`, `src/webview/main.ts`, `src/webview/html.ts`, `src/webview/model.ts`, their tests, `src/test/integration/debug.test.ts`, `test-workspace/crash.py` (new; copy `.vscode-test/cmp/ws/sweep/crash.py`).

- Contract: `Snapshot` gains optional `stop?: { reason: string; error?: string }` (reason from the DAP `stopped` event: `breakpoint`, `step`, `exception`, `entry`, `pause`, …). Nothing else in the contract changes.
- Controller: the tracker passes the stopped event's `reason` (and its `text`/`description` if present) to the capture job. When the reason is `exception`, ask the adapter `exceptionInfo` (`{ threadId }`) after the snapshot is captured, with the same cancellation rules; `error` = `"<exceptionId>: <description>"` when both exist, else whichever exists, else the event's text, cut to 200 characters. A failing or unsupported `exceptionInfo` must not lose the picture: fall back to the event text or leave `error` out.
- Webview: when the shown snapshot has `stop.error`, show one line under the header — "Stopped on an error: <error>" — in the theme's error colour (`--vscode-errorForeground`), text via `textContent`, also when browsing back to that step. No line otherwise.
- Tests first: a model/unit test for the line's text; an integration test running Draw This File on `test-workspace/crash.py`, continuing to the uncaught exception, and asserting the last snapshot's `stop.reason === 'exception'` and `stop.error` contains `ZeroDivisionError`; and that a breakpoint stop has `stop.reason === 'breakpoint'` and no `error`.

## Not in this phase

- Async caller frames ("nothing yet" for the async parent in `closures.js`): noted, not fixed.
- Whole-run rewind, more languages.

## Verification

`npm run check`; `npm run test:integration`; re-run the eight-program sweep and compare screenshots; real-UI e2e and Restricted Mode checks; version 0.5.0 bumped with node.

## Commits

Author: Shan Qayyum.

## Task P — Draw This File for TypeScript (added 2026-12-25 after the main phase)

Evidence (real session, Node 26.7.0, VS Code 1.143.1): `node orders.ts` runs TypeScript directly (type stripping); a `type: 'node'` launch of `test-workspace/orders.ts` with a breakpoint on line 11 binds, pauses, and Runsight draws `addItem` and `<module>` cleanly. Only the one-click path is missing: the eye button is not shown on `.ts` files.

Files: `src/adapter/start.ts`, `src/adapter/start.test.ts`, `package.json` (menus `when` only), `src/test/integration/debug.test.ts`, `test-workspace/orders.ts` (already added), `README.md` (Requirements and Known limits lines only).

- `typescript` becomes a supported language; its launch config is the JavaScript one (`type: 'node'`), including the temporary-breakpoint entry logic.
- Before launching a TypeScript file, check the Node version that will run it (`node --version` from PATH, with a short timeout, run without a shell). If Node is missing, or older than the first versions that strip types by default, show one message saying which Node is needed and what was found, and do not launch. Verify those minimum versions from the official Node.js documentation or changelog and cite the URL in a code comment; do not guess.
- The entry-line finder must treat TypeScript-only declarations as non-runnable: `interface`, `type X =`, `declare …`, and (check) `abstract class`. Observe the real symbol kinds the TypeScript outline returns for each before writing the rule, and cover them with unit tests. Lines that are runnable JavaScript stay runnable.
- Integration tests: Draw This File on `orders.ts` with no breakpoints pauses at `const cart: Cart = { items: [], total: 0 };` (find the line by its text) with no breakpoint left behind; with a breakpoint on line 11 it pauses in `addItem`.
- README: TypeScript files run by Node directly need Node 22.18+/23.6+ (or whatever the docs say); syntax Node cannot strip (enum, namespace, parameter properties) does not run that way — compile to JavaScript and draw that, or use your own launch config with source maps.
