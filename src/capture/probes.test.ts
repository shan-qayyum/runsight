import { describe, expect, it } from 'vitest';
import { identityExpression, parseIdentity } from './probes';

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
      "(() => { try { const o = (head.next); if (o === null || (typeof o !== 'object' && typeof o !== 'function')) return -1; " +
        'const g = globalThis; const s = g.__runsight || (g.__runsight = { m: new WeakMap(), n: 0 }); ' +
        'let i = s.m.get(o); if (i === undefined) { i = ++s.n; s.m.set(o, i); } return i; } catch (e) { return -1; } })()',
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
