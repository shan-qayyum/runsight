import { describe, expect, it } from 'vitest';
import { diffSnapshots } from './diff';
import type { Field, FrameView, ObjNode, Snapshot } from './types';

function obj(key: string, fields: Field[], stable = true, summary = key): ObjNode {
  return { key, type: 'T', summary, fields, truncated: false, stable };
}

function frame(name: string, locals: Field[] = []): FrameView {
  return { index: 0, name, line: 1, locals };
}

function snap(frames: FrameView[], objects: ObjNode[] = []): Snapshot {
  const map: Record<string, ObjNode> = {};
  for (const o of objects) map[o.key] = o;
  return {
    seq: 0,
    at: 0,
    sessionType: 'debugpy',
    threadId: 1,
    frames: frames.map((f, i) => ({ ...f, index: i })),
    objects: map,
    stats: { ms: 0, requests: 0, truncated: false, probes: 0, probeHits: 0 },
  };
}

function deepFreeze<T>(v: T): T {
  if (v && typeof v === 'object') {
    for (const c of Object.values(v as Record<string, unknown>)) deepFreeze(c);
    Object.freeze(v);
  }
  return v;
}

describe('diffSnapshots', () => {
  it('returns null when prev is null', () => {
    expect(diffSnapshots(null, snap([frame('main')]))).toBeNull();
  });

  it('reports created and removed stable keys only', () => {
    const prev = snap([frame('main')], [obj('id:1', []), obj('ref:5@0', [], false)]);
    const next = snap([frame('main')], [obj('id:2', []), obj('ref:6@1', [], false)]);
    const d = diffSnapshots(prev, next);
    expect(d?.created).toEqual(['id:2']);
    expect(d?.removed).toEqual(['id:1']);
    expect(d?.changed).toEqual({});
  });

  it('does not report an unstable key as changed even if the same key text appears', () => {
    const prev = snap([frame('main')], [obj('ref:5@0', [{ name: 'a', value: '1' }], false)]);
    const next = snap([frame('main')], [obj('ref:5@0', [{ name: 'a', value: '2' }], false)]);
    const d = diffSnapshots(prev, next);
    expect(d?.created).toEqual([]);
    expect(d?.removed).toEqual([]);
    expect(d?.changed).toEqual({});
  });

  it('reports changed fields: added, removed, changed value, changed target (sorted)', () => {
    const prev = snap(
      [frame('main')],
      [
        obj('id:1', [
          { name: 'z', value: '1' },
          { name: 'gone', value: '0' },
          { name: 'same', value: 's' },
          { name: 'p', to: 'id:2' },
        ]),
        obj('id:2', []),
        obj('id:3', []),
      ],
    );
    const next = snap(
      [frame('main')],
      [
        obj('id:1', [
          { name: 'z', value: '2' },
          { name: 'same', value: 's' },
          { name: 'added', value: 'x' },
          { name: 'p', to: 'id:3' },
        ]),
        obj('id:2', []),
        obj('id:3', []),
      ],
    );
    expect(diffSnapshots(prev, next)?.changed).toEqual({ 'id:1': ['added', 'gone', 'p', 'z'] });
  });

  it('counts a switch between value and to as changed', () => {
    const prev = snap([frame('main')], [obj('id:1', [{ name: 'a', value: 'None' }]), obj('id:2', [])]);
    const next = snap([frame('main')], [obj('id:1', [{ name: 'a', to: 'id:2' }]), obj('id:2', [])]);
    expect(diffSnapshots(prev, next)?.changed).toEqual({ 'id:1': ['a'] });
  });

  it('ignores type-only differences and unchanged objects', () => {
    const prev = snap([frame('main')], [obj('id:1', [{ name: 'a', value: '1', type: 'int' }])]);
    const next = snap([frame('main')], [obj('id:1', [{ name: 'a', value: '1', type: 'long' }])]);
    expect(diffSnapshots(prev, next)?.changed).toEqual({});
  });

  it('reports frames pushed with no false changedLocals for a recursion frame', () => {
    const prev = snap([frame('fact', [{ name: 'n', value: '3' }]), frame('main', [{ name: 'x', value: '1' }])]);
    const next = snap([
      frame('fact', [{ name: 'n', value: '2' }]),
      frame('fact', [{ name: 'n', value: '3' }]),
      frame('main', [{ name: 'x', value: '1' }]),
    ]);
    // outermost-first: main matches main; then fact(prev idx 0) matches fact(next idx 1) -> common = 2
    const d = diffSnapshots(prev, next);
    expect(d?.framesPushed).toBe(1);
    expect(d?.framesPopped).toBe(0);
    expect(d?.changedLocals).toEqual({});
  });

  it('reports frames popped', () => {
    const prev = snap([frame('f'), frame('g'), frame('main')]);
    const next = snap([frame('main')]);
    const d = diffSnapshots(prev, next);
    expect(d?.framesPopped).toBe(2);
    expect(d?.framesPushed).toBe(0);
  });

  it('stops matching at the first differing name from the outermost', () => {
    const prev = snap([frame('a'), frame('main')]);
    const next = snap([frame('b'), frame('main')]);
    const d = diffSnapshots(prev, next);
    expect(d?.framesPushed).toBe(1);
    expect(d?.framesPopped).toBe(1);
  });

  it('keys changedLocals by index in next.frames, sorted, omitting unchanged frames', () => {
    const prev = snap([
      frame('inner', [{ name: 'a', value: '1' }]),
      frame('main', [
        { name: 'y', value: '1' },
        { name: 'x', value: '1' },
      ]),
    ]);
    const next = snap([
      frame('inner', [{ name: 'a', value: '1' }]),
      frame('main', [
        { name: 'y', value: '2' },
        { name: 'x', value: '5' },
        { name: 'w', value: '0' },
      ]),
    ]);
    expect(diffSnapshots(prev, next)?.changedLocals).toEqual({ 1: ['w', 'x', 'y'] });
  });

  it('counts a new local as changed, a removed local as not', () => {
    const prev = snap([frame('main', [{ name: 'a', value: '1' }, { name: 'b', value: '2' }])]);
    const next = snap([frame('main', [{ name: 'a', value: '1' }, { name: 'c', value: '3' }])]);
    expect(diffSnapshots(prev, next)?.changedLocals).toEqual({ 0: ['c'] });
  });

  it('stable-target local changes when the key changes', () => {
    const prev = snap([frame('main', [{ name: 'l', to: 'id:1' }])], [obj('id:1', [])]);
    const next = snap([frame('main', [{ name: 'l', to: 'id:2' }])], [obj('id:2', [])]);
    expect(diffSnapshots(prev, next)?.changedLocals).toEqual({ 0: ['l'] });
  });

  it('unstable-target local is not changed just because the ref key differs', () => {
    const prev = snap([frame('main', [{ name: 'l', to: 'ref:4@0' }])], [obj('ref:4@0', [], false, '[1, 2]')]);
    const next = snap([frame('main', [{ name: 'l', to: 'ref:9@1' }])], [obj('ref:9@1', [], false, '[1, 2]')]);
    expect(diffSnapshots(prev, next)?.changedLocals).toEqual({});
  });

  it('unstable-target local is changed when the displayed summary changed', () => {
    const prev = snap([frame('main', [{ name: 'l', to: 'ref:4@0' }])], [obj('ref:4@0', [], false, '[1, 2]')]);
    const next = snap([frame('main', [{ name: 'l', to: 'ref:9@1' }])], [obj('ref:9@1', [], false, '[1, 2, 3]')]);
    expect(diffSnapshots(prev, next)?.changedLocals).toEqual({ 0: ['l'] });
  });

  it('unstable-target local is changed when it switches between to and value', () => {
    const prev = snap([frame('main', [{ name: 'l', to: 'ref:4@0' }])], [obj('ref:4@0', [], false)]);
    const next = snap([frame('main', [{ name: 'l', value: 'None' }])]);
    expect(diffSnapshots(prev, next)?.changedLocals).toEqual({ 0: ['l'] });
  });

  it('does not mutate frozen inputs', () => {
    const prev = deepFreeze(snap([frame('main', [{ name: 'a', value: '1' }])], [obj('id:1', [{ name: 'f', value: '1' }])]));
    const next = deepFreeze(snap([frame('main', [{ name: 'a', value: '2' }])], [obj('id:1', [{ name: 'f', value: '2' }])]));
    const before = JSON.stringify([prev, next]);
    const d = diffSnapshots(prev, next);
    expect(d?.changed).toEqual({ 'id:1': ['f'] });
    expect(JSON.stringify([prev, next])).toBe(before);
  });
});
