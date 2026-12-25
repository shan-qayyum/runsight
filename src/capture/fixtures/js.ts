import { v } from './fakeDap';
import type { FakeSession } from './fakeDap';

/** js-debug shaped: Node internal frames, Local/Script/Global scopes, `__proto__` entries. */
export function jsSession(): FakeSession {
  const user = (id: number, name: string, line: number): Record<string, unknown> => ({
    id,
    name,
    line,
    source: { name: 'sample.js', path: 'C:\\w\\sample.js' },
  });
  const internal = (id: number, name: string, path: string): Record<string, unknown> => ({
    id,
    name,
    line: 1,
    source: { name: path, path },
  });
  return {
    stackFrames: [
      user(1, 'build', 5),
      user(2, '<anonymous>', 20),
      internal(3, 'Module._compile', 'node:internal/modules/cjs/loader'),
      internal(4, 'wrapModuleLoad', '<node_internals>/internal/modules/cjs/loader'),
      { id: 5, name: 'deemph', line: 1, source: { name: 'x', path: 'C:\\w\\x.js', presentationHint: 'deemphasize' } },
      { id: 6, name: 'asyncLabel', line: 1, presentationHint: 'label' },
    ],
    scopes: {
      1: [
        { name: 'Local: build', variablesReference: 100, expensive: false },
        { name: 'Script', variablesReference: 101, expensive: false },
        { name: 'Global', variablesReference: 102, expensive: true },
      ],
      2: [
        { name: 'Local: <anonymous>', variablesReference: 200, expensive: false },
        { name: 'Block', variablesReference: 201, expensive: false },
        { name: 'Global', variablesReference: 202, expensive: false },
      ],
    },
    variables: {
      100: [v('head', 'Node {value: 1}', 'Object', 11, 'head'), v('count', '3', 'number', 0, 'count')],
      200: [v('a', 'Node {next: Node}', 'Object', 21, 'a')],
      201: [v('i', '0', 'number', 0, 'i')],
      11: [
        v('value', '1', 'number', 0, 'head.value'),
        v('next', 'Node {value: 2}', 'Object', 12, 'head.next'),
        v('[[Prototype]]', 'Object', 'Object', 13),
      ],
      12: [v('value', '2', 'number', 0), v('__proto__', 'Object', 'Object', 14)],
      21: [v('next', 'Node {next: Node}', 'Object', 21, 'a.next')],
      101: [v('shouldNotBeSeen', '1', 'number')],
      102: [v('shouldNotBeSeenEither', '1', 'number')],
      202: [v('alsoNot', '1', 'number')],
    },
    evaluate: (expression) => {
      if (expression.includes('(a)') || expression.includes('(a.next)')) return '7';
      if (expression.includes('(head)')) return '1';
      if (expression.includes('(head.next)')) return '2';
      return '-1';
    },
  };
}

/** Variables js-debug lists for the top frame of a CommonJS file (Node's module wrapper). */
const wrapperLocals = (): Record<string, unknown>[] => [
  v('__dirname', "'C:\\\\w'", 'string', 0, '__dirname'),
  v('__filename', "'C:\\\\w\\\\sample.js'", 'string', 0, '__filename'),
  v('exports', '{}', 'Object', 30, 'exports'),
  v('module', 'Module {id: ., path: C:\\w, exports: {…}}', 'Module', 31, 'module'),
  v('require', 'ƒ require(path) {}', 'function', 32, 'require'),
  v('this', '{}', 'Object', 30, 'this'),
];

const wrapperChildren = (): Record<number, unknown> => ({
  30: [],
  31: [v('paths', '(1) [\'C:\\\\node_modules\']', 'Array', 33, 'module.paths')],
  33: [v('0', "'C:\\\\node_modules'", 'string')],
});

const stackFile = { name: 'sample.js', path: 'C:\\w\\sample.js' };

/** A CommonJS file paused inside `total`, called from a class method, called from the top level. */
export function commonJsSession(): FakeSession {
  return {
    stackFrames: [
      { id: 1, name: 'global.total', line: 3, source: stackFile },
      { id: 2, name: 'Customer.addOrder', line: 8, source: stackFile },
      { id: 3, name: '<anonymous>', line: 14, source: stackFile },
    ],
    scopes: {
      1: [{ name: 'Local: total', variablesReference: 10, expensive: false }],
      2: [{ name: 'Local: addOrder', variablesReference: 20, expensive: false }],
      3: [{ name: 'Local: <anonymous>', variablesReference: 40, expensive: false }],
    },
    variables: {
      10: [v('module', "'billing'", 'string', 0, 'module'), v('this', 'Till {n: 1}', 'Till', 11, 'this')],
      11: [v('n', '1', 'number')],
      20: [v('order', '5', 'number', 0, 'order')],
      40: [...wrapperLocals(), v('items', '(1) [4]', 'Array', 50, 'items')],
      50: [v('0', '4', 'number')],
      ...wrapperChildren(),
    },
    evaluate: () => '-1',
  };
}

/** An ES module has no wrapper: its top frame lists only its own bindings. */
export function esModuleSession(): FakeSession {
  return {
    stackFrames: [{ id: 1, name: '<anonymous>', line: 4, source: { name: 'main.mjs', path: 'C:\\w\\main.mjs' } }],
    scopes: { 1: [{ name: 'Module', variablesReference: 9 }, { name: 'Local: <anonymous>', variablesReference: 10 }] },
    variables: { 10: [v('this', 'undefined', 'undefined'), v('total', '4', 'number', 0, 'total')] },
    evaluate: () => '-1',
  };
}
