import { HISTORY_LIMIT } from './types';
import type { Snapshot } from './types';

export interface History {
  items: Snapshot[];
  /** Index into items; -1 when empty. */
  cursor: number;
}

export function emptyHistory(): History {
  return { items: [], cursor: -1 };
}

export function pushSnapshot(h: History, s: Snapshot, limit: number = HISTORY_LIMIT): History {
  const wasLive = h.cursor === h.items.length - 1;
  let items = [...h.items, s];
  let cursor = wasLive ? items.length - 1 : h.cursor;
  const max = Math.max(1, Math.floor(limit));
  if (items.length > max) {
    const drop = items.length - max;
    items = items.slice(drop);
    cursor -= drop;
    if (cursor < 0) cursor = 0;
  }
  return { items, cursor };
}

export function goTo(h: History, index: number): History {
  if (h.items.length === 0) return { items: h.items, cursor: -1 };
  const cursor = Math.min(h.items.length - 1, Math.max(0, Math.trunc(index)));
  return { items: h.items, cursor };
}

export function step(h: History, delta: number): History {
  return goTo(h, h.cursor + delta);
}

export function toLive(h: History): History {
  return goTo(h, h.items.length - 1);
}

export function current(h: History): Snapshot | null {
  return h.items[h.cursor] ?? null;
}

export function previousOfCursor(h: History): Snapshot | null {
  return h.cursor > 0 ? (h.items[h.cursor - 1] ?? null) : null;
}

export function isLive(h: History): boolean {
  return h.cursor === h.items.length - 1;
}
