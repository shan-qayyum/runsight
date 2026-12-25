import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import type * as vscode from 'vscode';
import {
  addTemporaryBreakpoint,
  buildLaunchConfig,
  declarationRanges,
  firstRunnableLine,
  isSameFile,
  isSupportedLanguage,
  LAUNCH_MARK,
  retryWhileUndefined,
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
  it('accepts python and javascript only', () => {
    expect(isSupportedLanguage('python')).toBe(true);
    expect(isSupportedLanguage('javascript')).toBe(true);
    expect(isSupportedLanguage('typescript')).toBe(false);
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
      },
    };
    const temp = addTemporaryBreakpoint(vs as unknown as typeof vscode, {} as vscode.Uri, 3, 'mine');
    const root = { configuration: { [LAUNCH_MARK]: 'mine' } };
    const child = { configuration: {}, parentSession: root };
    const other = { configuration: { [LAUNCH_MARK]: 'other' } };
    const listening = () => stack.listeners.size + terminate.listeners.size;
    return { breakpoints, stack, terminate, temp, root, child, other, listening, DebugStackFrame };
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
