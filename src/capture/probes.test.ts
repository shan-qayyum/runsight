import { describe, expect, it } from 'vitest';
import { batchIdentityExpression, identityExpression, parseIdentity, parseIdentityBatch } from './probes';

describe('identityExpression', () => {
  it('uses id() for python sessions', () => {
    expect(identityExpression('debugpy', 'a.b')).toBe('id(a.b)');
    expect(identityExpression('python', 'x')).toBe('id(x)');
  });

  it('returns null for unknown sessions and empty names', () => {
    expect(identityExpression('java', 'x')).toBeNull();
    expect(identityExpression('debugpy', '')).toBeNull();
    expect(identityExpression('node', '   ')).toBeNull();
  });

  it.each(['node', 'pwa-node', 'node-terminal', 'pwa-chrome', 'chrome', 'pwa-msedge', 'msedge'])(
    'builds a js expression for %s',
    (t) => {
      expect(identityExpression(t, 'x')).not.toBeNull();
    },
  );

  it('js expression is one self-contained, guarded expression', () => {
    const e = identityExpression('pwa-node', 'head.next');
    expect(e).toBe(
      // Internal names are __rs_-prefixed so they cannot shadow the user's variables (renamed 2026-12-25).
      "(() => { try { const __rs_o = (head.next); if (__rs_o === null || (typeof __rs_o !== 'object' && typeof __rs_o !== 'function')) return -1; " +
        'const __rs_g = globalThis; const __rs_s = __rs_g.__runsight || (__rs_g.__runsight = { m: new WeakMap(), n: 0 }); ' +
        'let __rs_i = __rs_s.m.get(__rs_o); if (__rs_i === undefined) { __rs_i = ++__rs_s.n; __rs_s.m.set(__rs_o, __rs_i); } return __rs_i; } catch (__rs_e) { return -1; } })()',
    );
  });

  it('js expression runs, numbers objects stably, and returns -1 for non-objects and throwing names', () => {
    const run = (name: string, scope: Record<string, unknown>): unknown => {
      const e = identityExpression('node', name) as string;
      return new Function(...Object.keys(scope), `return ${e};`)(...Object.values(scope));
    };
    const g = globalThis as { __runsight?: unknown };
    delete g.__runsight;
    const o = { a: 1 };
    const p = { b: 2 };
    expect(run('x', { x: o })).toBe(1);
    expect(run('x', { x: p })).toBe(2);
    expect(run('x', { x: o })).toBe(1);
    expect(run('x', { x: null })).toBe(-1);
    expect(run('x', { x: 5 })).toBe(-1);
    expect(run('x', { x: () => 1 })).toBe(3);
    expect(run('missing.name', {})).toBe(-1);
    delete g.__runsight;
  });

  it('identifies objects held in variables whose names the probe could shadow (o, g, s, i)', () => {
    const run = (name: string, scope: Record<string, unknown>): unknown => {
      const e = identityExpression('node', name) as string;
      return new Function(...Object.keys(scope), `return ${e};`)(...Object.values(scope));
    };
    const g = globalThis as { __runsight?: unknown };
    delete g.__runsight;
    const first = { k: 1 };
    expect(run('o', { o: first })).toBe(1);
    expect(run('g', { g: { k: 2 } })).toBe(2);
    expect(run('s', { s: { k: 3 } })).toBe(3);
    expect(run('i', { i: { k: 4 } })).toBe(4);
    expect(run('o.next', { o: { next: first } })).toBe(1);
    delete g.__runsight;
  });
});

describe('parseIdentity', () => {
  it('accepts digits with optional sign and whitespace', () => {
    expect(parseIdentity('140234')).toBe('140234');
    expect(parseIdentity(' 12\n')).toBe('12');
    expect(parseIdentity('+7')).toBe('+7');
    expect(parseIdentity('-5')).toBe('-5');
  });

  it('rejects -1, empty and anything else', () => {
    expect(parseIdentity('-1')).toBeNull();
    expect(parseIdentity('')).toBeNull();
    expect(parseIdentity('   ')).toBeNull();
    expect(parseIdentity('abc')).toBeNull();
    expect(parseIdentity('1.5')).toBeNull();
    expect(parseIdentity('0x10')).toBeNull();
    expect(parseIdentity('12 34')).toBeNull();
    expect(parseIdentity('<Node object>')).toBeNull();
  });
});

describe('batchIdentityExpression', () => {
  it('asks python for a list of ids', () => {
    expect(batchIdentityExpression('debugpy', ['a', 'b.c'])).toBe('[id(a), id(b.c)]');
    expect(batchIdentityExpression('python', ['x', 'y'])).toBe('[id(x), id(y)]');
  });

  it('wraps the guarded single-object expressions in JSON.stringify for js', () => {
    expect(batchIdentityExpression('pwa-node', ['a', 'b.c'])).toBe(
      `JSON.stringify([${identityExpression('pwa-node', 'a')}, ${identityExpression('pwa-node', 'b.c')}])`,
    );
  });

  it('returns null for unknown sessions, no names, or any empty name', () => {
    expect(batchIdentityExpression('java', ['a', 'b'])).toBeNull();
    expect(batchIdentityExpression('debugpy', [])).toBeNull();
    expect(batchIdentityExpression('debugpy', ['a', '  '])).toBeNull();
    expect(batchIdentityExpression('node', ['', 'b'])).toBeNull();
  });

  it('js batch runs, numbers objects positionally, and yields -1 only for the bad element', () => {
    const g = globalThis as { __runsight?: unknown };
    delete g.__runsight;
    const o = { a: 1 };
    const p = { b: 2 };
    const e = batchIdentityExpression('node', ['x', 'missing.name', 'y', 'n', 'x']) as string;
    expect(new Function('x', 'y', 'n', `return ${e};`)(o, p, 5)).toBe('[1,-1,2,-1,1]');
    delete g.__runsight;
  });
});

describe('parseIdentityBatch', () => {
  it('accepts an unquoted or quoted list', () => {
    for (const text of ['[1, 2]', '[1,2]', '"[1,2]"', "'[1,2]'", '  [ 1 , 2 ]\n']) {
      expect(parseIdentityBatch(text, 2)).toEqual(['1', '2']);
    }
  });

  it('turns -1 into null for that element only', () => {
    expect(parseIdentityBatch('[5, -1, 7]', 3)).toEqual(['5', null, '7']);
  });

  it('rejects the whole batch on a wrong count', () => {
    expect(parseIdentityBatch('[1, 2]', 3)).toBeNull();
    expect(parseIdentityBatch('[1, 2, 3]', 2)).toBeNull();
    expect(parseIdentityBatch('[]', 2)).toBeNull();
  });

  it('rejects the whole batch when any element is not an integer or the shape is wrong', () => {
    for (const text of [
      '[1, x]',
      '[1, 1.5]',
      '[1, ]',
      '[1, 2,]',
      '[1, [2]]',
      '[1, ...]',
      '1, 2',
      '[1, 2',
      '"[1,2]',
      '[1,2]"',
      '\'[1,2]"',
      '(2) [1, 2]',
      '',
      '"',
      '<unknown>',
    ]) {
      expect(parseIdentityBatch(text, 2), text).toBeNull();
    }
  });
});
