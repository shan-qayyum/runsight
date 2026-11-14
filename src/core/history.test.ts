import { describe, expect, it } from 'vitest';
import { current, emptyHistory, goTo, isLive, previousOfCursor, pushSnapshot, step, toLive } from './history';
import type { History } from './history';
import { HISTORY_LIMIT } from './types';
import type { Snapshot } from './types';

function snap(seq: number): Snapshot {
  return {
    seq,
    at: seq,
    sessionType: 'debugpy',
    threadId: 1,
    frames: [],
    objects: {},
    stats: { ms: 0, requests: 0, truncated: false, probes: 0, probeHits: 0 },
  };
}

function build(n: number, limit?: number): History {
  let h = emptyHistory();
  for (let i = 0; i < n; i++) h = pushSnapshot(h, snap(i), limit);
  return h;
}

describe('history', () => {
  it('empty history', () => {
    const h = emptyHistory();
    expect(h).toEqual({ items: [], cursor: -1 });
    expect(current(h)).toBeNull();
    expect(previousOfCursor(h)).toBeNull();
    expect(isLive(h)).toBe(true);
    expect(goTo(h, 3)).toEqual({ items: [], cursor: -1 });
    expect(step(h, 1)).toEqual({ items: [], cursor: -1 });
    expect(toLive(h)).toEqual({ items: [], cursor: -1 });
  });

  it('first push goes live', () => {
    const h = pushSnapshot(emptyHistory(), snap(0));
    expect(h.cursor).toBe(0);
    expect(current(h)?.seq).toBe(0);
    expect(previousOfCursor(h)).toBeNull();
    expect(isLive(h)).toBe(true);
  });

  it('push while live follows live', () => {
    const h = build(3);
    expect(h.cursor).toBe(2);
    expect(current(h)?.seq).toBe(2);
    expect(previousOfCursor(h)?.seq).toBe(1);
  });

  it('push while rewound stays on the same snapshot', () => {
    let h = build(3);
    h = goTo(h, 0);
    expect(isLive(h)).toBe(false);
    h = pushSnapshot(h, snap(3));
    expect(h.items).toHaveLength(4);
    expect(h.cursor).toBe(0);
    expect(current(h)?.seq).toBe(0);
    expect(isLive(h)).toBe(false);
  });

  it('goTo clamps and step moves', () => {
    const h = build(4);
    expect(goTo(h, -5).cursor).toBe(0);
    expect(goTo(h, 99).cursor).toBe(3);
    expect(step(h, -1).cursor).toBe(2);
    expect(step(h, -10).cursor).toBe(0);
    expect(step(goTo(h, 0), 2).cursor).toBe(2);
    expect(step(h, 1).cursor).toBe(3);
  });

  it('toLive jumps to the last item', () => {
    const h = toLive(goTo(build(4), 1));
    expect(h.cursor).toBe(3);
    expect(isLive(h)).toBe(true);
  });

  it('previousOfCursor is the item before the cursor', () => {
    const h = goTo(build(4), 2);
    expect(previousOfCursor(h)?.seq).toBe(1);
    expect(previousOfCursor(goTo(h, 0))).toBeNull();
  });

  it('limit overflow while live drops the oldest and stays live', () => {
    const h = build(5, 3);
    expect(h.items.map((s) => s.seq)).toEqual([2, 3, 4]);
    expect(h.cursor).toBe(2);
    expect(isLive(h)).toBe(true);
  });

  it('limit overflow while rewound shifts the cursor to keep the same snapshot', () => {
    let h = build(3, 3);
    h = goTo(h, 2 - 1); // seq 1
    h = pushSnapshot(h, snap(3), 3);
    expect(h.items.map((s) => s.seq)).toEqual([1, 2, 3]);
    expect(current(h)?.seq).toBe(1);
    expect(h.cursor).toBe(0);
  });

  it('limit overflow drops the snapshot under the cursor: cursor goes to 0', () => {
    let h = build(3, 3);
    h = goTo(h, 0); // seq 0, will be dropped
    h = pushSnapshot(h, snap(3), 3);
    expect(h.items.map((s) => s.seq)).toEqual([1, 2, 3]);
    expect(h.cursor).toBe(0);
    expect(current(h)?.seq).toBe(1);
  });

  it('defaults to HISTORY_LIMIT', () => {
    const h = build(HISTORY_LIMIT + 5);
    expect(h.items).toHaveLength(HISTORY_LIMIT);
    expect(h.items[0]?.seq).toBe(5);
    expect(h.cursor).toBe(HISTORY_LIMIT - 1);
  });

  it('never mutates its input', () => {
    const base = build(3);
    const frozen: History = Object.freeze({ items: Object.freeze([...base.items]) as Snapshot[], cursor: 1 });
    const before = JSON.stringify(frozen);
    pushSnapshot(frozen, snap(9), 3);
    goTo(frozen, 0);
    step(frozen, 1);
    toLive(frozen);
    expect(JSON.stringify(frozen)).toBe(before);
  });
});
