import { describe, expect, it } from 'vitest';
import { layoutSnapshot } from './layout';
import { LAYOUT } from './types';
import type { Field, FrameView, LayoutBox, ObjNode, Snapshot } from './types';

function obj(key: string, fields: Field[] = []): ObjNode {
  return { key, type: 'T', summary: key, fields, truncated: false, stable: true };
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

function box(boxes: LayoutBox[], id: string): LayoutBox {
  const b = boxes.find((x) => x.id === id);
  if (!b) throw new Error(`no box ${id}`);
  return b;
}

const col = (n: number) => LAYOUT.objectX + n * (LAYOUT.objectW + LAYOUT.columnGap);

describe('layoutSnapshot', () => {
  it('lays out an empty snapshot', () => {
    const l = layoutSnapshot(snap([]));
    expect(l.boxes).toEqual([]);
    expect(l.width).toBe(LAYOUT.pad);
    expect(l.height).toBe(LAYOUT.pad);
  });

  it('stacks frames innermost at top with ids from the outermost', () => {
    const s = snap([frame('inner', [{ name: 'a', value: '1' }, { name: 'b', value: '2' }]), frame('mid'), frame('main', [{ name: 'x', value: '1' }])]);
    const l = layoutSnapshot(s);
    const inner = box(l.boxes, 'frame:2');
    const mid = box(l.boxes, 'frame:1');
    const main = box(l.boxes, 'frame:0');
    expect(inner).toEqual({ id: 'frame:2', kind: 'frame', x: LAYOUT.frameX, y: LAYOUT.pad, w: LAYOUT.frameW, h: LAYOUT.headerH + LAYOUT.rowH * 2 });
    expect(mid.y).toBe(inner.y + inner.h + LAYOUT.frameGap);
    expect(mid.h).toBe(LAYOUT.headerH + LAYOUT.rowH); // empty locals -> 1 row
    expect(main.y).toBe(mid.y + mid.h + LAYOUT.frameGap);
    expect(main.h).toBe(LAYOUT.headerH + LAYOUT.rowH);
    expect(l.boxes.map((b) => b.id)).toEqual(['frame:2', 'frame:1', 'frame:0']);
  });

  it('places objects in columns by depth and stacks them per column', () => {
    const s = snap(
      [frame('main', [{ name: 'a', to: 'id:1' }, { name: 'b', to: 'id:2' }])],
      [
        obj('id:1', [{ name: 'n', to: 'id:3' }]),
        obj('id:2', [{ name: 'p', value: '1' }, { name: 'q', value: '2' }]),
        obj('id:3'),
      ],
    );
    const l = layoutSnapshot(s);
    const o1 = box(l.boxes, 'id:1');
    const o2 = box(l.boxes, 'id:2');
    const o3 = box(l.boxes, 'id:3');
    expect(o1).toEqual({ id: 'id:1', kind: 'object', x: col(0), y: LAYOUT.pad, w: LAYOUT.objectW, h: LAYOUT.headerH + LAYOUT.rowH });
    expect(o2.x).toBe(col(0));
    expect(o2.y).toBe(o1.y + o1.h + LAYOUT.rowGap);
    expect(o2.h).toBe(LAYOUT.headerH + LAYOUT.rowH * 2);
    expect(o3.x).toBe(col(1));
    expect(o3.y).toBe(LAYOUT.pad);
  });

  it('places a shared object once, at its first reach (innermost frame first)', () => {
    const s = snap(
      [frame('inner', [{ name: 'a', to: 'id:1' }]), frame('main', [{ name: 'b', to: 'id:2' }, { name: 'c', to: 'id:1' }])],
      [obj('id:1'), obj('id:2', [{ name: 'k', to: 'id:1' }])],
    );
    const l = layoutSnapshot(s);
    expect(l.boxes.filter((b) => b.id === 'id:1')).toHaveLength(1);
    expect(box(l.boxes, 'id:1').x).toBe(col(0));
    expect(box(l.boxes, 'id:1').y).toBe(LAYOUT.pad);
    expect(box(l.boxes, 'id:2').y).toBeGreaterThan(LAYOUT.pad);
  });

  it('is breadth-first: a depth-0 object beats a deeper reach even if listed later', () => {
    // frame local a -> id:1 -> id:2 ; frame local b -> id:2. id:2 must be depth 0.
    const s = snap(
      [frame('main', [{ name: 'a', to: 'id:1' }, { name: 'b', to: 'id:2' }])],
      [obj('id:1', [{ name: 'n', to: 'id:2' }]), obj('id:2')],
    );
    expect(box(layoutSnapshot(s).boxes, 'id:2').x).toBe(col(0));
  });

  it('caps columns at maxColumns - 1', () => {
    const objs: ObjNode[] = [];
    const n = 8;
    for (let i = 0; i < n; i++) objs.push(obj(`id:${i}`, i + 1 < n ? [{ name: 'next', to: `id:${i + 1}` }] : []));
    const s = snap([frame('main', [{ name: 'head', to: 'id:0' }])], objs);
    const l = layoutSnapshot(s);
    expect(box(l.boxes, 'id:0').x).toBe(col(0));
    expect(box(l.boxes, 'id:3').x).toBe(col(3));
    expect(box(l.boxes, 'id:4').x).toBe(col(LAYOUT.maxColumns - 1));
    expect(box(l.boxes, 'id:7').x).toBe(col(LAYOUT.maxColumns - 1));
    // capped column stacks vertically without overlap
    const capped = l.boxes.filter((b) => b.x === col(3)).sort((a, b) => a.y - b.y);
    expect(capped).toHaveLength(5);
    for (let i = 1; i < capped.length; i++) expect(capped[i]!.y).toBe(capped[i - 1]!.y + capped[i - 1]!.h + LAYOUT.rowGap);
  });

  it('handles cycles', () => {
    const s = snap([frame('main', [{ name: 'a', to: 'id:1' }])], [obj('id:1', [{ name: 'next', to: 'id:1' }])]);
    expect(layoutSnapshot(s).boxes.filter((b) => b.kind === 'object')).toHaveLength(1);
  });

  it('omits unreachable objects and ignores dangling references', () => {
    const s = snap([frame('main', [{ name: 'a', to: 'id:1' }, { name: 'd', to: 'id:missing' }])], [obj('id:1'), obj('id:orphan')]);
    const ids = layoutSnapshot(s).boxes.map((b) => b.id);
    expect(ids).toContain('id:1');
    expect(ids).not.toContain('id:orphan');
    expect(ids).not.toContain('id:missing');
  });

  it('computes width and height from the furthest edge plus pad', () => {
    const tall = snap(
      [frame('main', [{ name: 'a', to: 'id:1' }])],
      [obj('id:1', Array.from({ length: 30 }, (_, i) => ({ name: `f${i}`, value: '0' })))],
    );
    const l = layoutSnapshot(tall);
    const o = box(l.boxes, 'id:1');
    const f = box(l.boxes, 'frame:0');
    expect(l.width).toBe(o.x + o.w + LAYOUT.pad);
    expect(l.height).toBe(Math.max(o.y + o.h, f.y + f.h) + LAYOUT.pad);
    expect(l.height).toBe(o.y + o.h + LAYOUT.pad);

    const frameOnly = layoutSnapshot(snap([frame('main')]));
    expect(frameOnly.width).toBe(LAYOUT.frameX + LAYOUT.frameW + LAYOUT.pad);
    expect(frameOnly.height).toBe(LAYOUT.pad + LAYOUT.headerH + LAYOUT.rowH + LAYOUT.pad);
  });

  it('is deterministic and does not mutate frozen input', () => {
    const s = deepFreeze(
      snap(
        [frame('b', [{ name: 'a', to: 'id:1' }]), frame('main', [{ name: 'z', to: 'id:2' }])],
        [obj('id:1', [{ name: 'n', to: 'id:2' }]), obj('id:2')],
      ),
    );
    const before = JSON.stringify(s);
    const a = layoutSnapshot(s);
    const b = layoutSnapshot(s);
    expect(a).toEqual(b);
    expect(JSON.stringify(s)).toBe(before);
  });

  it('inserts a gap box after frame afterIndex and shifts outer frames down', () => {
    const base = snap([frame('depth'), frame('depth'), frame('depth'), frame('<module>', [{ name: 'x', value: '1' }])]);
    const s: Snapshot = { ...base, hiddenFrames: { afterIndex: 1, count: 33, names: ['depth'] } };
    const l = layoutSnapshot(s);
    const f2 = box(l.boxes, 'frame:3');
    const f1 = box(l.boxes, 'frame:2');
    const gap = box(l.boxes, 'gap');
    const f0 = box(l.boxes, 'frame:1');
    const m = box(l.boxes, 'frame:0');
    expect(l.boxes.map((b) => b.id)).toEqual(['frame:3', 'frame:2', 'gap', 'frame:1', 'frame:0']);
    expect(f2.y).toBe(LAYOUT.pad);
    expect(gap).toEqual({ id: 'gap', kind: 'gap', x: LAYOUT.frameX, y: f1.y + f1.h + LAYOUT.frameGap, w: LAYOUT.frameW, h: LAYOUT.gapH });
    expect(f0.y).toBe(gap.y + gap.h + LAYOUT.frameGap);
    expect(m.y).toBe(f0.y + f0.h + LAYOUT.frameGap);
    expect(l.height).toBe(m.y + m.h + LAYOUT.pad);
  });

  it('adds no gap box without hiddenFrames', () => {
    expect(layoutSnapshot(snap([frame('a'), frame('b')])).boxes.some((b) => b.kind === 'gap')).toBe(false);
  });

  it('counts one extra row for a capped object ("... N more")', () => {
    const capped: ObjNode = { ...obj('id:1', Array.from({ length: 12 }, (_, i) => ({ name: `${i}`, value: '0' }))), totalFields: 60 };
    const full: ObjNode = { ...obj('id:2', [{ name: 'a', value: '1' }]), totalFields: 1 };
    const l = layoutSnapshot(snap([frame('main', [{ name: 'a', to: 'id:1' }, { name: 'b', to: 'id:2' }])], [capped, full]));
    expect(box(l.boxes, 'id:1').h).toBe(LAYOUT.headerH + LAYOUT.rowH * 13);
    expect(box(l.boxes, 'id:2').h).toBe(LAYOUT.headerH + LAYOUT.rowH);
  });
});
