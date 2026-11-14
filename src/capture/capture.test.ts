import { describe, expect, it } from 'vitest';
import { CaptureCancelled, CaptureError, captureSnapshot } from './capture';
import type { CaptureOptions } from './capture';
import { fakeClient, v } from './fixtures/fakeDap';
import type { FakeSession } from './fixtures/fakeDap';
import { jsSession } from './fixtures/js';
import { pythonSession } from './fixtures/python';

const base = (over: Partial<CaptureOptions> = {}): CaptureOptions => ({
  sessionType: 'debugpy',
  threadId: 1,
  seq: 5,
  now: () => 1000,
  identityProbe: true,
  ...over,
});

describe('python-shaped session', () => {
  it('keeps user frames only, innermost first, recursion frames included', async () => {
    const snap = await captureSnapshot(fakeClient(pythonSession()), base());
    expect(snap.frames.map((f) => [f.index, f.name, f.line])).toEqual([
      [0, 'fact', 4],
      [1, 'fact', 4],
      [2, 'fact', 4],
      [3, '<module>', 30],
    ]);
    expect(snap.frames[0]?.sourceName).toBe('sample.py');
    expect(snap.frames[0]?.sourcePath).toBe('/work/sample.py');
    expect(snap.frames.map((f) => f.locals.find((l) => l.name === 'n')?.value)).toEqual(['1', '2', '3', undefined]);
    expect(snap.seq).toBe(5);
    expect(snap.at).toBe(1000);
    expect(snap.sessionType).toBe('debugpy');
  });

  it('drops hidden variables and the (return) pseudo variable, cuts long text', async () => {
    const snap = await captureSnapshot(fakeClient(pythonSession()), base());
    expect(snap.frames[0]?.locals.map((l) => l.name)).toEqual(['n']);
    const mod = snap.frames[3]?.locals ?? [];
    expect(mod.map((l) => l.name)).toEqual(['lst', 'd', 'n1', 'alias', 'title']);
    const title = mod.find((l) => l.name === 'title');
    expect(title?.value).toHaveLength(80);
    expect(title?.value?.endsWith('…')).toBe(true);
  });

  it('builds list, dict, instance chain with stable probe keys', async () => {
    const snap = await captureSnapshot(fakeClient(pythonSession()), base());
    const o = snap.objects;
    expect(Object.keys(o).sort()).toEqual(['id:1001', 'id:1002', 'id:2001', 'id:2002', 'id:2003', 'id:2004']);
    expect(o['id:1001']).toMatchObject({ type: 'list', summary: '[3, 1, 2]', stable: true, truncated: false });
    expect(o['id:1001']?.fields.map((f) => f.name)).toEqual(['0', '1', '2']);
    expect(o['id:1002']?.fields.map((f) => f.name)).toEqual(["'a'", "'b'"]);
    expect(o['id:2001']?.fields).toEqual([
      { name: 'value', value: '1', type: 'int' },
      { name: 'next', to: 'id:2002' },
    ]);
    expect(o['id:2002']?.fields[1]).toEqual({ name: 'next', to: 'id:2003' });
    expect(o['id:2003']?.fields[1]).toEqual({ name: 'next', to: 'id:2004' });
    expect(o['id:2004']?.fields[1]).toEqual({ name: 'next', value: 'None', type: 'NoneType' });
  });

  it('links an alias to the same object and does not expand it again', async () => {
    const client = fakeClient(pythonSession());
    const snap = await captureSnapshot(client, base());
    const mod = snap.frames[3]?.locals ?? [];
    expect(mod.find((l) => l.name === 'n1')?.to).toBe('id:2001');
    expect(mod.find((l) => l.name === 'alias')?.to).toBe('id:2001');
    const expanded = client.calls.filter((c) => c.command === 'variables').map((c) => c.args.variablesReference);
    expect(expanded).not.toContain(14);
    expect(expanded).not.toContain(410);
  });

  it('counts stats', async () => {
    const client = fakeClient(pythonSession());
    const snap = await captureSnapshot(client, base());
    expect(snap.stats.requests).toBe(client.calls.length);
    expect(snap.stats.probes).toBe(7);
    expect(snap.stats.probeHits).toBe(7);
    expect(snap.stats.truncated).toBe(false);
    expect(snap.stats.ms).toBe(0);
  });

  it('requests stackTrace with 3x maxFrames levels and uses evaluate context watch', async () => {
    const client = fakeClient(pythonSession());
    await captureSnapshot(client, base());
    expect(client.calls[0]).toEqual({ command: 'stackTrace', args: { threadId: 1, startFrame: 0, levels: 24 } });
    const ev = client.calls.find((c) => c.command === 'evaluate');
    expect(ev?.args).toMatchObject({ expression: 'id(lst)', frameId: 4, context: 'watch' });
  });

  it('without the probe uses unstable ref keys and sees no alias', async () => {
    const client = fakeClient(pythonSession());
    const snap = await captureSnapshot(client, base({ identityProbe: false }));
    expect(client.calls.some((c) => c.command === 'evaluate')).toBe(false);
    const mod = snap.frames[3]?.locals ?? [];
    expect(mod.find((l) => l.name === 'n1')?.to).toBe('ref:13@5');
    expect(mod.find((l) => l.name === 'alias')?.to).toBe('ref:14@5');
    for (const n of Object.values(snap.objects)) expect(n.stable).toBe(false);
    expect(snap.stats.probes).toBe(0);
  });

  it('does not mutate its inputs', async () => {
    const session = pythonSession();
    const before = JSON.stringify(session);
    const limits = { maxObjects: 3 };
    const opts = base({ limits });
    await captureSnapshot(fakeClient(session), opts);
    expect(JSON.stringify(session)).toBe(before);
    expect(limits).toEqual({ maxObjects: 3 });
  });
});

describe('js-shaped session', () => {
  it('skips node internals, Script and Global scopes', async () => {
    const client = fakeClient(jsSession());
    const snap = await captureSnapshot(client, base({ sessionType: 'pwa-node' }));
    expect(snap.frames.map((f) => f.name)).toEqual(['build', '<anonymous>']);
    expect(snap.frames[0]?.locals.map((l) => l.name)).toEqual(['head', 'count']);
    expect(snap.frames[1]?.locals.map((l) => l.name)).toEqual(['a', 'i']);
    const asked = client.calls.filter((c) => c.command === 'variables').map((c) => c.args.variablesReference);
    for (const forbidden of [101, 102, 202]) expect(asked).not.toContain(forbidden);
    const scoped = client.calls.filter((c) => c.command === 'scopes').map((c) => c.args.frameId);
    expect(scoped).toEqual([1, 2]);
  });

  it('uses the js identity expression and hides [[Prototype]] / __proto__', async () => {
    const client = fakeClient(jsSession());
    const snap = await captureSnapshot(client, base({ sessionType: 'pwa-node' }));
    expect(snap.objects['id:1']?.fields.map((f) => f.name)).toEqual(['value', 'next']);
    expect(snap.objects['id:2']?.fields.map((f) => f.name)).toEqual(['value']);
    const expr = client.calls.find((c) => c.command === 'evaluate')?.args.expression as string;
    expect(expr).toContain('(head)');
    expect(expr).toContain('globalThis');
  });

  it('survives a cycle (a.next = a) with and without the probe', async () => {
    for (const identityProbe of [true, false]) {
      const client = fakeClient(jsSession());
      const snap = await captureSnapshot(client, base({ sessionType: 'node', identityProbe }));
      const a = snap.frames[1]?.locals.find((l) => l.name === 'a');
      const key = identityProbe ? 'id:7' : 'ref:21@5';
      expect(a?.to).toBe(key);
      expect(snap.objects[key]?.fields).toEqual([{ name: 'next', to: key }]);
      expect(client.calls.filter((c) => c.command === 'variables' && c.args.variablesReference === 21)).toHaveLength(1);
    }
  });
});

describe('probe failure', () => {
  it('falls back to unstable keys when evaluate throws', async () => {
    const s = pythonSession();
    s.evaluate = () => {
      throw new Error('boom');
    };
    const snap = await captureSnapshot(fakeClient(s), base());
    expect(snap.stats.probes).toBeGreaterThan(0);
    expect(snap.stats.probeHits).toBe(0);
    expect(Object.keys(snap.objects).every((k) => k.startsWith('ref:') && k.endsWith('@5'))).toBe(true);
    expect(Object.values(snap.objects).every((n) => !n.stable)).toBe(true);
  });

  it('treats an unparsable evaluate result as a miss', async () => {
    const s = pythonSession();
    s.evaluate = () => '<unknown>';
    const snap = await captureSnapshot(fakeClient(s), base());
    expect(snap.stats.probeHits).toBe(0);
    expect(Object.values(snap.objects).every((n) => !n.stable)).toBe(true);
  });

  it('never probes a variable without evaluateName, or an unsupported session', async () => {
    const snap = await captureSnapshot(fakeClient(pythonSession()), base());
    // n1.next.next.next children and node 24 lack evaluateName on some entries; probes only count evaluateName ones
    expect(snap.stats.probes).toBe(7);
    const other = fakeClient(pythonSession());
    const snap2 = await captureSnapshot(other, base({ sessionType: 'java' }));
    expect(other.calls.some((c) => c.command === 'evaluate')).toBe(false);
    expect(snap2.stats.probes).toBe(0);
  });
});

describe('budgets and limits', () => {
  it('stops at maxRequests and marks truncation', async () => {
    const client = fakeClient(pythonSession());
    const snap = await captureSnapshot(client, base({ limits: { maxRequests: 12 } }));
    expect(client.calls.length).toBeLessThanOrEqual(12);
    expect(snap.stats.requests).toBe(client.calls.length);
    expect(snap.stats.truncated).toBe(true);
    expect(Object.values(snap.objects).some((n) => n.truncated)).toBe(true);
    expect(snap.frames).toHaveLength(4);
  });

  it('stops at the time budget measured with opts.now', async () => {
    let t = 0;
    const snap = await captureSnapshot(
      fakeClient(pythonSession()),
      base({ now: () => (t += 100), limits: { timeBudgetMs: 500 } }),
    );
    expect(snap.stats.truncated).toBe(true);
    expect(snap.stats.requests).toBeLessThan(20);
  });

  it('caps objects, fields and depth', async () => {
    const few = await captureSnapshot(fakeClient(pythonSession()), base({ limits: { maxObjects: 2 } }));
    expect(Object.keys(few.objects)).toHaveLength(2);
    expect(few.stats.truncated).toBe(true);
    const mod = few.frames[3]?.locals ?? [];
    expect(mod.find((l) => l.name === 'n1')?.value).toBeDefined();

    const narrow = await captureSnapshot(fakeClient(pythonSession()), base({ limits: { maxFieldsPerObject: 1 } }));
    expect(narrow.objects['id:1001']?.fields).toHaveLength(1);
    expect(narrow.objects['id:1001']?.truncated).toBe(true);

    const shallow = await captureSnapshot(fakeClient(pythonSession()), base({ limits: { maxDepth: 1 } }));
    expect(shallow.objects['id:2002']?.truncated).toBe(true);
    expect(shallow.objects['id:2002']?.fields).toEqual([]);

    const fewFrames = await captureSnapshot(fakeClient(pythonSession()), base({ limits: { maxFrames: 2 } }));
    expect(fewFrames.frames).toHaveLength(2);
  });
});

describe('malformed and failing responses', () => {
  it('skips malformed parts without throwing', async () => {
    const s: FakeSession = {
      stackFrames: [
        null,
        5,
        { id: 'x', name: 'bad' },
        { id: 1, name: 'f', line: 'oops', source: { path: 7 } },
        { id: 2, name: 'g', line: 3, source: { path: '/a.py' } },
        { id: 3, name: 'h', line: 4, source: { path: '/b.py' } },
      ],
      scopes: {
        1: 'bad',
        2: [null, { variablesReference: 1 }, { name: 'Locals', variablesReference: 20, presentationHint: 'locals' }],
        3: new Error('scopes failed'),
      },
      variables: {
        20: { variables: [null, 3, { name: 5 }, { name: 'ok', value: 9, variablesReference: -3 }, v('o', 'obj', 'T', 21)] },
        21: new Error('children failed'),
      },
    };
    const snap = await captureSnapshot(fakeClient(s), base());
    expect(snap.frames.map((f) => f.name)).toEqual(['f', 'g', 'h']);
    expect(snap.frames[0]?.line).toBe(0);
    expect(snap.frames[1]?.locals).toEqual([
      { name: 'ok', value: '' },
      { name: 'o', to: 'ref:21@5' },
    ]);
    expect(snap.objects['ref:21@5']?.truncated).toBe(true);
    expect(snap.frames[2]?.locals).toEqual([]);
  });

  it('throws CaptureError when stackTrace fails or is unusable', async () => {
    const failing = fakeClient({ stackFrames: new Error('no thread'), scopes: {}, variables: {} });
    await expect(captureSnapshot(failing, base())).rejects.toBeInstanceOf(CaptureError);
    const garbage = { request: async () => 'nonsense' };
    await expect(captureSnapshot(garbage, base())).rejects.toBeInstanceOf(CaptureError);
  });
});

describe('cancellation', () => {
  it('throws CaptureCancelled at the next request boundary', async () => {
    const signal = { cancelled: false };
    const client = fakeClient(pythonSession(), {
      onRequest: (n) => {
        if (n === 3) signal.cancelled = true;
      },
    });
    await expect(captureSnapshot(client, base({ signal }))).rejects.toBeInstanceOf(CaptureCancelled);
    expect(client.calls.length).toBeLessThanOrEqual(4);
  });

  it('throws before sending anything when already cancelled', async () => {
    const client = fakeClient(pythonSession());
    await expect(captureSnapshot(client, base({ signal: { cancelled: true } }))).rejects.toBeInstanceOf(
      CaptureCancelled,
    );
    expect(client.calls).toHaveLength(0);
  });

  it('is not swallowed by the per-item failure handling', async () => {
    const signal = { cancelled: false };
    const client = fakeClient(pythonSession(), {
      onRequest: (n) => {
        if (n === 8) signal.cancelled = true; // lands inside an evaluate/variables sequence
      },
    });
    await expect(captureSnapshot(client, base({ signal }))).rejects.toBeInstanceOf(CaptureCancelled);
  });
});
