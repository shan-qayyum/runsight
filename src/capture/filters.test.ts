import { describe, expect, it } from 'vitest';
import type { StackFrame, Variable } from './dap';
import {
  displayFrameName,
  hideCommonJsWrapper,
  isCommonJsWrapper,
  isGlobalThis,
  isHiddenVariable,
  isUserFrame,
  pickLocalScopes,
} from './filters';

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
    'C:\\app\\node_modules\\express\\lib\\router\\layer.js',
    '/srv/app/node_modules/lodash/lodash.js',
    'c:\\App\\Node_Modules\\fakelib\\index.js',
  ])('rejects library path %s', (path) => {
    expect(isUserFrame(frame({ source: { path } }))).toBe(false);
  });

  it.each(['C:\\app\\node_modules_notes.js', '/srv/app/my_node_modules/x.js', 'C:\\app\\src\\modules\\orders.js'])(
    'keeps user code whose path only resembles a library folder: %s',
    (path) => {
      expect(isUserFrame(frame({ source: { path } }))).toBe(true);
    },
  );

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

describe('isGlobalThis', () => {
  const t = (over: Partial<Variable>): Variable => ({ name: 'this', value: '', variablesReference: 5, ...over });

  it('is true for a global `this` by type or by value text', () => {
    expect(isGlobalThis(t({ type: 'global' }))).toBe(true);
    expect(isGlobalThis(t({ type: 'Window' }))).toBe(true);
    expect(isGlobalThis(t({ type: 'globalThis' }))).toBe(true);
    expect(isGlobalThis(t({ value: 'global {global: global, clearImmediate: ƒ}' }))).toBe(true);
    expect(isGlobalThis(t({ value: 'Window {window: Window}' }))).toBe(true);
    expect(isGlobalThis(t({ value: 'GLOBAL' }))).toBe(true);
  });

  it('is false for a class instance, and for variables not named this', () => {
    expect(isGlobalThis(t({ type: 'Counter', value: 'Counter {n: 1}' }))).toBe(false);
    expect(isGlobalThis(t({ value: 'Object {a: 1}' }))).toBe(false);
    // A user class whose name merely starts with Global/Window must still be drawn.
    expect(isGlobalThis(t({ type: 'GlobalCounter', value: 'GlobalCounter {n: 1}' }))).toBe(false);
    expect(isGlobalThis(t({ value: 'WindowManager {open: 2}' }))).toBe(false);
    expect(isGlobalThis(t({ value: 'globalSettings' }))).toBe(false);
    expect(isGlobalThis({ name: 'g', value: 'global', type: 'global', variablesReference: 5 })).toBe(false);
  });
});

describe('CommonJS module wrapper', () => {
  const vars = (...names: string[]): Variable[] => names.map((name) => ({ name, value: '', variablesReference: 0 }));
  const WRAPPER = ['exports', 'module', '__filename', '__dirname'];

  it('is detected only when all four wrapper names are present', () => {
    expect(isCommonJsWrapper(vars(...WRAPPER, 'x'))).toBe(true);
    for (const missing of WRAPPER) {
      expect(isCommonJsWrapper(vars(...WRAPPER.filter((n) => n !== missing), 'require', 'this'))).toBe(false);
    }
  });

  it('drops the wrapper names, require and `this`, and keeps user variables in order', () => {
    const list = vars('a', 'this', 'exports', 'require', 'module', 'modules', '__filename', '__dirname', 'b');
    const before = JSON.stringify(list);
    expect(hideCommonJsWrapper(list).map((v) => v.name)).toEqual(['a', 'modules', 'b']);
    expect(JSON.stringify(list)).toBe(before);
  });

  it('leaves a partial set untouched, including a user variable called `module` and a `this`', () => {
    const list = vars('module', 'require', 'exports', 'this', 'x');
    expect(hideCommonJsWrapper(list)).toEqual(list);
  });
});

describe('displayFrameName', () => {
  it('strips only a leading `global.`', () => {
    expect(displayFrameName('global.total')).toBe('total');
    expect(displayFrameName('Customer.addOrder')).toBe('Customer.addOrder');
    expect(displayFrameName('app.global.run')).toBe('app.global.run');
    expect(displayFrameName('globalTotal')).toBe('globalTotal');
    expect(displayFrameName('<anonymous>')).toBe('<anonymous>');
    expect(displayFrameName('global.')).toBe('global.');
  });
});
