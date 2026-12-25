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
