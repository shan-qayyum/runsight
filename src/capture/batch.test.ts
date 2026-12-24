import { describe, expect, it } from 'vitest';
import { captureSnapshot } from './capture';
import type { CaptureOptions } from './capture';
import { fakeClient, v } from './fixtures/fakeDap';
import type { FakeClient, FakeSession } from './fixtures/fakeDap';

const opts = (over: Partial<CaptureOptions> = {}): CaptureOptions => ({
  sessionType: 'debugpy',
  threadId: 1,
  seq: 1,
  now: () => 0,
  identityProbe: true,
  ...over,
});

const frame = (id: number): Record<string, unknown> => ({ id, name: 'f', line: 1, source: { path: '/w/a.py' } });

/** The evaluateNames an expression asks about, for both languages and both single and batched forms. */
function namesIn(expression: string): string[] {
  const js = [...expression.matchAll(/const __rs_o = \((.*?)\); if/g)].map((m) => m[1] as string);
  if (js.length > 0) return js;
  return [...expression.matchAll(/id\((.*?)\)/g)].map((m) => m[1] as string);
}

const isBatch = (e: string): boolean => e.startsWith('[') || e.startsWith('JSON.stringify(');

/** Answers like the adapter would: a list for a batch, a bare number for a single probe. */
function answer(ids: Record<string, number>): (expression: string) => string {
  return (expression) => {
    const got = namesIn(expression).map((n) => ids[n] ?? -1);
    if (expression.startsWith('JSON.stringify(')) return `'${JSON.stringify(got)}'`;
    if (expression.startsWith('[')) return `[${got.join(', ')}]`;
    return String(got[0]);
  };
}

const evaluates = (c: FakeClient): string[] =>
  c.calls.filter((x) => x.command === 'evaluate').map((x) => String(x.args.expression));

const LETTERS = ['a', 'b', 'c', 'd', 'e'];
const IDS: Record<string, number> = { a: 11, b: 12, c: 13, d: 14, e: 15 };

/** One frame whose locals are objects named `names`, each with one primitive field. */
function session(names: string[] = LETTERS, evaluate = answer(IDS)): FakeSession {
  const variables: Record<number, unknown> = {
    10: names.map((n, i) => v(n, `obj ${n}`, 'T', 100 + i, n)),
  };
  names.forEach((_, i) => {
    variables[100 + i] = [v('x', String(i), 'int')];
  });
  return {
    stackFrames: [frame(1)],
    scopes: { 1: [{ name: 'Locals', variablesReference: 10 }] },
    variables,
    evaluate,
  };
}

const targets = (locals: { name: string; to?: string }[] | undefined): (string | undefined)[] =>
  (locals ?? []).map((l) => l.to);

describe('batched identity probes', () => {
  it.each(['debugpy', 'pwa-node'])('probes a frame with 5 objects in one request (%s)', async (sessionType) => {
    const client = fakeClient(session());
    const snap = await captureSnapshot(client, opts({ sessionType }));
    expect(evaluates(client)).toHaveLength(1);
    expect(isBatch(evaluates(client)[0] as string)).toBe(true);
    expect(client.calls.find((c) => c.command === 'evaluate')?.args).toMatchObject({ frameId: 1, context: 'watch' });
    expect(targets(snap.frames[0]?.locals)).toEqual(['id:11', 'id:12', 'id:13', 'id:14', 'id:15']);
    expect(snap.stats.probes).toBe(5);
    expect(snap.stats.probeHits).toBe(5);
    expect(snap.stats.requests).toBe(client.calls.length);
  });

  it('batches the locals of all local scopes of one frame together', async () => {
    const s = session(['a', 'b']);
    s.scopes[1] = [
      { name: 'Local: f', variablesReference: 10 },
      { name: 'Block', variablesReference: 11 },
    ];
    s.variables[11] = [v('c', 'obj c', 'T', 102, 'c')];
    s.variables[102] = [];
    const client = fakeClient(s);
    const snap = await captureSnapshot(client, opts());
    expect(evaluates(client)).toEqual(['[id(a), id(b), id(c)]']);
    expect(targets(snap.frames[0]?.locals)).toEqual(['id:11', 'id:12', 'id:13']);
  });

  it('a -1 element is unstable for that value only, with no retry', async () => {
    const client = fakeClient(session(['a', 'zz', 'c']));
    const snap = await captureSnapshot(client, opts({ sessionType: 'pwa-node' }));
    expect(evaluates(client)).toHaveLength(1);
    expect(targets(snap.frames[0]?.locals)).toEqual(['id:11', 'ref:101@1', 'id:13']);
    expect(snap.objects['ref:101@1']?.stable).toBe(false);
    expect(snap.stats.probes).toBe(3);
    expect(snap.stats.probeHits).toBe(2);
  });

  it('falls back to single probes when the count does not match', async () => {
    const good = answer(IDS);
    // A wrong batch answer whose ids must never be used.
    const client = fakeClient(session(LETTERS, (e) => (isBatch(e) ? '[901, 902, 903, 904]' : good(e))));
    const snap = await captureSnapshot(client, opts());
    expect(evaluates(client).slice(1)).toEqual(['id(a)', 'id(b)', 'id(c)', 'id(d)', 'id(e)']);
    expect(targets(snap.frames[0]?.locals)).toEqual(['id:11', 'id:12', 'id:13', 'id:14', 'id:15']);
    expect(snap.stats.probes).toBe(5);
    expect(snap.stats.probeHits).toBe(5);
  });

  it('falls back to single probes when the batch request fails, so one bad name loses only itself', async () => {
    const good = answer(IDS);
    // Python raises for the whole list when one name is bad.
    const client = fakeClient(
      session(['a', 'zz', 'c'], (e) => {
        if (namesIn(e).includes('zz')) throw new Error('NameError');
        return good(e);
      }),
    );
    const snap = await captureSnapshot(client, opts());
    expect(evaluates(client)).toEqual(['[id(a), id(zz), id(c)]', 'id(a)', 'id(zz)', 'id(c)']);
    expect(targets(snap.frames[0]?.locals)).toEqual(['id:11', 'ref:101@1', 'id:13']);
    expect(snap.stats.probes).toBe(3);
    expect(snap.stats.probeHits).toBe(2);
  });

  it('never puts a lazy value or a value without evaluateName in a batch', async () => {
    const s = session(['a', 'b']);
    (s.variables[10] as unknown[]).push(
      { ...v('g', '(...)', 'T', 102, 'obj.g'), presentationHint: { lazy: true } },
      v('h', 'obj h', 'T', 103),
    );
    s.variables[102] = [];
    s.variables[103] = [];
    const client = fakeClient(s);
    const snap = await captureSnapshot(client, opts({ sessionType: 'pwa-node' }));
    expect(evaluates(client)).toHaveLength(1);
    expect(namesIn(evaluates(client)[0] as string)).toEqual(['a', 'b']);
    expect(targets(snap.frames[0]?.locals)).toEqual(['id:11', 'id:12', 'ref:102@1', 'ref:103@1']);
  });

  it('applies the per-pause reference cache before batching, within a group and across frames', async () => {
    const s = session(['a', 'b']);
    s.stackFrames = [frame(1), frame(2)];
    (s.variables[10] as unknown[]).push(v('alias', 'obj a', 'T', 100, 'alias'));
    s.scopes[2] = [{ name: 'Locals', variablesReference: 20 }];
    s.variables[20] = [v('a', 'obj a', 'T', 100, 'a'), v('c', 'obj c', 'T', 102, 'c'), v('d', 'obj d', 'T', 103, 'd')];
    s.variables[102] = [];
    s.variables[103] = [];
    const client = fakeClient(s);
    const snap = await captureSnapshot(client, opts());
    expect(evaluates(client)).toEqual(['[id(a), id(b)]', '[id(c), id(d)]']);
    expect(targets(snap.frames[0]?.locals)).toEqual(['id:11', 'id:12', 'id:11']);
    expect(targets(snap.frames[1]?.locals)).toEqual(['id:11', 'id:13', 'id:14']);
    expect(snap.stats.probes).toBe(4);
  });

  it('does not probe again a reference already probed in a batch but reached first as a child', async () => {
    const s = session(['a', 'b']);
    s.variables[100] = [v('other', 'obj b', 'T', 101, 'a.other')];
    const client = fakeClient(s);
    const snap = await captureSnapshot(client, opts());
    expect(evaluates(client)).toEqual(['[id(a), id(b)]']);
    expect(snap.objects['id:11']?.fields).toEqual([{ name: 'other', to: 'id:12' }]);
  });

  it('batches the object children of one object, only those within the expansion limits', async () => {
    const s = session(['a']);
    s.variables[100] = ['k0', 'k1', 'k2'].map((k, i) => v(k, `obj ${k}`, 'T', 200 + i, `a.${k}`));
    for (const ref of [200, 201, 202]) s.variables[ref] = [];
    s.evaluate = answer({ a: 1, 'a.k0': 2, 'a.k1': 3, 'a.k2': 4 });
    const client = fakeClient(s);
    const snap = await captureSnapshot(client, opts({ limits: { maxExpandedChildren: 2 } }));
    expect(evaluates(client)).toEqual(['id(a)', '[id(a.k0), id(a.k1)]']);
    expect(targets(snap.objects['id:1']?.fields)).toEqual(['id:2', 'id:3', undefined]);

    const shallow = fakeClient(s);
    await captureSnapshot(shallow, opts({ limits: { maxDepth: 1 } }));
    expect(evaluates(shallow)).toEqual(['id(a)']);
  });

  it('puts at most 25 names in a batch and sends a leftover single with the single expression', async () => {
    const names = Array.from({ length: 26 }, (_, i) => `n${i}`);
    const ids = Object.fromEntries(names.map((n, i) => [n, i + 1]));
    const client = fakeClient(session(names, answer(ids)));
    const snap = await captureSnapshot(client, opts({ limits: { maxObjects: 100, maxRequests: 100 } }));
    const sent = evaluates(client);
    expect(sent).toHaveLength(2);
    expect(namesIn(sent[0] as string)).toHaveLength(25);
    expect(sent[1]).toBe('id(n25)');
    expect(targets(snap.frames[0]?.locals)).toEqual(names.map((_, i) => `id:${i + 1}`));
    expect(snap.stats.probes).toBe(26);
  });

  it('sends nothing when the probe is off or the session is unknown', async () => {
    for (const over of [{ identityProbe: false }, { sessionType: 'java' }]) {
      const client = fakeClient(session());
      await captureSnapshot(client, opts(over));
      expect(evaluates(client)).toEqual([]);
    }
  });

  it('respects the request budget', async () => {
    const client = fakeClient(session());
    const snap = await captureSnapshot(client, opts({ limits: { maxRequests: 3 } }));
    expect(client.calls).toHaveLength(3);
    expect(evaluates(client)).toEqual([]);
    expect(snap.stats.truncated).toBe(true);
  });
});
