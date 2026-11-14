import type { Diff, Field, ObjectKey, ObjNode, Snapshot } from './types';

function fieldMap(fields: Field[]): Map<string, Field> {
  const m = new Map<string, Field>();
  for (const f of fields) m.set(f.name, f);
  return m;
}

function sameTarget(a: Field, b: Field): boolean {
  return a.value === b.value && a.to === b.to;
}

function sortedNames(names: Iterable<string>): string[] {
  return [...names].sort();
}

function stableKeys(s: Snapshot): Set<ObjectKey> {
  const keys = new Set<ObjectKey>();
  for (const [key, node] of Object.entries(s.objects)) {
    if (node.stable) keys.add(key);
  }
  return keys;
}

function changedFieldNames(prev: ObjNode, next: ObjNode): string[] {
  const before = fieldMap(prev.fields);
  const after = fieldMap(next.fields);
  const names = new Set<string>();
  for (const [name, f] of after) {
    const old = before.get(name);
    if (!old || !sameTarget(old, f)) names.add(name);
  }
  for (const name of before.keys()) {
    if (!after.has(name)) names.add(name);
  }
  return sortedNames(names);
}

/** True when the field points at an object that is missing or has an unstable (ref:) key. */
function pointsAtUnstable(f: Field, s: Snapshot): boolean {
  if (f.to === undefined) return false;
  const target = s.objects[f.to];
  return target === undefined || !target.stable;
}

function localChanged(old: Field, now: Field, prev: Snapshot, next: Snapshot): boolean {
  if (old.to !== undefined && now.to !== undefined && (pointsAtUnstable(old, prev) || pointsAtUnstable(now, next))) {
    // Unstable keys differ on every pause; compare what the user sees instead.
    const a = prev.objects[old.to]?.summary;
    const b = next.objects[now.to]?.summary;
    return a !== b;
  }
  return !sameTarget(old, now);
}

export function diffSnapshots(prev: Snapshot | null, next: Snapshot): Diff | null {
  if (prev === null) return null;

  const prevStable = stableKeys(prev);
  const nextStable = stableKeys(next);

  const created: ObjectKey[] = [];
  for (const key of nextStable) if (!prevStable.has(key)) created.push(key);
  const removed: ObjectKey[] = [];
  for (const key of prevStable) if (!nextStable.has(key)) removed.push(key);

  const changed: Record<ObjectKey, string[]> = {};
  for (const key of nextStable) {
    if (!prevStable.has(key)) continue;
    const names = changedFieldNames(prev.objects[key] as ObjNode, next.objects[key] as ObjNode);
    if (names.length > 0) changed[key] = names;
  }

  const pn = prev.frames.length;
  const nn = next.frames.length;
  let common = 0;
  while (common < pn && common < nn && prev.frames[pn - 1 - common]?.name === next.frames[nn - 1 - common]?.name) {
    common++;
  }

  const changedLocals: Record<number, string[]> = {};
  for (let k = 0; k < common; k++) {
    const nextIndex = nn - 1 - k;
    const oldFrame = prev.frames[pn - 1 - k];
    const newFrame = next.frames[nextIndex];
    if (!oldFrame || !newFrame) continue;
    const before = fieldMap(oldFrame.locals);
    const names: string[] = [];
    for (const local of newFrame.locals) {
      const old = before.get(local.name);
      if (!old || localChanged(old, local, prev, next)) names.push(local.name);
    }
    if (names.length > 0) changedLocals[nextIndex] = sortedNames(names);
  }

  return { created, removed, changed, framesPushed: nn - common, framesPopped: pn - common, changedLocals };
}
