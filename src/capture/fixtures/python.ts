import { v } from './fakeDap';
import type { FakeSession } from './fakeDap';

const SP = '/work/sample.py';
const frame = (id: number, name: string, line: number, path = SP): Record<string, unknown> => ({
  id,
  name,
  line,
  source: { name: path.split('/').pop(), path },
});

const localsScopes = (ref: number): unknown[] => [
  { name: 'Locals', variablesReference: ref, presentationHint: 'locals', expensive: false },
  { name: 'Globals', variablesReference: ref + 500, expensive: false },
];

/** Ids that the probe returns, by evaluateName. */
export const PY_IDS: Record<string, string> = {
  lst: '1001',
  d: '1002',
  n1: '2001',
  alias: '2001',
  'n1.next': '2002',
  'alias.next': '2002',
  'n1.next.next': '2003',
  'n1.next.next.next': '2004',
};

const specials = (ref: number): Record<string, unknown> => v('special variables', '', '', ref);

export function pythonSession(): FakeSession {
  return {
    stackFrames: [
      frame(1, 'fact', 4),
      frame(2, 'fact', 4),
      frame(3, 'fact', 4),
      frame(4, '<module>', 30),
      frame(5, 'run_path', 10, '/usr/lib/python3.12/runpy.py'),
      frame(6, 'x', 1, 'C:\\Python312\\lib\\python3.12\\site-packages\\debugpy\\launcher.py'),
    ],
    scopes: { 1: localsScopes(100), 2: localsScopes(200), 3: localsScopes(300), 4: localsScopes(400) },
    variables: {
      100: [v('n', '1', 'int', 0, 'n'), v('(return) fact', 'None', 'NoneType'), v('__name__', "'x'", 'str')],
      200: [v('n', '2', 'int', 0, 'n')],
      300: [v('n', '3', 'int', 0, 'n')],
      400: [
        v('special variables', '', '', 410),
        v('lst', '[3, 1, 2]', 'list', 11, 'lst'),
        v('d', "{'a': 1, 'b': 2}", 'dict', 12, 'd'),
        v('n1', '<Node object at 0x1>', 'Node', 13, 'n1'),
        v('alias', '<Node object at 0x1>', 'Node', 14, 'alias'),
        v('helper', '<function helper>', 'function', 15, 'helper'),
        v('os', "<module 'os'>", 'module', 16, 'os'),
        v('title', 'x'.repeat(200), 'str', 0, 'title'),
      ],
      410: [v('hidden', '1', 'int')],
      11: [
        specials(111),
        v('0', '3', 'int', 0, 'lst[0]'),
        v('1', '1', 'int', 0, 'lst[1]'),
        v('2', '2', 'int', 0, 'lst[2]'),
        v('len()', '3', 'int'),
      ],
      12: [specials(112), v("'a'", '1', 'int', 0, "d['a']"), v("'b'", '2', 'int', 0, "d['b']")],
      13: [
        specials(113),
        v('value', '1', 'int', 0, 'n1.value'),
        v('next', '<Node object at 0x2>', 'Node', 23, 'n1.next'),
      ],
      14: [
        v('value', '1', 'int', 0, 'alias.value'),
        v('next', '<Node object at 0x2>', 'Node', 24, 'alias.next'),
      ],
      23: [
        v('value', '2', 'int', 0, 'n1.next.value'),
        v('next', '<Node object at 0x3>', 'Node', 33, 'n1.next.next'),
      ],
      24: [v('value', '2', 'int')],
      33: [
        v('value', '3', 'int', 0, 'n1.next.next.value'),
        v('next', '<Node object at 0x4>', 'Node', 43, 'n1.next.next.next'),
      ],
      43: [v('value', '4', 'int', 0), v('next', 'None', 'NoneType')],
    },
    evaluate: (expression) => {
      const one = (part: string): string => {
        const m = /^id\((.*)\)$/.exec(part);
        const id = m && m[1] !== undefined ? PY_IDS[m[1]] : undefined;
        if (id === undefined) throw new Error('NameError');
        return id;
      };
      const list = /^\[(.*)\]$/.exec(expression);
      return list && list[1] !== undefined ? `[${list[1].split(', ').map(one).join(', ')}]` : one(expression);
    },
  };
}
