import { LAYOUT } from './types';
import type { Layout, LayoutBox, ObjectKey, Snapshot } from './types';

function boxHeight(rows: number): number {
  return LAYOUT.headerH + LAYOUT.rowH * Math.max(1, rows);
}

export function layoutSnapshot(s: Snapshot): Layout {
  const boxes: LayoutBox[] = [];

  // Frames, innermost at the top.
  let y: number = LAYOUT.pad;
  const frameCount = s.frames.length;
  s.frames.forEach((frame, i) => {
    const h = boxHeight(frame.locals.length);
    boxes.push({ id: `frame:${frameCount - 1 - i}`, kind: 'frame', x: LAYOUT.frameX, y, w: LAYOUT.frameW, h });
    y += h + LAYOUT.frameGap;
    if (s.hiddenFrames !== undefined && s.hiddenFrames.afterIndex === i) {
      boxes.push({ id: 'gap', kind: 'gap', x: LAYOUT.frameX, y, w: LAYOUT.frameW, h: LAYOUT.gapH });
      y += LAYOUT.gapH + LAYOUT.frameGap;
    }
  });

  // Objects, breadth-first from the frame locals (innermost first).
  const depthOf = new Map<ObjectKey, number>();
  const order: ObjectKey[] = [];
  const reach = (key: ObjectKey, depth: number): void => {
    if (depthOf.has(key) || s.objects[key] === undefined) return;
    depthOf.set(key, depth);
    order.push(key);
  };
  for (const frame of s.frames) {
    for (const local of frame.locals) if (local.to !== undefined) reach(local.to, 0);
  }
  for (let i = 0; i < order.length; i++) {
    const key = order[i] as ObjectKey;
    const depth = depthOf.get(key) as number;
    for (const f of s.objects[key]?.fields ?? []) if (f.to !== undefined) reach(f.to, depth + 1);
  }

  const columnY: number[] = [];
  for (const key of order) {
    const column = Math.min(depthOf.get(key) as number, LAYOUT.maxColumns - 1);
    const top = columnY[column] ?? LAYOUT.pad;
    const node = s.objects[key];
    const fieldCount = node?.fields.length ?? 0;
    const more = node?.totalFields !== undefined && node.totalFields > fieldCount ? 1 : 0;
    const h = boxHeight(fieldCount + more);
    boxes.push({
      id: key,
      kind: 'object',
      x: LAYOUT.objectX + column * (LAYOUT.objectW + LAYOUT.columnGap),
      y: top,
      w: LAYOUT.objectW,
      h,
    });
    columnY[column] = top + h + LAYOUT.rowGap;
  }

  let right = 0;
  let bottom = 0;
  for (const b of boxes) {
    right = Math.max(right, b.x + b.w);
    bottom = Math.max(bottom, b.y + b.h);
  }
  return { boxes, width: right + LAYOUT.pad, height: bottom + LAYOUT.pad };
}
