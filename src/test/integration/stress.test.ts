import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import type { RunsightApi } from '../../adapter/controller';
import { captureSnapshot } from '../../capture/capture';
import { layoutSnapshot } from '../../core/layout';
import { CAPTURE_LIMITS, type Snapshot } from '../../core/types';

// Measures Runsight on a program shaped like real code (stress.py / stress.js).
// It asserts only what must always hold (finishes, stays within limits, says when it cut);
// the printed numbers are what phase 2 is planned from.

const PYTHON = 'C:\\Users\\hp\\AppData\\Local\\Programs\\Python\\Python312\\python.exe';
let api: RunsightApi;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function waitFor(what: string, cond: () => boolean, ms = 90000): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await sleep(100);
  }
}

function breakpointLine(file: string): number {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const i = lines.findIndex((l) => l.includes('STRESS_BREAKPOINT'));
  assert.ok(i >= 0, `no STRESS_BREAKPOINT marker in ${file}`);
  return i + 1;
}

async function runToBreakpoint(config: vscode.DebugConfiguration, file: string): Promise<Snapshot> {
  const ws = vscode.workspace.workspaceFolders?.[0];
  assert.ok(ws);
  const full = path.join(ws.uri.fsPath, file);
  const uri = vscode.Uri.file(full);
  await vscode.window.showTextDocument(uri);
  const bp = new vscode.SourceBreakpoint(new vscode.Location(uri, new vscode.Position(breakpointLine(full) - 1, 0)));
  vscode.debug.addBreakpoints([bp]);
  try {
    // Snapshot numbers restart at 0 in every session, so wait for a different snapshot object, not a higher number.
    const before = api.lastSnapshot();
    assert.ok(await vscode.debug.startDebugging(ws, config), 'debug session did not start');
    await waitFor('the breakpoint snapshot', () => {
      const s = api.lastSnapshot();
      return s !== null && s !== before && s.frames.some((f) => /depth$/.test(f.name));
    });
    await api.idle();
    const s = api.lastSnapshot();
    assert.ok(s);
    return s;
  } finally {
    vscode.debug.removeBreakpoints([bp]);
  }
}

function report(label: string, s: Snapshot): void {
  const objects = Object.values(s.objects);
  const truncatedObjects = objects.filter((o) => o.truncated).length;
  const unstable = objects.filter((o) => !o.stable).length;
  const layout = layoutSnapshot(s);
  const biggest = objects.reduce((m, o) => Math.max(m, o.fields.length), 0);
  const line = {
    label,
    ms: s.stats.ms,
    requests: s.stats.requests,
    probes: s.stats.probes,
    probeHits: s.stats.probeHits,
    truncated: s.stats.truncated,
    frames: s.frames.length,
    frameNames: s.frames.map((f) => f.name).join(' > '),
    objects: objects.length,
    truncatedObjects,
    unstableObjects: unstable,
    biggestObjectRows: biggest,
    canvas: `${layout.width}x${layout.height}`,
    columnsUsed: new Set(layout.boxes.filter((b) => b.kind === 'object').map((b) => b.x)).size,
  };
  console.log(`[runsight-stress] ${JSON.stringify(line)}`);
  const types: Record<string, number> = {};
  for (const o of objects) types[`${o.type}${o.stable ? '' : ' (untracked)'}`] = (types[`${o.type}${o.stable ? '' : ' (untracked)'}`] ?? 0) + 1;
  console.log(`[runsight-stress] ${label} object types ${JSON.stringify(types)}`);
  console.log(`[runsight-stress] ${label} innermost frame locals ${JSON.stringify(s.frames[0]?.locals.map((l) => `${l.name}${l.to ? '->obj' : `=${l.value ?? ''}`}`))}`);
}

/** Diagnostic: capture again at the same pause through a timing wrapper and print the slowest requests. */
async function profileRequests(label: string, s: Snapshot): Promise<void> {
  const session = vscode.debug.activeDebugSession;
  if (!session) return;
  const timed: { ms: number; command: string; detail: string }[] = [];
  const client = {
    request: async (command: string, args: Record<string, unknown>): Promise<unknown> => {
      const t0 = Date.now();
      try {
        return await session.customRequest(command, args);
      } finally {
        const detail = command === 'evaluate' ? String(args['expression']).slice(0, 40) : JSON.stringify(args).slice(0, 60);
        timed.push({ ms: Date.now() - t0, command, detail });
      }
    },
  };
  const again = await captureSnapshot(client, {
    sessionType: session.type,
    threadId: s.threadId,
    seq: 999,
    now: () => Date.now(),
    identityProbe: true,
    limits: { timeBudgetMs: 20000 },
  });
  const byCommand: Record<string, { n: number; ms: number }> = {};
  for (const t of timed) {
    const c = (byCommand[t.command] ??= { n: 0, ms: 0 });
    c.n += 1;
    c.ms += t.ms;
  }
  console.log(`[runsight-profile] ${label} unbudgeted capture ${again.stats.ms} ms, ${timed.length} requests, by command ${JSON.stringify(byCommand)}`);
  for (const t of [...timed].sort((a, b) => b.ms - a.ms).slice(0, 8)) {
    console.log(`[runsight-profile] ${label} ${t.ms} ms ${t.command} ${t.detail}`);
  }
}

suite('Runsight stress (real-code shape)', () => {
  suiteSetup(async () => {
    const ext = vscode.extensions.getExtension('runsight-local.runsight');
    assert.ok(ext);
    api = (await ext.activate()) as RunsightApi;
  });

  teardown(async () => {
    if (vscode.debug.activeDebugSession) await vscode.debug.stopDebugging();
    await waitFor('session end', () => vscode.debug.activeDebugSession === undefined, 20000);
    await api.idle();
  });

  for (const [label, file, config] of [
    ['python', 'stress.py', { type: 'debugpy', request: 'launch', name: 'stress py', program: '${workspaceFolder}/stress.py', python: PYTHON, console: 'internalConsole', justMyCode: true }],
    ['node', 'stress.js', { type: 'node', request: 'launch', name: 'stress js', program: '${workspaceFolder}/stress.js', console: 'internalConsole', skipFiles: ['<node_internals>/**'] }],
  ] as const) {
    test(`${label}: finishes, stays within limits, says when it cut`, async () => {
      const s = await runToBreakpoint({ ...config }, file);
      report(label, s);
      await profileRequests(label, s);
      assert.ok(s.frames.length <= CAPTURE_LIMITS.maxFrames, `frames ${s.frames.length}`);
      assert.ok(Object.keys(s.objects).length <= 150, `objects ${Object.keys(s.objects).length}`);
      assert.ok(s.stats.truncated, 'a program this size must be reported as cut, not silently partial');
      assert.ok(s.stats.ms < CAPTURE_LIMITS.timeBudgetMs + 1500, `capture took ${s.stats.ms} ms`);
      // Phase 2: the program's data must stay visible even 41 calls deep.
      const outer = s.frames[s.frames.length - 1];
      assert.ok(outer && !/depth$/.test(outer.name), `outermost kept frame is ${outer?.name}, expected the module frame`);
      const outerNames = new Set(outer.locals.map((l) => l.name));
      for (const name of ['customers', 'graph', 'matrix']) assert.ok(outerNames.has(name), `module frame lacks ${name}`);
      // 41 depth() calls + the module frame = 42 user frames; 8 kept, so 34 hidden.
      assert.ok(s.hiddenFrames, 'deep stack must record hidden frames');
      assert.strictEqual(s.hiddenFrames.count, 34, `hiddenFrames ${JSON.stringify(s.hiddenFrames)}`);
      assert.ok(s.hiddenFrames.names.some((n) => /depth$/.test(n)), `hidden names ${s.hiddenFrames.names.join(',')}`);
      // No runtime internals reached through `this`.
      const types = new Set(Object.values(s.objects).map((o) => o.type));
      for (const t of ['global', 'console', 'Math', 'JSON', 'WebAssembly']) assert.ok(!types.has(t), `runtime internal "${t}" drawn`);
      for (const o of Object.values(s.objects)) assert.ok(o.fields.length <= CAPTURE_LIMITS.maxFieldsPerObject, `${o.type} has ${o.fields.length} rows`);
      // The budget is checked between requests, so one slow (cold) request can run past it; allow that much.
      // Milliseconds are reported, not used as pass/fail beyond this sanity bound: this machine's load varies run to run.
      assert.ok(s.stats.requests <= CAPTURE_LIMITS.maxRequests, `first capture made ${s.stats.requests} requests`);
      assert.ok(s.stats.ms <= CAPTURE_LIMITS.timeBudgetMs * 2, `first capture took ${s.stats.ms} ms (budget ${CAPTURE_LIMITS.timeBudgetMs})`);
      // What the user feels while stepping: the next pause must be captured well within the budget.
      const first = api.lastSnapshot();
      // Step through the protocol on the session that is paused (js-debug runs a parent and a child session;
      // the UI step command acts on whichever has focus, which in a headless test may be the parent).
      const sessions = [vscode.debug.activeDebugSession].filter((x): x is vscode.DebugSession => x !== undefined);
      console.log(`[runsight-stress] ${label} stepping session type=${sessions[0]?.type} name=${sessions[0]?.name} parent=${sessions[0]?.parentSession?.name ?? 'none'} thread=${s.threadId}`);
      // Step over (step out once ran the Node program to its end in this harness; cause not established).
      const stepKind = process.env['RUNSIGHT_STEP'] ?? 'next';
      const stopped = new Promise<string>((resolve) => {
        const sub = vscode.debug.onDidTerminateDebugSession(() => { sub.dispose(); resolve('session ended'); });
        setTimeout(() => resolve('still running or paused after 8 s'), 8000);
      });
      await sessions[0]?.customRequest(stepKind, { threadId: s.threadId });
      console.log(`[runsight-stress] ${label} after ${stepKind}: ${await stopped}; snapshots now ${JSON.stringify(api.histories())}`);
      try {
        await waitFor('the next-step snapshot', () => api.lastSnapshot() !== first && api.lastSnapshot() !== null, 30000);
      } catch (e) {
        console.log(`[runsight-stress] ${label} no next snapshot; histories ${JSON.stringify(api.histories())}`);
        throw e;
      }
      await api.idle();
      const next = api.lastSnapshot();
      assert.ok(next);
      console.log(`[runsight-stress] ${label} next step capture ${next.stats.ms} ms, ${next.stats.requests} requests, probes ${next.stats.probes}`);
      assert.ok(next.stats.requests <= CAPTURE_LIMITS.maxRequests, `next-step capture made ${next.stats.requests} requests`);
      assert.ok(next.stats.ms <= CAPTURE_LIMITS.timeBudgetMs * 2, `next-step capture took ${next.stats.ms} ms (budget ${CAPTURE_LIMITS.timeBudgetMs})`);
      assert.ok(next.frames[next.frames.length - 1] && !/depth$/.test(next.frames[next.frames.length - 1]?.name ?? ''), 'module frame kept after stepping');
    });
  }
});
