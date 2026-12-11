import { describe, expect, it } from 'vitest';
import { captureSnapshot } from './capture';
import { fakeClient, v } from './fixtures/fakeDap';
import { CAPTURE_LIMITS } from '../core/types';

// Two frames, each holding a chain a -> b -> c -> d -> e (5 levels of objects).
// Innermost frame: objects down to maxDepth levels; outer frame: only outerFrameDepth levels.
// Past the limit a value is shown as its summary text, without a box and without an identity probe.
function chainSession(): Parameters<typeof fakeClient>[0] {
  const chain = (base: number, prefix: string) => ({
    [base]: [v('next', `Link ${prefix}1`, 'Link', base + 1, `${prefix}.next`)],
    [base + 1]: [v('next', `Link ${prefix}2`, 'Link', base + 2, `${prefix}.next.next`)],
    [base + 2]: [v('next', `Link ${prefix}3`, 'Link', base + 3, `${prefix}.next.next.next`)],
    [base + 3]: [v('next', `Link ${prefix}4`, 'Link', base + 4, `${prefix}.next.next.next.next`)],
    [base + 4]: [v('end', 'True', 'bool')],
  });
  return {
    stackFrames: [
      { id: 1, name: 'inner', line: 3, source: { path: 'C:/app/m.py' } },
      { id: 2, name: '<module>', line: 9, source: { path: 'C:/app/m.py' } },
    ],
    scopes: { 1: [{ name: 'Locals', variablesReference: 10 }], 2: [{ name: 'Locals', variablesReference: 20 }] },
    variables: {
      10: [v('a', 'Link a0', 'Link', 100, 'a')],
      20: [v('z', 'Link z0', 'Link', 200, 'z')],
      ...chain(100, 'a'),
      ...chain(200, 'z'),
    },
    // A distinct identity per path (a.next and z.next must not collide).
    evaluate: (expression: string) => String([...expression].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 1_000_000_007, 7)),
  };
}

describe('one object seen from several frames', () => {
  it('is probed and expanded once per capture when the adapter gives the same reference', async () => {
    const evaluated: string[] = [];
    const client = fakeClient({
      stackFrames: [
        { id: 1, name: 'depth', line: 3, source: { path: 'C:/app/m.py' } },
        { id: 2, name: 'depth', line: 3, source: { path: 'C:/app/m.py' } },
        { id: 3, name: 'depth', line: 3, source: { path: 'C:/app/m.py' } },
      ],
      scopes: { 1: [{ name: 'Locals', variablesReference: 10 }], 2: [{ name: 'Locals', variablesReference: 20 }], 3: [{ name: 'Locals', variablesReference: 30 }] },
      variables: {
        10: [v('trail', '[3, 2, 1]', 'list', 77, 'trail')],
        20: [v('trail', '[3, 2, 1]', 'list', 77, 'trail')],
        30: [v('trail', '[3, 2, 1]', 'list', 77, 'trail')],
        77: [v('0', '3', 'int'), v('1', '2', 'int'), v('2', '1', 'int')],
      },
      evaluate: (expression) => {
        evaluated.push(expression);
        return '4242';
      },
    });
    const snap = await captureSnapshot(client, { sessionType: 'debugpy', threadId: 1, seq: 1, now: () => 0, identityProbe: true });
    expect(evaluated).toEqual(['id(trail)']);
    expect(client.calls.filter((c) => c.command === 'variables' && c.args.variablesReference === 77)).toHaveLength(1);
    for (const f of snap.frames) expect(f.locals[0]).toEqual({ name: 'trail', to: 'id:4242' });
    expect(snap.stats.probes).toBe(1);
  });
});

describe('per-frame depth', () => {
  it('draws the innermost frame deeper than outer frames', async () => {
    const evaluated: string[] = [];
    const s = chainSession();
    const inner = s.evaluate as (e: string, f: number) => string;
    s.evaluate = (e, f) => {
      evaluated.push(e);
      return inner(e, f);
    };
    const snap = await captureSnapshot(fakeClient(s), { sessionType: 'debugpy', threadId: 1, seq: 1, now: () => 0, identityProbe: true });

    const boxesUnder = (name: string): number => {
      let count = 0;
      let key = snap.frames.flatMap((f) => f.locals).find((l) => l.name === name)?.to;
      while (key !== undefined) {
        count += 1;
        key = snap.objects[key]?.fields.find((f) => f.name === 'next')?.to;
      }
      return count;
    };
    expect(boxesUnder('a')).toBe(CAPTURE_LIMITS.maxDepth);
    expect(boxesUnder('z')).toBe(CAPTURE_LIMITS.outerFrameDepth);

    // Past the limit: a text row, no box, no probe of that path.
    const lastOuter = Object.values(snap.objects).find((o) => o.fields.some((f) => f.name === 'next' && f.value === 'Link z2'));
    expect(lastOuter).toBeDefined();
    expect(evaluated.some((e) => e.includes('z.next.next)'))).toBe(false);
    expect(snap.stats.truncated).toBe(true);
  });
});
