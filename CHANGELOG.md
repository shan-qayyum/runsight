# Changelog

## 0.6.2 (2026-12-26)

- First Marketplace release: publisher `shanqayyum`, MIT license, links to the source repository.

## 0.6.1 (2026-12-25)

Fixes from an independent review of 0.4.0–0.6.0:

- Python: functions stored in a dict under a non-string key (`{1: on_save}`) or in a list subclass were dropped without a marker; they are drawn now. A key whose repr is a bare word still can't be told apart from a method; the box then says "… N more" and is marked cut.
- JavaScript: a `Map` or `Set` subclass (`class Registry extends Map`) drew its entries as `{key, value}` boxes tagged "new" on every step, and probing them called the subclass's own `entries()`. Entries are rows now, and values reached through a subclass's `entries()` are never probed (they are drawn as untracked).
- The "Stopped on an error" line no longer stays on screen after the next run starts or the program continues.
- The temporary first-line breakpoint is also removed when another debug session has focus at the pause.
- A second click on Draw This File while the first program is still starting is refused instead of starting two programs.
- A failed start no longer hides another session's picture, and "finished without pausing" is no longer shown for a run that did pause.

## 0.6.0 (2026-12-25)

- **Draw This File works on TypeScript** (`.ts`): Node runs the file directly (type stripping), so no build step or launch.json. Runsight checks first that Node is new enough (22.18+, or 23.6+ on Node 23) and says what it found if not. The first-line pause skips interfaces, type aliases, `declare` and type-only imports.

## 0.5.1 (2026-12-25)

- JavaScript frames from installed packages (`node_modules`) are left out, as Python's site-packages already were: a handler called by a library such as express is drawn without the library's own frames and their request/response internals.

## 0.5.0 (2026-12-25)

From a sweep of eight ordinary programs (`test-workspace/sweep`, checked by `scripts/e2e/sweep-e2e.mjs`):

- **At a crash, the panel says what went wrong**: "Stopped on an error: ZeroDivisionError: division by zero", above the picture of the moment it happened (also when you step back to it).
- Lists no longer lose values: a list of lambdas was drawn as empty, because function values were hidden everywhere, and debugpy moves them out of the list. They are drawn as text rows now.
- Generators, code and frame objects are one text row (`<generator evens>`) instead of boxes of CPython internals.
- JavaScript `Map` and `Set` entries are rows of the Map (`'pen' → Item`) and Set, not `{key, value}` boxes; WeakMap and WeakSet too.
- Python set members show as `•` instead of internal numbers; functions show as `<function bump>`.

## 0.4.0 (2026-12-25)

- **Draw This File**: one click (the eye button on Python and JavaScript editors) starts the debugger for the file and draws it at the first line, or runs to your breakpoints if the file has any. No launch.json needed.
- JavaScript pictures no longer show Node's module wrapper (`module`, `exports`, `require`, `__filename`, `__dirname`); the file's top level is labelled `<module>` and plain functions lose js-debug's `global.` prefix.
- Icon, Marketplace README.

## 0.3.0 (2026-12-25)

- The picture fits the panel (55–100%, Fit / 100% buttons, `+` / `-` / `0` keys).
- Objects get short labels (`list #1`); when many calls share one object, one arrow plus "→ list #1" tags replace the crossing arrows.
- Fewer debugger requests per step (identity checks batched): about 28% fewer in Python and 31% fewer in Node on the stress program.
- Fixed: in JavaScript, objects held in variables named `o`, `g`, `s` or `i` could not be followed between steps.

## 0.2.0 (2026-12-11)

- Truthful on real-sized programs: deep recursion keeps the innermost and outermost calls with a "… N more calls" marker, long lists are capped with "… N more", and every cut is stated in the footer.
- The JavaScript global object is no longer drawn as `this`.

## 0.1.1 (2026-12-11)

- Works in untrusted folders (VS Code Restricted Mode).

## 0.1.0 (2026-11-14)

- First version: call stack and objects drawn while debugging Python (debugpy) and JavaScript (Node), stable object identity between steps, changes highlighted, rewind through earlier pauses.
