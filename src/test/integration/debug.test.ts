import * as assert from 'node:assert';
import * as path from 'node:path';
import * as vscode from 'vscode';
import type { RunsightApi } from '../../adapter/controller';
import type { Field, ObjNode, Snapshot } from '../../core/types';

const PYTHON = 'C:\\Users\\hp\\AppData\\Local\\Programs\\Python\\Python312\\python.exe';

let api: RunsightApi;
const timings: Record<string, number[]> = {};

function folder(): vscode.WorkspaceFolder {
  const f = vscode.workspace.workspaceFolders?.[0];
  if (!f) throw new Error('no workspace folder');
  return f;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitFor(what: string, cond: () => boolean, ms = 60000): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await sleep(100);
  }
}

async function stopSession(): Promise<void> {
  if (vscode.debug.activeDebugSession) await vscode.debug.stopDebugging();
  await waitFor('session to end', () => vscode.debug.activeDebugSession === undefined, 20000);
  await api.idle();
}

function totalFrames(s: Snapshot | null): number {
  return s ? s.frames.filter((f) => /^(global.)?total$/.test(f.name)).length : 0;
}

/** Start a session, then continue until three `total` frames are on the stack. */
async function runToDepthThree(config: vscode.DebugConfiguration, file: string, line: number): Promise<void> {
  const uri = vscode.Uri.file(path.join(folder().uri.fsPath, file));
  await vscode.window.showTextDocument(uri);
  const bp = new vscode.SourceBreakpoint(new vscode.Location(uri, new vscode.Position(line - 1, 0)));
  vscode.debug.addBreakpoints([bp]);
  try {
    const started = await vscode.debug.startDebugging(folder(), config);
    assert.ok(started, 'debug session did not start');
    let seq = -1;
    for (let i = 0; i < 12 && totalFrames(api.lastSnapshot()) < 3; i += 1) {
      await waitFor('a snapshot', () => (api.lastSnapshot()?.seq ?? -1) > seq && api.lastSnapshot() !== null);
      await api.idle();
      seq = api.lastSnapshot()?.seq ?? seq;
      if (totalFrames(api.lastSnapshot()) >= 3) break;
      await vscode.commands.executeCommand('workbench.action.debug.continue');
      await waitFor('next snapshot', () => (api.lastSnapshot()?.seq ?? -1) > seq);
    }
    await api.idle();
    assert.strictEqual(totalFrames(api.lastSnapshot()), 3, 'never reached three total frames');
  } finally {
    vscode.debug.removeBreakpoints([bp]);
  }
}

function allRows(s: Snapshot): Field[] {
  const rows: Field[] = [];
  for (const f of s.frames) rows.push(...f.locals);
  for (const o of Object.values(s.objects)) rows.push(...o.fields);
  return rows;
}

function local(s: Snapshot, frame: string, name: string): Field {
  const f = s.frames.find((x) => x.name === frame);
  const row = f?.locals.find((l) => l.name === name);
  assert.ok(row, `no local ${name} in ${frame}`);
  return row;
}

function nodesOfType(s: Snapshot, type: string): ObjNode[] {
  return Object.values(s.objects).filter((o) => o.type === type);
}

suite('Runsight integration', () => {
  suiteSetup(async () => {
    const ext = vscode.extensions.getExtension('runsight-local.runsight');
    assert.ok(ext, 'extension runsight-local.runsight not found');
    api = (await ext.activate()) as RunsightApi;
  });

  teardown(async () => {
    await stopSession();
  });

  test('Python (debugpy): user frames, stable keys, alias, no noise rows', async () => {
    await runToDepthThree(
      {
        type: 'debugpy',
        request: 'launch',
        name: 'Runsight py',
        program: '${workspaceFolder}/sample.py',
        python: PYTHON,
        console: 'internalConsole',
        stopOnEntry: true,
        justMyCode: true,
      },
      'sample.py',
      17,
    );
    const s = api.lastSnapshot();
    assert.ok(s);
    assert.strictEqual(s.sessionType, 'debugpy');
    assert.deepStrictEqual(
      s.frames.map((f) => f.name),
      ['total', 'total', 'total', '<module>'],
    );
    const items = local(s, '<module>', 'items');
    const alias = local(s, '<module>', 'alias');
    assert.ok(items.to?.startsWith('id:'), `items key ${String(items.to)}`);
    assert.strictEqual(items.to, alias.to, 'items and alias must be the same object');
    const nodes = nodesOfType(s, 'Node');
    assert.ok(nodes.length >= 3, `expected Node objects, got ${nodes.length}`);
    for (const n of nodes) assert.ok(n.stable && n.key.startsWith('id:'), `Node ${n.key} not stable`);
    for (const row of allRows(s)) {
      assert.notStrictEqual(row.name, 'len()');
      assert.ok(!row.name.startsWith('(return)'), `noise row ${row.name}`);
    }
    assert.ok(s.stats.ms > 0, 'stats.ms not recorded');
    assert.ok(api.panelVisible(), 'panel did not open on pause');
    timings['python'] = (timings['python'] ?? []).concat(s.stats.ms);
    console.log(`[runsight] python capture ms=${s.stats.ms} requests=${s.stats.requests}`);
  });

  test('Node (js-debug): user frames, stable keys, capture under 3000 ms', async () => {
    await runToDepthThree(
      {
        type: 'node',
        request: 'launch',
        name: 'Runsight node',
        program: '${workspaceFolder}/sample.js',
        stopOnEntry: true,
        console: 'internalConsole',
        skipFiles: ['<node_internals>/**'],
      },
      'sample.js',
      20,
    );
    const s = api.lastSnapshot();
    assert.ok(s);
    assert.ok(/node/.test(s.sessionType), `sessionType ${s.sessionType}`);
    assert.ok(s.frames.every((f) => !(f.sourcePath ?? '').includes('node:internal')), 'node:internal frame leaked');
    assert.deepStrictEqual(
      s.frames.filter((f) => /^(global.)?total$/.test(f.name)).length,
      3,
    );
    const items = local(s, s.frames[s.frames.length - 1]?.name ?? '', 'items');
    const alias = local(s, s.frames[s.frames.length - 1]?.name ?? '', 'alias');
    assert.ok(items.to?.startsWith('id:'), `items key ${String(items.to)}`);
    assert.strictEqual(items.to, alias.to, 'items and alias must be the same object');
    const nodes = nodesOfType(s, 'Node');
    assert.ok(nodes.length >= 3, `expected Node objects, got ${nodes.length}`);
    for (const n of nodes) assert.ok(n.stable && n.key.startsWith('id:'), `Node ${n.key} not stable`);
    assert.ok(s.stats.ms < 3000, `capture took ${s.stats.ms} ms`);
    assert.ok(api.panelVisible(), 'panel did not open on pause');
    timings['node'] = (timings['node'] ?? []).concat(s.stats.ms);
    console.log(
      `[runsight] node capture ms=${s.stats.ms} requests=${s.stats.requests} frames=${s.frames.map((f) => f.name).join(',')}`,
    );
  });

  test('History: back moves one step, live returns to the last', async () => {
    await runToDepthThree(
      {
        type: 'debugpy',
        request: 'launch',
        name: 'Runsight history',
        program: '${workspaceFolder}/sample.py',
        python: PYTHON,
        console: 'internalConsole',
        stopOnEntry: true,
        justMyCode: true,
      },
      'sample.py',
      17,
    );
    const h = (): { cursor: number; count: number } => {
      const x = api.history();
      assert.ok(x);
      return { cursor: x.cursor, count: x.items.length };
    };
    const start = h();
    assert.ok(start.count >= 3, `expected several pauses, got ${start.count}`);
    assert.strictEqual(start.cursor, start.count - 1);
    await vscode.commands.executeCommand('runsight.back');
    assert.strictEqual(h().cursor, start.count - 2);
    await vscode.commands.executeCommand('runsight.back');
    assert.strictEqual(h().cursor, start.count - 3);
    await vscode.commands.executeCommand('runsight.forward');
    assert.strictEqual(h().cursor, start.count - 2);
    await vscode.commands.executeCommand('runsight.live');
    assert.strictEqual(h().cursor, start.count - 1);
  });

  suiteTeardown(() => {
    console.log(`[runsight] timings ${JSON.stringify(timings)}`);
  });
});
