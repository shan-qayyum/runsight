# Runsight — direction note

Written 2026-11-14. Owner: Shan Qayyum. Status: phase 1 approved.

## The problem

People who find code daunting stare at a wall of text and symbols with no feedback on what any of it does. That is true for beginners, people changing careers, people preparing for interviews, and professionals reading unfamiliar code, including code an AI wrote.

## What Runsight is

A VS Code extension that draws your program while you debug it. Every time the debugger pauses, a panel beside the editor shows the call stack and the objects it points at: lists, dicts, class instances, linked structures, with arrows for references. Each object stays the same box from step to step, so you watch things being created, shared (aliasing), changed and dropped. You can scrub back through the steps you have taken.

It works on your real project inside your normal debugger, not on a pasted snippet in a website.

## Why this, and why now (evidence in `research/`)

- **Engagement comes from meaningful feedback, not decoration** (`05`): informative feedback on your own work has the strongest support (Deci, Koestner & Ryan meta-analysis, 128 studies). Lowering short-term-memory load and live feedback have moderate support. Decorative effects (Power Mode style) have none; points, badges and streaks backfire. Motion and colour in Runsight always mean something: new, changed, shared, gone.
- **Demand exists and is unserved in VS Code** (`09`, `09a`): `dongli.python-preview` has 3,188,749 installs (verified 2026-11-14), was last updated 2018-09, and users on its GitHub report it no longer works. About 36% of its installs come via extension packs (second-hand, not verified). Python Tutor (web) has 10M+ users (second-hand). The 2024–2026 VS Code entrants each have under ~17k installs.
- **Program visualisation helps learners** (`09`): moderate evidence, mostly novices (Sorva 2013 review; a 2025 study of 829 students). No direct evidence for professionals: that is a hypothesis we test.
- **It is technically feasible across languages** (spike, `docs/spike/`): a real debugpy session gave full snapshots in 80–521 ms per pause, with stable object identity via `id()`. A Node session works with a WeakMap tag for identity; DAP's own `variablesReference` changed on every pause for the same JS object (11 values in 11 steps), so a per-language identity probe is required. The spike's JS capture was slow (4–7.5 s) because it walked Node internals and globals; phase 1 must skip non-user frames and global scopes.

## The bets

1. **Your real code, live.** The defensible angle against Python Tutor: it cannot handle real multi-file projects (its author says so, per `09`); Runsight draws whatever your debugger can see.
2. **Motion with meaning.** Animate only state changes the user caused by stepping. Nothing moves on its own.
3. **One adapter-agnostic capture, small per-language identity probes.** Python and JavaScript/TypeScript (Node) in phase 1; Java next.
4. **Rewind.** Keep the snapshots you have seen so you can scrub back. Stepping backwards is the moment people most want and debuggers rarely give.

## Phases

1. **Picture (build now):** capture, identity for Python and Node, diff, layout, animated webview beside the editor, history scrubbing, settings, tests including a real-UI end-to-end run.
2. **Make big programs readable:** collapse large collections, focus on the variables of the current line, pin objects, follow one object across steps, Java support.
3. **Reach:** Marketplace and Open VSX listing, README with GIFs, a "try it" sample workspace, feedback from 5–10 real users (learners and professionals) before deciding what comes next.

## Non-goals

- No debugger of our own, no code instrumentation, no tracing outside a debug session.
- No editing of values from the picture.
- No accounts, telemetry or network calls. Values from the user's program never leave the machine.
- No points, streaks, badges or decorative effects.

## Anti-goals (failure even if it "works")

- The picture lies: an arrow to the wrong object, an object shown as new when it is not. Wrong is worse than missing; when identity is unknown, say so instead of animating as if it were known.
- It slows debugging noticeably (target: capture under 1 s for typical pauses; never block stepping).
- It changes program behaviour beyond the documented identity probe.

## Known limits

- Identity in JS is a probe that stores a WeakMap on `globalThis` in the debuggee. It does not keep objects alive, but it is a side effect and is documented and can be turned off.
- Only what the debug adapter exposes can be drawn.
