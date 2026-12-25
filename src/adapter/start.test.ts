import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import type * as vscode from 'vscode';
import {
  addTemporaryBreakpoint,
  buildLaunchConfig,
  declarationRanges,
  drawFile,
  firstRunnableLine,
  isSameFile,
  isSupportedLanguage,
  LAUNCH_MARK,
  PendingStart,
  singleStart,
  readNodeVersion,
  retryWhileUndefined,
  typeOnlyRanges,
  typeScriptNodeProblem,
} from './start';

const root = path.join(path.sep, 'work', 'project');
const py = path.join(root, 'sub', 'main.py');
const js = path.join(root, 'sub', 'main.js');

describe('buildLaunchConfig', () => {
  it('builds a debugpy launch config for Python', () => {
    expect(
      buildLaunchConfig({ languageId: 'python', filePath: py, workspaceFolderPath: root, hasBreakpointsInFile: false }),
    ).toEqual({
      type: 'debugpy',
      request: 'launch',
      name: 'Runsight: main.py',
      program: py,
      cwd: root,
      console: 'internalConsole',
      justMyCode: true,
      stopOnEntry: true,
    });
  });

  it('builds a node launch config for JavaScript', () => {
    expect(
      buildLaunchConfig({ languageId: 'javascript', filePath: js, workspaceFolderPath: root, hasBreakpointsInFile: false }),
    ).toEqual({
      type: 'node',
      request: 'launch',
      name: 'Runsight: main.js',
      program: js,
      cwd: root,
      console: 'internalConsole',
      skipFiles: ['<node_internals>/**'],
      stopOnEntry: true,
    });
  });

  it('builds the node launch config for TypeScript too', () => {
    const ts = path.join(root, 'sub', 'main.ts');
    const input = { filePath: ts, workspaceFolderPath: root, hasBreakpointsInFile: false };
    expect(buildLaunchConfig({ ...input, languageId: 'typescript' })).toEqual(
      buildLaunchConfig({ ...input, languageId: 'javascript' }),
    );
  });

  it('uses the directory of the file as cwd outside a workspace folder', () => {
    for (const [languageId, filePath] of [
      ['python', py],
      ['javascript', js],
    ] as const) {
      const c = buildLaunchConfig({ languageId, filePath, workspaceFolderPath: undefined, hasBreakpointsInFile: false });
      expect(c.cwd).toBe(path.join(root, 'sub'));
    }
  });

  it('runs to the breakpoints instead of stopping on entry when the file has some', () => {
    for (const [languageId, filePath] of [
      ['python', py],
      ['javascript', js],
    ] as const) {
      const c = buildLaunchConfig({ languageId, filePath, workspaceFolderPath: root, hasBreakpointsInFile: true });
      expect(c.stopOnEntry).toBe(false);
    }
  });
});

describe('isSupportedLanguage', () => {
  it('accepts python, javascript and typescript only', () => {
    expect(isSupportedLanguage('python')).toBe(true);
    expect(isSupportedLanguage('javascript')).toBe(true);
    expect(isSupportedLanguage('typescript')).toBe(true);
    expect(isSupportedLanguage('typescriptreact')).toBe(false);
    expect(isSupportedLanguage('plaintext')).toBe(false);
  });
});

describe('isSameFile', () => {
  it('matches equal paths and rejects different files', () => {
    expect(isSameFile(py, path.join(root, 'sub', '.', 'main.py'), 'linux')).toBe(true);
    expect(isSameFile(py, js, 'linux')).toBe(false);
  });

  it('ignores letter case on Windows only', () => {
    expect(isSameFile('C:\\a\\Main.py', 'c:\\a\\main.py', 'win32')).toBe(true);
    expect(isSameFile('/a/Main.py', '/a/main.py', 'linux')).toBe(false);
  });
});

describe('firstRunnableLine', () => {
  it('skips the class and both functions of sample.js and picks `const items`', () => {
    const lines = readFileSync('test-workspace/sample.js', 'utf8').split(/\r?\n/);
    const declarations = [
      { start: 0, end: 5 },
      { start: 7, end: 13 },
      { start: 15, end: 20 },
    ];
    expect(firstRunnableLine(lines, declarations)).toBe(lines.indexOf('const items = [3, 1, 2];'));
    expect(firstRunnableLine(lines, declarations)).toBe(22);
  });

  it('skips blank lines, line comments and block comments', () => {
    expect(firstRunnableLine(['', '  // a', '/*', 'const no = 1;', '*/', '/* b */', 'go();'], [])).toBe(6);
  });

  it('counts code that follows the end of a block comment', () => {
    expect(firstRunnableLine(['/*', ' text */ go();'], [])).toBe(1);
    expect(firstRunnableLine(['/* a */ /* b', '*/ // c', '/* d */ go();'], [])).toBe(2);
  });

  it("counts 'use strict' as runnable and never picks a shebang line", () => {
    expect(firstRunnableLine(["'use strict';", 'class A {}'], [{ start: 1, end: 1 }])).toBe(0);
    expect(firstRunnableLine(['#!/usr/bin/env node', 'go();'], [])).toBe(1);
  });

  it('is not confused by comment marks inside a declaration', () => {
    const lines = ['function f() {', "  return 'src/*';", '}', 'f();'];
    expect(firstRunnableLine(lines, [{ start: 0, end: 2 }])).toBe(3);
  });

  it('returns null when nothing is runnable', () => {
    expect(firstRunnableLine(['class A {', '}', '// end', ''], [{ start: 0, end: 1 }])).toBeNull();
    expect(firstRunnableLine([], [])).toBeNull();
  });
});

describe('declarationRanges', () => {
  const CLASS = 4;
  const FUNCTION = 11;
  const CONSTANT = 13;
  const range = (start: number, end: number) => ({ start: { line: start }, end: { line: end } });
  const lines = ['class A {', '}', 'async function f() {', '}', 'const items = [', '];', 'items.map(() => 1);'];

  it('takes classes and functions from DocumentSymbol results, not variables', () => {
    const symbols = [
      { kind: CLASS, range: range(0, 1), selectionRange: range(0, 0) },
      { kind: FUNCTION, range: range(2, 3), selectionRange: range(2, 2) },
      { kind: CONSTANT, range: range(4, 5), selectionRange: range(4, 4) },
    ];
    expect(declarationRanges(symbols, lines, [CLASS, FUNCTION])).toEqual([
      { start: 0, end: 1 },
      { start: 2, end: 3 },
    ]);
  });

  it('takes them from SymbolInformation results too', () => {
    const symbols = [
      { kind: CLASS, location: { range: range(0, 1) } },
      { kind: CONSTANT, location: { range: range(4, 5) } },
    ];
    expect(declarationRanges(symbols, lines, [CLASS, FUNCTION])).toEqual([{ start: 0, end: 1 }]);
  });

  it('ignores function symbols that are not declarations, such as callbacks', () => {
    const symbols = [{ kind: FUNCTION, range: range(6, 6), selectionRange: range(6, 6) }];
    expect(declarationRanges(symbols, lines, [CLASS, FUNCTION])).toEqual([]);
  });
});

// Symbol kinds are the ones VS Code 1.143.1's TypeScript outline reported for each form.
describe('typeOnlyRanges', () => {
  const MODULE = 1;
  const CLASS = 4;
  const ENUM = 9;
  const INTERFACE = 10;
  const FUNCTION = 11;
  const VARIABLE = 12;
  const symbol = (kind: number, start: number, end = start) => {
    const range = { start: { line: start }, end: { line: end } };
    return { kind, range, selectionRange: { start: range.start, end: range.start } };
  };
  const entry = (lines: string[], symbols: ReturnType<typeof symbol>[]) =>
    firstRunnableLine(lines, [
      ...declarationRanges(symbols, lines, [CLASS, FUNCTION]),
      ...typeOnlyRanges(symbols, lines),
    ]);

  it.each([
    ['interface', INTERFACE, ['interface Item {', '  name: string;', '}']],
    ['exported default interface', INTERFACE, ['export default interface Item {}']],
    ['type alias', VARIABLE, ['type Cart = { items: string[] };']],
    ['multi-line type alias', VARIABLE, ['export type Id<T> =', '  | T', '  | number;']],
    ['declare const', VARIABLE, ['declare const injected: number;']],
    ['declare function', FUNCTION, ['declare function ext(a: string): void;']],
    ['declare class', CLASS, ['export declare class Ext {}']],
    ['declare module', MODULE, ["declare module 'm' {", '  export const z: number;', '}']],
    ['declare global', MODULE, ['declare global {', '  interface Window { q: 1 }', '}']],
    ['declare enum', ENUM, ['declare enum E { a }']],
    ['abstract class', CLASS, ['abstract class Base {', '  abstract run(): void;', '}']],
    ['exported abstract class', CLASS, ['export default abstract class Base {}']],
  ])('skips %s', (_, kind, declaration) => {
    const lines = [...declaration, 'go();'];
    expect(entry(lines, [symbol(kind, 0, declaration.length - 1)])).toBe(declaration.length);
  });

  it('skips type imports and type exports, which the outline does not list', () => {
    const lines = [
      "import type { A } from './a';",
      "import type * as b from './b';",
      "import type C from './c';",
      'import type {',
      '  D,',
      "} from './d';",
      'export type { A };',
      "export type * from './e';",
      'go();',
    ];
    expect(entry(lines, [])).toBe(8);
  });

  it('keeps runnable JavaScript runnable', () => {
    for (const [line, kind] of [
      ['const cart: Cart = { items: [] };', VARIABLE],
      ['type = 1;', VARIABLE],
      ['interface = 2;', VARIABLE],
      ['declare = 3;', VARIABLE],
      ['declare(4);', VARIABLE],
      ["import type from './type';", VARIABLE],
      ["import { type A, b } from './a';", VARIABLE],
      ['enum Color { Red }', ENUM],
    ] as const) {
      expect(entry([line], [symbol(kind, 0)]), line).toBe(0);
    }
  });

  it('picks the cart in orders.ts', () => {
    const lines = readFileSync('test-workspace/orders.ts', 'utf8').split(/\r?\n/);
    const at = (text: string) => lines.indexOf(text);
    const symbols = [
      symbol(INTERFACE, at('interface Item {'), at('interface Item {') + 3),
      symbol(VARIABLE, at('type Cart = { items: Item[]; total: number };')),
      symbol(FUNCTION, at('function addItem(cart: Cart, item: Item): Cart {'), at('function addItem(cart: Cart, item: Item): Cart {') + 4),
    ];
    expect(entry(lines, symbols)).toBe(at('const cart: Cart = { items: [], total: 0 };'));
  });
});

describe('typeScriptNodeProblem', () => {
  const answer = (text: string) => async () => text;

  it.each(['v22.18.0', 'v22.20.1', 'v23.6.0', 'v23.11.0', 'v24.0.0', 'v26.7.0', 'v26.0.0-nightly2026\n'])(
    'allows %s',
    async (version) => {
      expect(await typeScriptNodeProblem(answer(version))).toBeUndefined();
    },
  );

  it.each(['v18.20.0', 'v20.19.0', 'v22.17.1', 'v23.0.0', 'v23.5.0'])(
    'refuses %s, naming the needed and found versions',
    async (version) => {
      const message = await typeScriptNodeProblem(answer(`${version}\n`));
      expect(message).toContain('22.18');
      expect(message).toContain('23.6');
      expect(message).toContain(version);
    },
  );

  it('explains an answer it cannot read', async () => {
    const message = await typeScriptNodeProblem(answer('hello\n'));
    expect(message).toContain('22.18');
    expect(message).toContain('hello');
  });

  it('explains a missing node', async () => {
    const message = await typeScriptNodeProblem(() => readNodeVersion('runsight-no-such-node'));
    expect(message).toContain('22.18');
    expect(message).toContain('no "node" command');
  });

  it('explains another failure, such as a timeout', async () => {
    const message = await typeScriptNodeProblem(async () => {
      throw new Error('timed out');
    });
    expect(message).toContain('timed out');
  });

  it('reads the version of a real node', async () => {
    expect(await readNodeVersion(process.execPath)).toContain(process.version);
  });
});

describe('drawFile with a TypeScript file', () => {
  it('shows one message and does not launch when Node is too old', async () => {
    const messages: string[] = [];
    let launched = 0;
    let started = 0;
    const vs = {
      window: {
        activeTextEditor: {
          document: { languageId: 'typescript', uri: { scheme: 'file', fsPath: path.join(root, 'a.ts') }, isDirty: false },
        },
        showErrorMessage: async (m: string) => void messages.push(m),
      },
      debug: { startDebugging: async () => (launched += 1) > 0 },
    };
    const panel = { starting: () => (started += 1), failed: () => {}, log: () => {}, keep: () => {} };
    await drawFile(vs as unknown as typeof vscode, panel, async () => 'v20.1.0\n');
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('v20.1.0');
    expect(launched).toBe(0);
    expect(started).toBe(0);
  });
});

describe('addTemporaryBreakpoint', () => {
  function emitter<T>() {
    const listeners = new Set<(x: T) => void>();
    return {
      listeners,
      event: (l: (x: T) => void) => {
        listeners.add(l);
        return { dispose: () => listeners.delete(l) };
      },
      fire: (x: T) => [...listeners].forEach((l) => l(x)),
    };
  }

  function setup() {
    const breakpoints: unknown[] = [{ user: true }];
    const stack = emitter<unknown>();
    const terminate = emitter<unknown>();
    type Tracker = { onDidSendMessage(m: unknown): void };
    const factories = new Set<{ createDebugAdapterTracker(s: unknown): Tracker | undefined }>();
    class DebugStackFrame {
      constructor(readonly session: unknown) {}
    }
    const vs = {
      DebugStackFrame,
      SourceBreakpoint: class {
        constructor(readonly location: unknown) {}
      },
      Location: class {
        constructor(
          readonly uri: unknown,
          readonly position: unknown,
        ) {}
      },
      Position: class {
        constructor(
          readonly line: number,
          readonly character: number,
        ) {}
      },
      debug: {
        addBreakpoints: (b: unknown[]) => breakpoints.push(...b),
        removeBreakpoints: (b: unknown[]) => {
          for (const x of b) {
            const i = breakpoints.indexOf(x);
            if (i >= 0) breakpoints.splice(i, 1);
          }
        },
        onDidChangeActiveStackItem: stack.event,
        onDidTerminateDebugSession: terminate.event,
        registerDebugAdapterTrackerFactory: (_type: string, f: { createDebugAdapterTracker(s: unknown): Tracker }) => {
          factories.add(f);
          return { dispose: () => factories.delete(f) };
        },
      },
    };
    const temp = addTemporaryBreakpoint(vs as unknown as typeof vscode, {} as vscode.Uri, 3, 'mine');
    const root = { configuration: { [LAUNCH_MARK]: 'mine' } };
    const child = { configuration: {}, parentSession: root };
    const other = { configuration: { [LAUNCH_MARK]: 'other' } };
    const listening = () => stack.listeners.size + terminate.listeners.size + factories.size;
    /** Deliver a debug adapter event of `session` to whoever tracks it. */
    const dap = (session: unknown, event: string) =>
      [...factories].forEach((f) => f.createDebugAdapterTracker(session)?.onDidSendMessage({ type: 'event', event }));
    return { breakpoints, stack, terminate, temp, root, child, other, listening, dap, DebugStackFrame };
  }

  it('is removed at the first pause of its own launch, including a child session', () => {
    const t = setup();
    expect(t.breakpoints).toHaveLength(2);
    t.stack.fire(new t.DebugStackFrame(t.child));
    expect(t.breakpoints).toEqual([{ user: true }]);
    expect(t.listening()).toBe(0);
  });

  it('stays through a focused thread and another session pausing or ending', () => {
    const t = setup();
    t.stack.fire({ session: t.child, threadId: 1 });
    t.stack.fire(undefined);
    t.stack.fire(new t.DebugStackFrame(t.other));
    t.terminate.fire(t.other);
    expect(t.breakpoints).toHaveLength(2);
  });

  it('is removed when its launch reports a stop, whichever session has focus', () => {
    const t = setup();
    t.dap(t.child, 'stopped');
    expect(t.breakpoints).toEqual([{ user: true }]);
    expect(t.listening()).toBe(0);
  });

  it('stays when another session stops, or its own session reports something else', () => {
    const t = setup();
    t.dap(t.other, 'stopped');
    t.dap(t.child, 'output');
    expect(t.breakpoints).toHaveLength(2);
  });

  it('is removed when its session ends without pausing', () => {
    const t = setup();
    t.terminate.fire(t.root);
    expect(t.breakpoints).toEqual([{ user: true }]);
    expect(t.listening()).toBe(0);
  });

  it('is removed by dispose, once', () => {
    const t = setup();
    t.temp.dispose();
    t.temp.dispose();
    expect(t.breakpoints).toEqual([{ user: true }]);
    expect(t.listening()).toBe(0);
  });
});

describe('retryWhileUndefined', () => {
  function answers(...values: (string[] | undefined)[]) {
    let calls = 0;
    return { ask: async () => values[Math.min(calls++, values.length - 1)], calls: () => calls };
  }
  let waits = 0;
  const wait = async () => {
    waits += 1;
  };

  it('asks again until there is an answer, such as a provider that is still loading', async () => {
    const a = answers(undefined, undefined, ['x']);
    waits = 0;
    expect(await retryWhileUndefined(a.ask, 10, wait)).toEqual(['x']);
    expect(a.calls()).toBe(3);
    expect(waits).toBe(2);
  });

  it('takes an empty list as an answer', async () => {
    const a = answers([]);
    expect(await retryWhileUndefined(a.ask, 10, wait)).toEqual([]);
    expect(a.calls()).toBe(1);
  });

  it('gives up after the given number of attempts', async () => {
    const a = answers(undefined);
    waits = 0;
    expect(await retryWhileUndefined(a.ask, 4, wait)).toBeUndefined();
    expect(a.calls()).toBe(4);
    expect(waits).toBe(3);
  });
});

describe('PendingStart', () => {
  const session = (mark: string | undefined, parentSession?: unknown) =>
    ({ configuration: mark === undefined ? {} : { [LAUNCH_MARK]: mark }, parentSession }) as vscode.DebugSession;

  it('is over at the first stop of that launch, also in a child session', () => {
    const p = new PendingStart();
    p.begin('a');
    expect(p.pending).toBe(true);
    p.stopped(session(undefined, session('a')));
    expect(p.pending).toBe(false);
    // A later end is then an ordinary end, not a run that never paused.
    expect(p.ended(session('a'))).toBe(false);
  });

  it('ignores other sessions, including an older Runsight launch', () => {
    const p = new PendingStart();
    p.begin('b');
    p.stopped(session('a'));
    p.stopped(session(undefined));
    expect(p.ended(session('a'))).toBe(false);
    expect(p.ended(session(undefined))).toBe(false);
    expect(p.pending).toBe(true);
  });

  it('reports a launch that ended without stopping, once', () => {
    const p = new PendingStart();
    p.begin('a');
    expect(p.ended(session('a'))).toBe(true);
    expect(p.pending).toBe(false);
    expect(p.ended(session('a'))).toBe(false);
  });

  it('can be cancelled when the start fails', () => {
    const p = new PendingStart();
    p.begin('a');
    p.cancel();
    expect(p.pending).toBe(false);
  });
});

describe('singleStart', () => {
  it('refuses a second click while the first is still being handled', async () => {
    let runs = 0;
    let refused = 0;
    let finish = (): void => {};
    const click = singleStart(
      () => false,
      () => new Promise<void>((resolve) => ((runs += 1), (finish = resolve))),
      () => (refused += 1),
    );
    const first = click();
    await click();
    expect([runs, refused]).toEqual([1, 1]);
    finish();
    await first;
    void click();
    expect(runs).toBe(2);
  });

  it('refuses while a started program has not paused yet', async () => {
    let runs = 0;
    let refused = 0;
    const click = singleStart(
      () => true,
      async () => void (runs += 1),
      () => (refused += 1),
    );
    await click();
    expect([runs, refused]).toEqual([0, 1]);
  });

  it('accepts a new click after one that failed', async () => {
    let runs = 0;
    const click = singleStart(
      () => false,
      async () => {
        runs += 1;
        throw new Error('boom');
      },
      () => {},
    );
    await expect(click()).rejects.toThrow('boom');
    await expect(click()).rejects.toThrow('boom');
    expect(runs).toBe(2);
  });
});
