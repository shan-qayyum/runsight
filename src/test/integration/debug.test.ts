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

  /** Run "Draw This File" on a workspace file and return the first snapshot it produces. */
  async function drawFileSnapshot(file: string): Promise<Snapshot> {
    const uri = vscode.Uri.file(path.join(folder().uri.fsPath, file));
    await vscode.window.showTextDocument(uri);
    const before = api.lastSnapshot();
    await vscode.commands.executeCommand('runsight.drawFile');
    await waitFor('a snapshot from Draw This File', () => {
      const s = api.lastSnapshot();
      return s !== null && s !== before;
    });
    await api.idle();
    const s = api.lastSnapshot();
    assert.ok(s);
    assert.ok(api.panelVisible(), 'panel is not open');
    return s;
  }

  /** 1-based number of the first line that is neither blank nor a comment. */
  async function firstCodeLine(file: string): Promise<number> {
    const doc = await vscode.workspace.openTextDocument(path.join(folder().uri.fsPath, file));
    for (let i = 0; i < doc.lineCount; i += 1) {
      const text = doc.lineAt(i).text.trim();
      if (text !== '' && !text.startsWith('#') && !text.startsWith('//')) return i + 1;
    }
    throw new Error(`no code in ${file}`);
  }

  test('Draw This File (Python): no breakpoints, pauses at the first line', async () => {
    assert.strictEqual(vscode.debug.breakpoints.length, 0, 'a breakpoint leaked from another test');
    const s = await drawFileSnapshot('sample.py');
    assert.strictEqual(s.sessionType, 'debugpy');
    assert.strictEqual(vscode.debug.activeDebugSession?.name, 'Runsight: sample.py');
    const top = s.frames[0];
    assert.ok(top);
    assert.strictEqual(top.name, '<module>');
    assert.ok((top.sourcePath ?? '').toLowerCase().endsWith('sample.py'), `source ${String(top.sourcePath)}`);
    assert.strictEqual(top.line, await firstCodeLine('sample.py'));
  });

  /** 1-based line of the first line of `file` that reads `statement`. */
  async function lineOf(file: string, statement: string): Promise<number> {
    const doc = await vscode.workspace.openTextDocument(path.join(folder().uri.fsPath, file));
    const i = doc.getText().split(/\r?\n/).indexOf(statement);
    assert.ok(i >= 0, `${statement} not found in ${file}`);
    return i + 1;
  }

  async function assertNoBreakpointLeftIn(file: string): Promise<void> {
    const left = (): number =>
      vscode.debug.breakpoints.filter(
        (b) => b instanceof vscode.SourceBreakpoint && b.location.uri.fsPath.toLowerCase().endsWith(file),
      ).length;
    await waitFor(`the temporary breakpoint in ${file} to go`, () => left() === 0, 5000);
    assert.strictEqual(left(), 0);
  }

  async function assertDrawsFirstStatement(file: string, statement: string): Promise<void> {
    assert.strictEqual(vscode.debug.breakpoints.length, 0, 'a breakpoint leaked from another test');
    const s = await drawFileSnapshot(file);
    assert.ok(/node/.test(s.sessionType), `sessionType ${s.sessionType}`);
    assert.strictEqual(s.seq, 0, 'there was an earlier pause');
    const top = s.frames[0];
    assert.ok(top);
    assert.strictEqual(top.name, '<module>');
    assert.ok((top.sourcePath ?? '').toLowerCase().endsWith(file), `source ${String(top.sourcePath)}`);
    assert.strictEqual(top.line, await lineOf(file, statement));
    await assertNoBreakpointLeftIn(file);
  }

  test('Draw This File (JavaScript): no breakpoints, pauses at the first statement', async () => {
    await assertDrawsFirstStatement('sample.js', 'const items = [3, 1, 2];');
  });

  test('Draw This File (JavaScript): an unused class first does not hide the program', async () => {
    await assertDrawsFirstStatement('class-first.js', "const queue = ['ana', 'bo'];");
  });

  test('Draw This File (TypeScript): no breakpoints, pauses at the first statement', async () => {
    await assertDrawsFirstStatement('orders.ts', 'const cart: Cart = { items: [], total: 0 };');
  });

  test('Draw This File (TypeScript) with a breakpoint: pauses in the function', async () => {
    const uri = vscode.Uri.file(path.join(folder().uri.fsPath, 'orders.ts'));
    const line = await lineOf('orders.ts', '  return cart; // DRAW_HERE');
    const bp = new vscode.SourceBreakpoint(new vscode.Location(uri, new vscode.Position(line - 1, 0)));
    vscode.debug.addBreakpoints([bp]);
    try {
      const s = await drawFileSnapshot('orders.ts');
      assert.strictEqual(s.frames[0]?.name, 'addItem');
      assert.strictEqual(s.frames[0]?.line, line);
      assert.strictEqual(s.seq, 0, 'there was a pause before the breakpoint');
    } finally {
      vscode.debug.removeBreakpoints([bp]);
    }
  });

  test('Draw This File with a breakpoint: runs to it instead of stopping on entry', async () => {
    const uri = vscode.Uri.file(path.join(folder().uri.fsPath, 'sample.py'));
    const bp = new vscode.SourceBreakpoint(new vscode.Location(uri, new vscode.Position(15, 0)));
    vscode.debug.addBreakpoints([bp]);
    try {
      const s = await drawFileSnapshot('sample.py');
      assert.strictEqual(s.frames[0]?.name, 'total');
      assert.strictEqual(s.frames[0]?.line, 16);
      assert.strictEqual(s.seq, 0, 'there was a pause before the breakpoint');
    } finally {
      vscode.debug.removeBreakpoints([bp]);
    }
  });

  test('Draw This File: a run that never pauses says so instead of "Starting"', async () => {
    const uri = vscode.Uri.file(path.join(folder().uri.fsPath, 'never-pauses.py'));
    const bp = new vscode.SourceBreakpoint(new vscode.Location(uri, new vscode.Position(4, 0)));
    vscode.debug.addBreakpoints([bp]);
    try {
      await vscode.window.showTextDocument(uri);
      const before = api.lastSnapshot();
      await vscode.commands.executeCommand('runsight.drawFile');
      await waitFor('the session to start', () => vscode.debug.activeDebugSession !== undefined, 20000);
      await waitFor('the session to end', () => vscode.debug.activeDebugSession === undefined, 30000);
      await api.idle();
      // A new session clears the previous picture (null); anything else would be a new drawing.
      const now = api.lastSnapshot();
      assert.ok(now === null || now === before, 'something was drawn although the program never paused');
      assert.strictEqual(api.statusMessage(), 'The program finished without pausing, so there is nothing to draw.');
    } finally {
      vscode.debug.removeBreakpoints([bp]);
    }
  });

  test('A crash says what went wrong; a breakpoint stop does not', async () => {
    const uri = vscode.Uri.file(path.join(folder().uri.fsPath, 'crash.py'));
    const line = await lineOf('crash.py', '    out = {}');
    const bp = new vscode.SourceBreakpoint(new vscode.Location(uri, new vscode.Position(line - 1, 0)));
    vscode.debug.addBreakpoints([bp]);
    try {
      const first = await drawFileSnapshot('crash.py');
      assert.strictEqual(first.stop?.reason, 'breakpoint');
      assert.strictEqual(first.stop?.error, undefined);
      await vscode.commands.executeCommand('workbench.action.debug.continue');
      await waitFor('the pause at the crash', () => api.lastSnapshot()?.stop?.reason === 'exception');
      await api.idle();
      const last = api.lastSnapshot();
      assert.strictEqual(last?.stop?.reason, 'exception');
      assert.ok(last.stop.error?.includes('ZeroDivisionError'), `error ${String(last.stop.error)}`);
      assert.strictEqual(last.frames[0]?.name, 'average');
    } finally {
      vscode.debug.removeBreakpoints([bp]);
    }
  });

  test('Draw This File while another session has focus still removes its breakpoint', async () => {
    const other = await vscode.debug.startDebugging(folder(), {
      type: 'debugpy',
      request: 'launch',
      name: 'Other session',
      program: '${workspaceFolder}/sample.py',
      python: PYTHON,
      console: 'internalConsole',
      stopOnEntry: true,
    });
    assert.ok(other, 'the other session did not start');
    await waitFor('the other session to pause', () => vscode.debug.activeStackItem instanceof vscode.DebugStackFrame);
    await api.idle();
    await assertDrawsFirstStatement('sample.js', 'const items = [3, 1, 2];');
  });

  test('Draw This File clicked twice starts one program', async () => {
    const uri = vscode.Uri.file(path.join(folder().uri.fsPath, 'sample.py'));
    await vscode.window.showTextDocument(uri);
    const started: string[] = [];
    const listener = vscode.debug.onDidStartDebugSession((s) => started.push(s.name));
    try {
      const before = api.lastSnapshot();
      await Promise.all([
        vscode.commands.executeCommand('runsight.drawFile'),
        vscode.commands.executeCommand('runsight.drawFile'),
      ]);
      await waitFor('a snapshot', () => api.lastSnapshot() !== null && api.lastSnapshot() !== before);
      await sleep(3000);
      await api.idle();
      assert.deepStrictEqual(started, ['Runsight: sample.py']);
    } finally {
      listener.dispose();
    }
  });

  test('Draw This File that fails to start keeps the paused picture on screen', async () => {
    const paused = await drawFileSnapshot('sample.py');
    assert.strictEqual(api.statusMessage(), '');
    // A provider that answers undefined cancels the launch, so startDebugging resolves false.
    const veto = vscode.debug.registerDebugConfigurationProvider('debugpy', {
      resolveDebugConfiguration: () => undefined,
    });
    try {
      await vscode.window.showTextDocument(vscode.Uri.file(path.join(folder().uri.fsPath, 'crash.py')));
      await vscode.commands.executeCommand('runsight.drawFile');
      assert.strictEqual(api.lastSnapshot(), paused);
      assert.strictEqual(api.statusMessage(), '', 'the picture was replaced by a status message');
    } finally {
      veto.dispose();
    }
  });

  suiteTeardown(() => {
    console.log(`[runsight] timings ${JSON.stringify(timings)}`);
  });
});
