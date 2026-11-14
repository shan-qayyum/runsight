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
