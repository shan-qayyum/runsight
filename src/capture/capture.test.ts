import { describe, expect, it } from 'vitest';
import { CaptureCancelled, CaptureError, captureSnapshot } from './capture';
import type { CaptureOptions } from './capture';
import { fakeClient, v } from './fixtures/fakeDap';
import type { FakeSession } from './fixtures/fakeDap';
import { commonJsSession, esModuleSession, jsSession } from './fixtures/js';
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
    // The chain sits in the outer <module> frame; give outer frames full depth here (per-frame depth is tested in depth.test.ts).
    const snap = await captureSnapshot(fakeClient(pythonSession()), base({ limits: { outerFrameDepth: 4 } }));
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
    const snap = await captureSnapshot(client, base({ limits: { outerFrameDepth: 4 } }));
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
    // Batching changed this: the frame's locals are now asked about in one expression instead of one each.
    expect(ev?.args).toMatchObject({ expression: '[id(lst), id(d), id(n1), id(alias)]', frameId: 4, context: 'watch' });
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
    const snap = await captureSnapshot(fakeClient(pythonSession()), base({ limits: { outerFrameDepth: 4 } }));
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
    // Past the depth limit a value is shown as its summary text, not as an empty box, and the cut is reported.
    expect(shallow.objects['id:2002']).toBeUndefined();
    expect(shallow.objects['id:2001']?.fields.find((f) => f.name === 'next')).toEqual({ name: 'next', value: '<Node object at 0x2>', type: 'Node' });
    expect(shallow.stats.truncated).toBe(true);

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

// ---------- phase 2 ----------

const userFrame = (id: number, name: string, path = '/work/deep.py'): Record<string, unknown> => ({
  id,
  name,
  line: 3,
  source: { name: path.split('/').pop(), path },
});

/** `depth` recursion: ids 1..n are `depth` (innermost first), then `<module>`. */
function deepFrames(n: number): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (let i = 1; i <= n; i++) out.push(userFrame(i, 'depth'));
  out.push(userFrame(n + 1, '<module>'));
  return out;
}

const stackCalls = (c: { calls: { command: string; args: Record<string, unknown> }[] }) =>
  c.calls.filter((x) => x.command === 'stackTrace').map((x) => x.args);

describe('deep stacks (phase 2)', () => {
  it('41 frames with totalFrames: fetches the outermost frames, keeps 6 + 2, hiddenFrames exact', async () => {
    const client = fakeClient({ stackFrames: deepFrames(40), scopes: {}, variables: {} });
    const snap = await captureSnapshot(client, base());
    expect(snap.frames.map((f) => [f.index, f.name])).toEqual([
      [0, 'depth'], [1, 'depth'], [2, 'depth'], [3, 'depth'], [4, 'depth'], [5, 'depth'],
      [6, 'depth'], [7, '<module>'],
    ]);
    expect(snap.hiddenFrames).toEqual({ afterIndex: 5, count: 33, names: ['depth'] });
    expect(snap.stats.truncated).toBe(true);
    expect(stackCalls(client)).toEqual([
      { threadId: 1, startFrame: 0, levels: 24 },
      { threadId: 1, startFrame: 24, levels: 17 },
    ]);
  });

  it('41 frames without totalFrames: uses only what was fetched', async () => {
    const client = fakeClient({ stackFrames: deepFrames(40), scopes: {}, variables: {}, totalFrames: 'omit' });
    const snap = await captureSnapshot(client, base());
    expect(stackCalls(client)).toHaveLength(1);
    expect(snap.frames).toHaveLength(8);
    expect(snap.frames[7]?.name).toBe('depth');
    expect(snap.hiddenFrames).toEqual({ afterIndex: 5, count: 16, names: ['depth'] });
    expect(snap.stats.truncated).toBe(true);
  });

  it('ignores an untrusted totalFrames (string, negative, NaN, below what was received)', async () => {
    for (const totalFrames of ['41', -4, NaN, null, 3]) {
      const client = fakeClient({ stackFrames: deepFrames(40), scopes: {}, variables: {}, totalFrames });
      const snap = await captureSnapshot(client, base());
      expect(stackCalls(client)).toHaveLength(1);
      expect(snap.hiddenFrames).toEqual({ afterIndex: 5, count: 16, names: ['depth'] });
    }
  });

  it('a huge totalFrames costs at most 3 extra stackTrace requests and never throws', async () => {
    const client = fakeClient({ stackFrames: deepFrames(40), scopes: {}, variables: {}, totalFrames: 1e15 });
    const snap = await captureSnapshot(client, base());
    expect(stackCalls(client).length).toBeLessThanOrEqual(4);
    expect(snap.frames).toHaveLength(8);
    expect(snap.stats.truncated).toBe(true);
    expect(snap.hiddenFrames?.count).toBeGreaterThanOrEqual(16);
  });

  it('node-shaped stack: the module frame sits below 7 loader frames and is still kept', async () => {
    const internal = (id: number): Record<string, unknown> =>
      userFrame(id, 'Module._compile', 'node:internal/modules/cjs/loader');
    const frames = [...deepFrames(41)];
    for (let i = 0; i < 7; i++) frames.push(internal(100 + i));
    const client = fakeClient({ stackFrames: frames, scopes: {}, variables: {}, totalFrames: 49 });
    const snap = await captureSnapshot(client, base({ sessionType: 'pwa-node' }));
    expect(snap.frames).toHaveLength(8);
    expect(snap.frames[7]?.name).toBe('<module>');
    expect(snap.hiddenFrames).toEqual({ afterIndex: 5, count: 34, names: ['depth'] });
    expect(snap.stats.truncated).toBe(true);
    expect(stackCalls(client)).toEqual([
      { threadId: 1, startFrame: 0, levels: 24 },
      { threadId: 1, startFrame: 29, levels: 20 },
    ]);
  });

  it('hiddenFrames names: distinct, in stack order, at most 3', async () => {
    const frames: Record<string, unknown>[] = [];
    const names = ['a', 'b', 'a', 'c', 'd', 'e', 'f', 'g', 'a', 'b', 'c', 'd', 'e', 'm'];
    names.forEach((n, i) => frames.push(userFrame(i + 1, n)));
    const snap = await captureSnapshot(fakeClient({ stackFrames: frames, scopes: {}, variables: {} }), base());
    // kept: first 6 (a b a c d e), last 2 (e m); hidden: f g a b c d
    expect(snap.hiddenFrames).toEqual({ afterIndex: 5, count: 6, names: ['f', 'g', 'a'] });
  });

  it('a short stack has no hiddenFrames and is not truncated', async () => {
    const snap = await captureSnapshot(fakeClient({ stackFrames: deepFrames(5), scopes: {}, variables: {} }), base());
    expect(snap.frames).toHaveLength(6);
    expect(snap.hiddenFrames).toBeUndefined();
    expect(snap.stats.truncated).toBe(false);
  });

  it('survives a failing outer-frame request by reporting what it knows', async () => {
    const client = fakeClient({ stackFrames: deepFrames(40), scopes: {}, variables: {} });
    const orig = client.request.bind(client);
    client.request = async (command, args) => {
      if (command === 'stackTrace' && args.startFrame !== 0) throw new Error('nope');
      return orig(command, args);
    };
    const snap = await captureSnapshot(client, base());
    expect(snap.frames).toHaveLength(8);
    expect(snap.hiddenFrames?.afterIndex).toBe(5);
    expect(snap.stats.truncated).toBe(true);
  });
});

describe('CommonJS module wrapper (phase 4)', () => {
  it('names the top frame <module> and draws only user variables, nothing from `module`', async () => {
    const client = fakeClient(commonJsSession());
    const snap = await captureSnapshot(client, base({ sessionType: 'pwa-node' }));
    expect(snap.frames.map((f) => f.name)).toEqual(['total', 'Customer.addOrder', '<module>']);
    expect(snap.frames[2]?.locals.map((l) => l.name)).toEqual(['items']);
    expect(Object.values(snap.objects).map((o) => o.type).sort()).toEqual(['Array', 'Till']);
    const asked = client.calls.filter((c) => c.command === 'variables').map((c) => c.args.variablesReference);
    for (const wrapper of [30, 31, 32, 33]) expect(asked).not.toContain(wrapper);
    const probed = client.calls.filter((c) => c.command === 'evaluate').map((c) => String(c.args.expression));
    expect(probed.join('\n')).not.toMatch(/\((module|exports)\)/);
  });

  it('keeps `this` and a variable called `module` in an ordinary function frame', async () => {
    const snap = await captureSnapshot(fakeClient(commonJsSession()), base({ sessionType: 'pwa-node' }));
    expect(snap.frames[0]?.locals.map((l) => l.name)).toEqual(['module', 'this']);
  });

  it('still detects the wrapper when `exports` is a function (and so is itself hidden)', async () => {
    const session = commonJsSession();
    const top = (session.variables as Record<number, { name: string; type?: string }[]>)[40] ?? [];
    for (const row of top) if (row.name === 'exports') row.type = 'Function';
    const snap = await captureSnapshot(fakeClient(session), base({ sessionType: 'pwa-node' }));
    expect(snap.frames[2]?.name).toBe('<module>');
    expect(snap.frames[2]?.locals.map((l) => l.name)).toEqual(['items']);
  });

  it('leaves an ES module frame as it was', async () => {
    const snap = await captureSnapshot(fakeClient(esModuleSession()), base({ sessionType: 'pwa-node' }));
    expect(snap.frames[0]?.name).toBe('<anonymous>');
    expect(snap.frames[0]?.locals.map((l) => l.name)).toEqual(['this', 'total']);
  });

  it('strips `global.` from the names listed for hidden frames too', async () => {
    const stackFrames = Array.from({ length: 12 }, (_, i) => userFrame(i + 1, 'global.walk', '/w/a.js'));
    const snap = await captureSnapshot(fakeClient({ stackFrames, scopes: {}, variables: {} }), base({ sessionType: 'pwa-node' }));
    expect(snap.hiddenFrames?.names).toEqual(['walk']);
  });
});

describe('this as the global object (phase 2)', () => {
  const session = (): FakeSession => ({
    stackFrames: [userFrame(1, 'f', '/w/a.js'), userFrame(2, 'method', '/w/a.js')],
    scopes: {
      1: [{ name: 'Local', variablesReference: 10, presentationHint: 'locals' }],
      2: [{ name: 'Local', variablesReference: 20, presentationHint: 'locals' }],
    },
    variables: {
      10: [v('this', 'global {global: global}', 'global', 30), v('x', '1', 'number')],
      20: [v('this', 'Counter {n: 1}', 'Counter', 31), v('y', '2', 'number')],
      30: [v('console', 'console', 'object', 40)],
      31: [v('n', '1', 'number')],
    },
  });

  it('drops the global `this` and never expands it, but keeps a class instance `this`', async () => {
    const client = fakeClient(session());
    const snap = await captureSnapshot(client, base({ sessionType: 'pwa-node', identityProbe: false }));
    expect(snap.frames[0]?.locals.map((l) => l.name)).toEqual(['x']);
    expect(snap.frames[1]?.locals.map((l) => l.name)).toEqual(['this', 'y']);
    expect(Object.keys(snap.objects)).toEqual(['ref:31@5']);
    const asked = client.calls.filter((c) => c.command === 'variables').map((c) => c.args.variablesReference);
    expect(asked).not.toContain(30);
  });
});

describe('bounded objects (phase 2)', () => {
  const listSession = (n: number, extra: Record<string, unknown> = {}): FakeSession => {
    const kids: Record<string, unknown>[] = [];
    const variables: Record<number, unknown> = {};
    for (let i = 0; i < n; i++) {
      kids.push(v(String(i), `{'id': ${i}}`, 'dict', 100 + i));
      variables[100 + i] = [v('id', String(i), 'int')];
    }
    variables[10] = [{ ...v('customers', `[… ${n} items]`, 'list', 11), ...extra }];
    variables[11] = kids;
    return {
      stackFrames: [userFrame(1, '<module>')],
      scopes: { 1: [{ name: 'Locals', variablesReference: 10, presentationHint: 'locals' }] },
      variables,
    };
  };

  it('60-element list: 12 fields, totalFields 60, 6 expanded, the rest summary values, truncated everywhere', async () => {
    const snap = await captureSnapshot(fakeClient(listSession(60)), base({ identityProbe: false }));
    const list = snap.objects['ref:11@5'];
    expect(list?.fields).toHaveLength(12);
    expect(list?.totalFields).toBe(60);
    expect(list?.truncated).toBe(true);
    expect(list?.fields.slice(0, 6).every((f) => f.to !== undefined && f.value === undefined)).toBe(true);
    const rest = list?.fields.slice(6) ?? [];
    expect(rest.every((f) => f.to === undefined && f.value?.startsWith("{'id'") === true && f.type === 'dict')).toBe(true);
    expect(Object.keys(snap.objects)).toHaveLength(7);
    expect(snap.stats.truncated).toBe(true);
  });

  it('exactly 12 object children: no totalFields, but only 6 expanded so still cut', async () => {
    const snap = await captureSnapshot(fakeClient(listSession(12)), base({ identityProbe: false }));
    const list = snap.objects['ref:11@5'];
    expect(list?.fields).toHaveLength(12);
    expect(list?.totalFields).toBeUndefined();
    // 12 object children: only 6 may be expanded, so it is still cut
    expect(list?.truncated).toBe(true);
    expect(snap.stats.truncated).toBe(true);
  });

  it('more than 6 object children but 8 fields: not capped, parent marked truncated, totalFields absent', async () => {
    const snap = await captureSnapshot(fakeClient(listSession(8)), base({ identityProbe: false }));
    const list = snap.objects['ref:11@5'];
    expect(list?.fields).toHaveLength(8);
    expect(list?.totalFields).toBeUndefined();
    expect(list?.truncated).toBe(true);
    expect(list?.fields.filter((f) => f.to !== undefined)).toHaveLength(6);
  });

  it('6 object children: all expanded, nothing truncated', async () => {
    const snap = await captureSnapshot(fakeClient(listSession(6)), base({ identityProbe: false }));
    expect(snap.objects['ref:11@5']?.truncated).toBe(false);
    expect(snap.stats.truncated).toBe(false);
  });

  it('13 primitive children: 12 kept, totalFields 13', async () => {
    const kids = Array.from({ length: 13 }, (_, i) => v(String(i), String(i), 'int'));
    const s: FakeSession = {
      stackFrames: [userFrame(1, '<module>')],
      scopes: { 1: [{ name: 'Locals', variablesReference: 10, presentationHint: 'locals' }] },
      variables: { 10: [v('xs', '[…]', 'list', 11)], 11: kids },
    };
    const snap = await captureSnapshot(fakeClient(s), base({ identityProbe: false }));
    const o = snap.objects['ref:11@5'];
    expect(o?.fields).toHaveLength(12);
    expect(o?.totalFields).toBe(13);
    expect(o?.truncated).toBe(true);
    expect(snap.stats.truncated).toBe(true);
  });

  it('uses indexedVariables + namedVariables when larger than what came back; ignores bad counts', async () => {
    const s = listSession(3, { indexedVariables: 100, namedVariables: 2 });
    const snap = await captureSnapshot(fakeClient(s), base({ identityProbe: false }));
    const o = snap.objects['ref:11@5'];
    expect(o?.fields).toHaveLength(3);
    expect(o?.totalFields).toBe(102);
    expect(o?.truncated).toBe(true);
    expect(snap.stats.truncated).toBe(true);

    for (const extra of [
      { indexedVariables: 'many' },
      { indexedVariables: -5, namedVariables: NaN },
      { indexedVariables: 3 },
    ]) {
      const ok = await captureSnapshot(fakeClient(listSession(3, extra)), base({ identityProbe: false }));
      expect(ok.objects['ref:11@5']?.totalFields).toBeUndefined();
      expect(ok.objects['ref:11@5']?.truncated).toBe(false);
    }
  });
});
