import { describe, expect, it } from 'vitest';
import type { StackFrame, Variable } from './dap';
import { isHiddenVariable, isUserFrame, pickLocalScopes } from './filters';

const frame = (over: Partial<StackFrame> = {}): StackFrame => ({
  id: 1,
  name: 'f',
  line: 1,
  source: { name: 'a.py', path: '/work/a.py' },
  ...over,
});

describe('isUserFrame', () => {
  it('accepts ordinary user code', () => {
    expect(isUserFrame(frame())).toBe(true);
    expect(isUserFrame(frame({ name: '<anonymous>', source: { path: 'C:\\w\\sample.js' } }))).toBe(true);
  });

  it('rejects label and subtle frames and deemphasized sources', () => {
    expect(isUserFrame(frame({ presentationHint: 'label' }))).toBe(false);
    expect(isUserFrame(frame({ presentationHint: 'subtle' }))).toBe(false);
    expect(isUserFrame(frame({ presentationHint: 'normal' }))).toBe(true);
    expect(isUserFrame(frame({ source: { path: '/a.js', presentationHint: 'deemphasize' } }))).toBe(false);
  });

  it.each([
    'node:internal/modules/cjs/loader',
    '<node_internals>/internal/modules/run_main',
    'C:\\x\\node_internals\\a.js',
    '/venv/lib/python3.12/site-packages/x.py',
    '/usr/lib/python3/dist-packages/x.py',
    'C:\\Python312\\Lib\\Python3.12\\runpy.py',
    '/usr/lib/python3.12/runpy.py',
    'C:\\Python312\\LIB\\PYTHON312\\x.py',
  ])('rejects library path %s', (path) => {
    expect(isUserFrame(frame({ source: { path } }))).toBe(false);
  });

  it('frames without a source need a non-empty name', () => {
    expect(isUserFrame({ id: 1, name: 'g', line: 1 })).toBe(true);
    expect(isUserFrame({ id: 1, name: '', line: 1 })).toBe(false);
  });
});

describe('pickLocalScopes', () => {
  const s = (name: string, extra: Record<string, unknown> = {}) => ({ name, variablesReference: 1, ...extra });

  it('keeps locals by hint or Local/Block name', () => {
    const picked = pickLocalScopes([
      s('Locals', { presentationHint: 'locals' }),
      s('Local: build'),
      s('block'),
      s('Closure'),
      s('Anything', { presentationHint: 'locals' }),
    ]);
    expect(picked.map((x) => x.name)).toEqual(['Locals', 'Local: build', 'block', 'Anything']);
  });

  it('never keeps Global, Script, Module or expensive scopes', () => {
    const picked = pickLocalScopes([
      s('Global'),
      s('Globals', { presentationHint: 'locals' }),
      s('Script'),
      s('Module'),
      s('Local: x', { expensive: true }),
    ]);
    expect(picked).toEqual([]);
  });
});

describe('isHiddenVariable', () => {
  const v = (name: string, type?: string): Variable =>
    type === undefined ? { name, value: '', variablesReference: 0 } : { name, value: '', type, variablesReference: 0 };

  it('hides group names, internals and dunders', () => {
    for (const n of [
      'special variables',
      'function variables',
      'class variables',
      'protected variables',
      '[[Prototype]]',
      '__proto__',
      '[[Scopes]]',
      '[[FunctionLocation]]',
      '[[Entries]]',
      '__name__',
      '__file__',
    ]) {
      expect(isHiddenVariable(v(n))).toBe(true);
    }
  });

  it('hides function-like types, case-sensitively', () => {
    for (const t of ['function', 'module', 'type', 'builtin_function_or_method', 'method', 'Function']) {
      expect(isHiddenVariable(v('x', t))).toBe(true);
    }
    expect(isHiddenVariable(v('x', 'FUNCTION'))).toBe(false);
  });

  it('keeps ordinary variables', () => {
    expect(isHiddenVariable(v('count', 'int'))).toBe(false);
    expect(isHiddenVariable(v('_private'))).toBe(false);
    expect(isHiddenVariable(v('__x'))).toBe(false);
    expect(isHiddenVariable(v('return_value', 'int'))).toBe(false);
  });
});
