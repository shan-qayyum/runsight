import { describe, expect, it } from 'vitest';
import { captureSnapshot } from './capture';
import type { CaptureOptions } from './capture';
import type { Snapshot } from '../core/types';
import { group, jsMap, jsSet, jsSubclass, oneFrame, pyFunctionDict, pyFunctionList, pyListSubclass } from './fixtures/containers';
import { fakeClient, v } from './fixtures/fakeDap';
import type { FakeClient, FakeSession } from './fixtures/fakeDap';

const opts = (sessionType: string, over: Partial<CaptureOptions> = {}): CaptureOptions => ({
  sessionType,
  threadId: 1,
  seq: 0,
  now: () => 0,
  identityProbe: false,
  ...over,
});

const run = async (
  s: FakeSession,
  type: string,
  over: Partial<CaptureOptions> = {},
): Promise<{ snap: Snapshot; client: FakeClient; asked: unknown[] }> => {
  const client = fakeClient(s);
  const snap = await captureSnapshot(client, opts(type, over));
  const asked = client.calls.filter((c) => c.command === 'variables').map((c) => c.args.variablesReference);
  return { snap, client, asked };
};

const local = (snap: Snapshot, name: string) => snap.frames[0]?.locals.find((l) => l.name === name);
const boxOf = (snap: Snapshot, name: string) => snap.objects[local(snap, name)?.to ?? ''];

describe('containers never lose values', () => {
  it('keeps three functions in a JS array as three text rows', async () => {
    const { snap, asked } = await run(
      oneFrame([v('fns', '(3) [ƒ, ƒ, ƒ]', 'Array', 11)], {
        11: [
          v('0', 'ƒ f1() {}', 'Function', 20),
          v('1', '() => 2', 'Function', 21),
          v('2', 'class Item {}', 'function', 22),
          v('[[Prototype]]', 'Array(0)', 'Array', 23),
        ],
      }),
      'pwa-node',
    );
    expect(boxOf(snap, 'fns')?.fields).toEqual([
      { name: '0', value: 'ƒ f1() {}', type: 'Function' },
      { name: '1', value: '() => 2', type: 'Function' },
      { name: '2', value: 'class Item {}', type: 'function' },
    ]);
    expect(Object.keys(snap.objects)).toHaveLength(1);
    expect(asked).toEqual([10, 11]);
    expect(snap.stats.truncated).toBe(false);
  });

  it('reads the elements debugpy moved into groups, in index order, without the list methods', async () => {
    const { snap, asked, client } = await run(pyFunctionList(), 'debugpy');
    const list = boxOf(snap, 'fns');
    expect(list?.fields.map((f) => f.name)).toEqual(['0', '1', '2', '3']);
    expect(list?.fields.map((f) => f.type)).toEqual(['function', 'int', 'function', 'ABCMeta']);
    expect(list?.fields.every((f) => f.to === undefined)).toBe(true);
    expect(list?.totalFields).toBeUndefined();
    expect(list?.truncated).toBe(false);
    expect(Object.keys(snap.objects)).toHaveLength(1);
    expect(asked).toEqual([10, 11, 12, 13]);
    expect(snap.stats.requests).toBe(client.calls.length);
  });

  it('does the same for a set, whose members debugpy names by number', async () => {
    const { snap } = await run(
      oneFrame([v('st', '{<function f1>}', 'set', 11)], {
        11: [group('function variables', 12), v('len()', '1', 'int')],
        12: [
          v('add', '<built-in method add>', 'builtin_function_or_method', 20),
          v('2065142627232', '<function f1>', 'function', 21),
        ],
      }),
      'debugpy',
    );
    expect(boxOf(snap, 'st')?.fields).toEqual([{ name: '2065142627232', value: '<function f1>', type: 'function' }]);
  });

  it('opens no group when len() says nothing is missing', async () => {
    const { asked } = await run(
      oneFrame([v('xs', '[1]', 'list', 11)], {
        11: [group('function variables', 12), v('0', '1', 'int'), v('len()', '1', 'int')],
      }),
      'debugpy',
    );
    expect(asked).toEqual([10, 11]);
  });

  it('says how many are missing when a group cannot be read', async () => {
    const s = pyFunctionList();
    (s.variables as Record<number, unknown>)[12] = new Error('gone');
    const { snap } = await run(s, 'debugpy');
    const list = boxOf(snap, 'fns');
    expect(list?.fields.map((f) => f.name)).toEqual(['1', '3']);
    expect(list?.totalFields).toBe(4);
    expect(list?.truncated).toBe(true);
    expect(snap.stats.truncated).toBe(true);
  });

  it('shows a module or function inside a dict or object, and still drops pseudo rows and getters', async () => {
    const { snap } = await run(
      oneFrame([v('o', 'obj', 'Object', 11)], {
        11: [
          v('cb', '() => 1', 'Function', 20),
          v('mod', '<module os>', 'module', 21),
          { ...v('area', 'ƒ area() {}', 'function', 22), presentationHint: { lazy: true } },
          v('function variables', '', '', 23),
          v('class variables', '', '', 24),
          v('special variables', '', '', 25),
          v('protected variables', '', '', 26),
          v('[[Prototype]]', 'Object', 'Object', 27),
          v('__proto__', 'Object', 'Object', 28),
          v('[[Scopes]]', 'x', 'Array', 29),
          v('[[FunctionLocation]]', 'x', 'Object', 30),
          v('__class__', 'x', 'type', 31),
          v('len()', '2', 'int'),
          v('(return) f', '1', 'int'),
        ],
      }),
      'pwa-node',
    );
    expect(boxOf(snap, 'o')?.fields.map((f) => f.name)).toEqual(['cb', 'mod']);
  });
});

describe('interpreter internals are never opened', () => {
  it('draws a generator local as one text row with no box, probe or request', async () => {
    const { snap, client, asked } = await run(
      oneFrame([v('stream', '<generator object evens>', 'generator', 11, 'stream')]),
      'debugpy',
      { identityProbe: true },
    );
    expect(local(snap, 'stream')).toEqual({ name: 'stream', value: '<generator object evens>', type: 'generator' });
    expect(snap.objects).toEqual({});
    expect(asked).toEqual([10]);
    expect(client.calls.some((c) => c.command === 'evaluate')).toBe(false);
    expect(snap.stats.truncated).toBe(false);
  });

  it.each(['generator', 'coroutine', 'async_generator', 'code', 'frame', 'traceback', 'cell'])(
    'draws a Python %s inside a list as text, without using an expansion slot',
    async (type) => {
      const rows = [v('0', `<${type}>`, type, 40, 'xs[0]')];
      for (let i = 1; i <= 6; i++) rows.push(v(String(i), '{}', 'dict', 40 + i, `xs[${i}]`));
      const variables: Record<number, unknown> = { 11: rows };
      for (let i = 1; i <= 6; i++) variables[40 + i] = [];
      const { snap, asked } = await run(oneFrame([v('xs', '[…]', 'list', 11)], variables), 'debugpy');
      expect(boxOf(snap, 'xs')?.fields[0]).toEqual({ name: '0', value: `<${type}>`, type });
      expect(boxOf(snap, 'xs')?.fields.slice(1).every((f) => f.to !== undefined)).toBe(true);
      expect(asked).not.toContain(40);
      expect(snap.stats.truncated).toBe(false);
    },
  );

  it.each(['function', 'method', 'builtin_function_or_method', 'type', 'module'])(
    'still hides a %s that is a frame local',
    async (type) => {
      const { snap } = await run(oneFrame([v('x', 'y', type, 11)]), 'debugpy');
      expect(snap.frames[0]?.locals).toEqual([]);
    },
  );
});

describe('JavaScript Map and Set entries are not boxes', () => {
  it('draws a Map as rows named by key that point at the values', async () => {
    const { snap, asked, client } = await run(jsMap(), 'pwa-node');
    const map = boxOf(snap, 'byName');
    expect(map?.fields.map((f) => f.name)).toEqual(["'pen'", "'ink'", 'size']);
    expect(map?.fields[0]?.to).toBe('ref:14@0');
    expect(map?.fields[1]?.to).toBe('ref:15@0');
    expect(Object.values(snap.objects).map((o) => o.type).sort()).toEqual(['Item', 'Item', 'Map']);
    // Same requests as expanding the entries as boxes did: one per entry, one per value.
    expect(asked).toEqual([10, 11, 12, 13, 14, 15]);
    expect(snap.stats.requests).toBe(client.calls.length);
    expect(map?.truncated).toBe(false);
  });

  it('probes the map values, never the entry wrappers', async () => {
    const s = jsMap();
    const evaluated: string[] = [];
    s.evaluate = (e) => {
      evaluated.push(e);
      return 'x';
    };
    await run(s, 'pwa-node', { identityProbe: true });
    const all = evaluated.join('\n');
    expect(all).toContain('([...byName.entries()][0][1])');
    expect(all).not.toContain('([...byName.entries()][0])');
  });

  it('draws a Set as rows 0, 1 holding the values', async () => {
    const { snap } = await run(jsSet(), 'node');
    const set = boxOf(snap, 'tags');
    expect(set?.fields).toEqual([
      { name: '0', value: "'new'", type: 'string' },
      { name: '1', to: 'ref:14@0' },
      { name: 'size', value: '2', type: 'number' },
    ]);
    expect(Object.values(snap.objects).map((o) => o.type).sort()).toEqual(['Item', 'Set']);
  });

  it('cuts long keys to 40 characters and keeps equal key texts apart', async () => {
    const long = `'${'k'.repeat(60)}'`;
    const entry = (key: string, value: string) => [v('key', key, 'Object'), v('value', value, 'number')];
    const { snap } = await run(
      oneFrame([v('m', 'Map(3)', 'Map', 11)], {
        11: [v('0', 'a', 'Object', 12), v('1', 'b', 'Object', 13), v('2', 'c', 'Object', 14)],
        12: entry('{x: 1}', '1'),
        13: entry('{x: 1}', '2'),
        14: entry(long, '3'),
      }),
      'pwa-node',
    );
    const names = boxOf(snap, 'm')?.fields.map((f) => f.name) ?? [];
    expect(names.slice(0, 2)).toEqual(['{x: 1}', '{x: 1} (2)']);
    expect(names[2]).toHaveLength(40);
    expect(names[2]?.endsWith('…')).toBe(true);
    expect(boxOf(snap, 'm')?.fields.map((f) => f.value)).toEqual(['1', '2', '3']);
  });

  it.each([
    ['WeakMap', [v('key', 'Item', 'Item', 30), v('value', '1', 'number')], 'Item'],
    ['WeakSet', [v('value', '1', 'number')], '0'],
  ])('reads a %s from [[Entries]]', async (type, entry, name) => {
    const { snap } = await run(
      oneFrame([v('w', type, type, 11)], {
        11: [v('[[Entries]]', 'Array(1)', 'Array', 12), v('[[Prototype]]', type, type, 99)],
        12: [v('0', '{…}', 'Object', 13), v('length', '1', 'number')],
        13: entry,
      }),
      'pwa-node',
    );
    expect(boxOf(snap, 'w')?.fields).toEqual([{ name, value: '1', type: 'number' }]);
    expect(Object.keys(snap.objects)).toHaveLength(1);
  });

  it('shows entries past the expansion cap as text rows, never as entry boxes', async () => {
    const rows: Record<string, unknown>[] = [];
    const variables: Record<number, unknown> = {};
    for (let i = 0; i < 8; i++) {
      rows.push(v(String(i), `{${i} => x}`, 'Object', 100 + i));
      variables[100 + i] = [v('key', String(i), 'number'), v('value', "'x'", 'string')];
    }
    const { snap, asked } = await run(oneFrame([v('m', 'Map(8)', 'Map', 11)], { ...variables, 11: rows }), 'pwa-node');
    const map = boxOf(snap, 'm');
    expect(map?.fields.map((f) => f.to)).toEqual(Array(8).fill(undefined));
    expect(map?.fields[6]).toEqual({ name: '6', value: '{6 => x}' });
    expect(map?.truncated).toBe(true);
    expect(Object.keys(snap.objects)).toHaveLength(1);
    expect(asked).toHaveLength(8);
  });

  it('asks nothing about entries at the depth limit', async () => {
    const { snap, asked } = await run(jsMap(), 'pwa-node', { limits: { maxDepth: 1 } });
    expect(asked).toEqual([10, 11]);
    expect(boxOf(snap, 'byName')?.fields[0]).toEqual({ name: '0', value: '{"pen" => Item}' });
    expect(snap.stats.truncated).toBe(true);
  });

  it('stops at the request budget and keeps the entry as text', async () => {
    const { snap, client } = await run(jsMap(), 'pwa-node', { limits: { maxRequests: 5 } });
    expect(client.calls.length).toBeLessThanOrEqual(5);
    expect(boxOf(snap, 'byName')?.fields[1]).toEqual({ name: '1', value: '{"ink" => Item}' });
    expect(snap.stats.truncated).toBe(true);
  });

  it('leaves other adapters, and children of another shape, alone', async () => {
    const other = await run(jsMap(), 'java');
    expect(boxOf(other.snap, 'byName')?.fields.map((f) => f.name)).toEqual(['0', '1', 'size']);

    const odd = await run(
      oneFrame([v('m', 'Map', 'Map', 11)], {
        11: [v('0', 'x', 'Object', 12)],
        12: [v('key', '1', 'number'), v('value', '2', 'number'), v('extra', '3', 'number')],
      }),
      'pwa-node',
    );
    expect(boxOf(odd.snap, 'm')?.fields.map((f) => f.name)).toEqual(['0']);
    expect(Object.keys(odd.snap.objects)).toHaveLength(2);
  });
});

describe('Python dicts and container subclasses', () => {
  it('puts back the dict entries debugpy moved into the function group', async () => {
    const { snap, asked } = await run(pyFunctionDict(), 'debugpy');
    const dict = boxOf(snap, 'd');
    expect(dict?.fields.map((f) => f.name).sort()).toEqual(
      ["'on_click'", '2', '1', '(1, 2)', 'None', '"it\'s"'].sort(),
    );
    expect(dict?.fields.every((f) => f.to === undefined)).toBe(true);
    expect(dict?.truncated).toBe(false);
    expect(Object.keys(snap.objects)).toHaveLength(1);
    expect(asked).toEqual([10, 11, 12]);
  });

  it('does the same for a dict subclass, keeping its own attributes and not its methods', async () => {
    const s = pyFunctionDict('Routes');
    const rows = (s.variables as Record<number, unknown[]>)[11] ?? [];
    rows.push(v('title', "'r'", 'str', 0, 'd.title'));
    const { snap } = await run(s, 'debugpy');
    const names = boxOf(snap, 'd')?.fields.map((f) => f.name) ?? [];
    expect(names).toContain('1');
    expect(names).toContain('title');
    expect(names).not.toContain('get');
    expect(names).toHaveLength(7);
  });

  it('puts back the elements of a list subclass in index order', async () => {
    const { snap } = await run(pyListSubclass(), 'debugpy');
    expect(boxOf(snap, 'bag')?.fields.map((f) => [f.name, f.type])).toEqual([['0', 'function'], ['1', 'int']]);
    expect(boxOf(snap, 'bag')?.truncated).toBe(false);
  });

  it('says so when an entry still cannot be told apart from a method', async () => {
    const s = pyFunctionDict();
    // A key whose repr is a bare word looks like an attribute name.
    const inside = (s.variables as Record<number, unknown[]>)[12] ?? [];
    inside[2] = v('RED', '<function f>', 'function', 31);
    const { snap } = await run(s, 'debugpy');
    const dict = boxOf(snap, 'd');
    expect(dict?.fields).toHaveLength(5);
    expect(dict?.totalFields).toBe(6);
    expect(dict?.truncated).toBe(true);
  });

  it('claims nothing is missing from some other object that has a len()', async () => {
    const { snap } = await run(
      oneFrame([v('a', 'array', 'ndarray', 11)], {
        11: [group('function variables', 12), v('size', '6', 'int'), v('len()', '6', 'int')],
        12: [v('sum', '<built-in method sum>', 'builtin_function_or_method', 20)],
      }),
      'debugpy',
    );
    expect(boxOf(snap, 'a')?.fields.map((f) => f.name)).toEqual(['size']);
    expect(boxOf(snap, 'a')?.totalFields).toBeUndefined();
    expect(boxOf(snap, 'a')?.truncated).toBe(false);
  });
});

describe('JavaScript Map and Set subclasses', () => {
  const probing = async (s: FakeSession) => {
    const evaluated: string[] = [];
    s.evaluate = (e) => {
      evaluated.push(e);
      const n = e.split('const __rs_o').length - 1;
      return n > 1 ? `[${Array.from({ length: n }, (_, i) => i + 1).join(',')}]` : '1';
    };
    const result = await run(s, 'pwa-node', { identityProbe: true });
    return { ...result, evaluated: evaluated.join('\n') };
  };

  it('unwraps the entries of a Map subclass', async () => {
    const { snap, evaluated } = await probing(jsSubclass('Registry'));
    const reg = boxOf(snap, 'reg');
    expect(reg?.fields.map((f) => f.name)).toEqual(["'k0'", "'k1'", 'label', 'size']);
    const values = [reg?.fields[0]?.to, reg?.fields[1]?.to].map((k) => snap.objects[k ?? '']);
    expect(values.map((o) => o?.type)).toEqual(['Item', 'Item']);
    // Untracked rather than wrongly "new": nothing reached through entries() is probed.
    expect(values.map((o) => o?.stable)).toEqual([false, false]);
    expect(evaluated).toContain('(reg)');
    expect(evaluated).not.toContain('entries()');
    expect(Object.values(snap.objects).filter((o) => o.key !== reg?.key).every((o) => !o.stable)).toBe(true);
  });

  it('unwraps the entries of a Set subclass', async () => {
    const { snap, evaluated } = await probing(jsSubclass('TagSet', true));
    const reg = boxOf(snap, 'reg');
    expect(reg?.fields.map((f) => f.name)).toEqual(['0', '1', 'label', 'size']);
    expect(snap.objects[reg?.fields[0]?.to ?? '']?.type).toBe('Item');
    expect(evaluated).not.toContain('entries()');
  });

  it('still probes the values of an exact Map and Set', async () => {
    for (const s of [jsSubclass('Map'), jsSubclass('Set', true)]) {
      const { snap, evaluated } = await probing(s);
      expect(evaluated).toContain('([...reg.entries()][0][1])');
      expect(evaluated).not.toContain('([...reg.entries()][0])');
      expect(snap.objects[boxOf(snap, 'reg')?.fields[0]?.to ?? '']?.stable).toBe(true);
    }
  });

  it('never probes a wrapper, even one it could not unwrap', async () => {
    const s = jsSubclass('Registry');
    (s.variables as Record<number, unknown[]>)[12] = [v('other', '1', 'number')];
    const { evaluated } = await probing(s);
    expect(evaluated).not.toContain('([...reg.entries()][0])');
  });
});
