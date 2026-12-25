// Shapes observed in real debugpy and js-debug sessions (VS Code 1.143.1).
import { v } from './fakeDap';
import type { FakeSession } from './fakeDap';

type Row = Record<string, unknown>;

/** One frame whose locals are `locals`; `variables` holds everything they point at. */
export function oneFrame(locals: Row[], variables: Record<number, unknown> = {}): FakeSession {
  return {
    stackFrames: [{ id: 1, name: '<module>', line: 3, source: { path: 'C:/app/m' } }],
    scopes: { 1: [{ name: 'Locals', variablesReference: 10, presentationHint: 'locals' }] },
    variables: { ...variables, 10: locals },
  };
}

const fn = (name: string): string => `<function ${name} at 0x000001E0>`;

/** A debugpy group row such as "function variables". */
export const group = (name: string, ref: number): Row => v(name, '', '', ref);

/**
 * debugpy moves function and class members of a list into groups. The group entries have no
 * evaluateName, and the function group also holds the list's own methods.
 */
export function pyFunctionList(): FakeSession {
  return oneFrame([v('fns', `[${fn('f1')}, 5, ${fn('<lambda>')}, <class 'Cls'>]`, 'list', 11, 'fns')], {
    11: [
      group('special variables', 90),
      group('function variables', 12),
      group('class variables', 13),
      v('1', '5', 'int', 0, 'fns[1]'),
      v('len()', '4', 'int', 0, 'len(fns)'),
    ],
    12: [
      v('append', '<built-in method append of list object>', 'builtin_function_or_method', 20),
      v('sort', '<built-in method sort of list object>', 'builtin_function_or_method', 21),
      v('0', fn('f1'), 'function', 22),
      v('2', fn('<lambda>'), 'function', 23),
    ],
    13: [v('3', "<class '__main__.Cls'>", 'ABCMeta', 24)],
  });
}

/** js-debug `new Map([['pen', item], ['ink', item]])`: index children, each with `key` and `value`. */
export function jsMap(): FakeSession {
  const entry = (i: number, key: string, ref: number): Row[] => [
    v('key', `'${key}'`, 'string', 0, `[...byName.entries()][${i}][0]`),
    v('value', `Item {name: '${key}'}`, 'Item', ref, `[...byName.entries()][${i}][1]`),
  ];
  return oneFrame([v('byName', 'Map(2) {size: 2, …}', 'Map', 11, 'byName')], {
    11: [
      v('0', '{"pen" => Item}', 'Object', 12, '[...byName.entries()][0]'),
      v('1', '{"ink" => Item}', 'Object', 13, '[...byName.entries()][1]'),
      v('size', '2', 'number', 0, 'byName.size'),
      v('[[Prototype]]', 'Map', 'Map', 99),
    ],
    12: entry(0, 'pen', 14),
    13: entry(1, 'ink', 15),
    14: [v('name', "'pen'", 'string')],
    15: [v('name', "'ink'", 'string')],
  });
}

/** js-debug `new Set(['new', item])`: index children, each with only `value`. */
export function jsSet(): FakeSession {
  return oneFrame([v('tags', 'Set(2) {size: 2, …}', 'Set', 11, 'tags')], {
    11: [
      v('0', '"new"', 'Object', 12, '[...tags.entries()][0]'),
      v('1', 'Item', 'Object', 13, '[...tags.entries()][1]'),
      v('size', '2', 'number', 0, 'tags.size'),
    ],
    12: [v('value', "'new'", 'string', 0, '[...tags.entries()][0][1]')],
    13: [v('value', "Item {name: 'pen'}", 'Item', 14, '[...tags.entries()][1][1]')],
    14: [v('name', "'pen'", 'string')],
  });
}

const method = (name: string, ref: number): Row =>
  v(name, `<built-in method ${name} of dict object>`, 'builtin_function_or_method', ref);

/**
 * debugpy 2026.6.0, `{1: f, 'on_click': f, (1, 2): f, None: f, "it's": f, 2: 5}`. Keys whose repr is
 * wrapped in single quotes stay in place; every other function value moves into "function variables",
 * where rows have no evaluateName (pydevd builds none below a group).
 */
export function pyFunctionDict(type = 'dict'): FakeSession {
  return oneFrame([v('d', '{…}', type, 11, 'd')], {
    11: [
      group('special variables', 90),
      group('function variables', 12),
      v("'on_click'", fn('f'), 'function', 30, "d['on_click']"),
      v('2', '5', 'int', 0, 'd[2]'),
      v('len()', '6', 'int', 0, 'len(d)'),
    ],
    12: [
      method('clear', 40),
      method('get', 41),
      v('1', fn('f'), 'function', 31),
      v('(1, 2)', fn('f'), 'function', 32),
      v('None', fn('f'), 'function', 33),
      v('"it\'s"', fn('f'), 'function', 34),
    ],
  });
}

/** `class Bag(list)` holding `[f1, 2]`: the same grouping as a list, under the subclass's type name. */
export function pyListSubclass(): FakeSession {
  return oneFrame([v('bag', '[…]', 'Bag', 11, 'bag')], {
    11: [
      group('function variables', 12),
      v('1', '2', 'int', 0, 'bag[1]'),
      v('len()', '2', 'int', 0, 'len(bag)'),
    ],
    12: [
      method('append', 40),
      v('extra', '<bound method Bag.extra of […]>', 'method', 41),
      v('0', fn('f1'), 'function', 42),
    ],
  });
}

/**
 * js-debug, a collection held in `reg` under any type name. `set` gives entries with only `value`.
 * `reg` also has an ordinary field of its own.
 */
export function jsSubclass(type: string, set = false): FakeSession {
  const wrap = (i: number, ref: number): Row =>
    v(String(i), set ? 'Item' : `{"k${i}" => Item}`, 'Object', ref, `[...reg.entries()][${i}]`);
  const entry = (i: number, ref: number): Row[] => {
    const value = v('value', 'Item {…}', 'Item', ref, `[...reg.entries()][${i}][1]`);
    return set ? [value] : [v('key', `'k${i}'`, 'string', 0, `[...reg.entries()][${i}][0]`), value];
  };
  const item = (i: number, ref: number): Row[] => [
    v('tag', '{…}', 'Object', ref, `[...reg.entries()][${i}][1].tag`),
  ];
  return oneFrame([v('reg', `${type}(2)`, type, 11, 'reg')], {
    11: [wrap(0, 12), wrap(1, 13), v('label', "'x'", 'string', 0, 'reg.label'), v('size', '2', 'number')],
    12: entry(0, 14),
    13: entry(1, 15),
    14: item(0, 16),
    15: item(1, 17),
    16: [],
    17: [],
  });
}
