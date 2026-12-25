import { CAPTURE_LIMITS } from '../core/types';
import type { Layout, ObjectKey, Snapshot } from '../core/types';

/** How many frame locals (across all frames) point at each object. Objects nobody points at are absent. */
export function aliasCounts(snapshot: Snapshot): Record<ObjectKey, number> {
  const counts: Record<ObjectKey, number> = {};
  for (const frame of snapshot.frames) {
    for (const local of frame.locals) {
      if (local.to !== undefined) {
        counts[local.to] = (counts[local.to] ?? 0) + 1;
      }
    }
  }
  return counts;
}

/** Cubic curve from (x1,y1) to (x2,y2). When the target is left of the source, the curve loops out to the right first. */
export function arrowPath(x1: number, y1: number, x2: number, y2: number): string {
  const r = (n: number): number => Math.round(n * 10) / 10;
  if (x2 > x1) {
    const bend = (x2 - x1) / 2;
    return `M${r(x1)},${r(y1)} C${r(x1 + bend)},${r(y1)} ${r(x2 - bend)},${r(y2)} ${r(x2)},${r(y2)}`;
  }
  const bend = Math.max(40, Math.abs(y2 - y1) / 2);
  return `M${r(x1)},${r(y1)} C${r(x1 + bend)},${r(y1)} ${r(x2 + bend)},${r(y2)} ${r(x2)},${r(y2)}`;
}

/** "Step 3 of 10" for a 0-based index. */
export function stepLabel(index: number, total: number): string {
  if (total <= 0) return 'No steps yet';
  const shown = Math.min(Math.max(index, 0), total - 1) + 1;
  return `Step ${shown} of ${total}`;
}

/** Cut text to at most `max` characters, ending with an ellipsis when cut. */
export function formatValue(text: string, max: number): string {
  if (max <= 0) return '';
  if (text.length <= max) return text;
  if (max === 1) return '…';
  return `${text.slice(0, max - 1)}…`;
}

const PY_REPR = /<(?:[A-Za-z_]\w*\.)*([A-Za-z_]\w*) object at 0x[0-9A-Fa-f]+>/g;
const PY_REPR_CUT = /<(?:[A-Za-z_]\w*\.)*([A-Za-z_]\w*) object(?: at(?: 0x[0-9A-Fa-f]*)?)?…$/;
// `make_counter.<locals>.bump` shows as `bump`; `<lambda>` stays `<lambda>`.
const PY_FUNCTION = /<function (?:[\w<>]+\.)*([\w<>]+) at 0x[0-9A-Fa-f]+>/g;
const PY_GENERATOR = /<(generator|coroutine|async_generator) object (?:[\w<>]+\.)*([\w<>]+) at 0x[0-9A-Fa-f]+>/g;

/**
 * Display text for a value: Python's default repr `<__main__.Customer object at 0x…>` becomes `<Customer>`.
 * Only the shown text changes; the snapshot keeps the full text (diffs compare it, the tooltip shows it),
 * because the address is what tells two objects of one class apart.
 */
export function tidyValue(text: string): string {
  return text
    .replace(PY_REPR, '<$1>')
    .replace(PY_REPR_CUT, '<$1…')
    .replace(PY_FUNCTION, '<function $1>')
    .replace(PY_GENERATOR, '<$1 $2>');
}

const PY_SETS = new Set(['set', 'frozenset']);

/** Row name to show: debugpy names Python set members by internal numbers, which mean nothing to the reader. */
export function displayFieldName(objectType: string, name: string): string {
  return PY_SETS.has(objectType) && /^-?\d+$/.test(name) ? '•' : name;
}

/** The line shown under the header when the program stopped on an error, or null. */
export function stopLine(snapshot: Snapshot): string | null {
  const error = snapshot.stop?.error;
  return error ? `Stopped on an error: ${error.replace(/\s+/g, ' ')}` : null;
}

/** Text of the dashed marker for frames left out of a deep stack. */
export function gapLabel(hidden: NonNullable<Snapshot['hiddenFrames']>): string {
  const noun = hidden.count === 1 ? 'call' : 'calls';
  if (hidden.names.length === 0) return `… ${hidden.count} more ${noun}`;
  const list = hidden.names.map((n) => `${n}()`).join(', ');
  const others = hidden.names.length >= 3 && hidden.count > hidden.names.length ? ' + others' : '';
  return `… ${hidden.count} more ${noun} of ${list}${others}`;
}

/** One plain sentence saying what the picture leaves out. Empty when `stats.truncated` is false. */
export function truncationNote(snapshot: Snapshot): string {
  if (!snapshot.stats.truncated) return '';
  const objects = Object.values(snapshot.objects);
  const hidden = snapshot.hiddenFrames;
  const listsCut = objects.some((o) => o.totalFields !== undefined && o.totalFields > o.fields.length);
  const partial = objects.some((o) => o.truncated);
  const parts: string[] = [];
  if (hidden) {
    const shown = snapshot.frames.length;
    parts.push(`Showing ${shown} of ${shown + hidden.count} calls`);
  }
  const extras: string[] = [];
  if (listsCut) extras.push(`some lists are cut to ${CAPTURE_LIMITS.maxFieldsPerObject} items`);
  else if (partial) extras.push('some objects are shown only in part');
  if (parts.length > 0) return `${parts[0]}${extras.length > 0 ? `; ${extras[0]}` : ''}.`;
  if (extras.length > 0) return `${(extras[0] as string).charAt(0).toUpperCase()}${(extras[0] as string).slice(1)}.`;
  return 'Some of your program is not shown (the capture hit its limits).';
}

/** Short label per drawn object, e.g. "list #1", numbered in one sequence in layout order. */
export function objectLabels(snapshot: Snapshot, layout: Layout): Record<ObjectKey, string> {
  const labels: Record<ObjectKey, string> = {};
  let n = 0;
  for (const box of layout.boxes) {
    const obj = box.kind === 'object' ? snapshot.objects[box.id] : undefined;
    if (obj) labels[box.id] = `${obj.type} #${++n}`;
  }
  return labels;
}

export interface Arrow {
  /** Box id of the source (frame or object). */
  from: string;
  /** Row index within the source box. */
  row: number;
  to: ObjectKey;
}

export interface WirePlan {
  arrows: Arrow[];
  /** Box id -> row index -> chip text, for rows that show a chip instead of a dot and an arrow. */
  chips: Record<string, Record<number, string>>;
}

/** An object pointed at by more frame rows than this gets one arrow; the other rows get chips. */
const MAX_FRAME_ARROWS = 2;

/** Which arrows to draw and which frame rows show a chip. Rows inside objects always keep their arrows. */
export function wirePlan(snapshot: Snapshot, layout: Layout): WirePlan {
  const labels = objectLabels(snapshot, layout);
  const drawn = new Set(layout.boxes.map((b) => b.id));
  // Innermost frame first, locals in order.
  const frameRefs: Arrow[] = [];
  for (const frame of snapshot.frames) {
    const from = `frame:${snapshot.frames.length - 1 - frame.index}`;
    if (!drawn.has(from)) continue;
    frame.locals.forEach((local, row) => {
      if (local.to !== undefined && labels[local.to] !== undefined) frameRefs.push({ from, row, to: local.to });
    });
  }
  const counts: Record<ObjectKey, number> = {};
  for (const ref of frameRefs) counts[ref.to] = (counts[ref.to] ?? 0) + 1;

  const plan: WirePlan = { arrows: [], chips: {} };
  const wired = new Set<ObjectKey>();
  for (const ref of frameRefs) {
    if ((counts[ref.to] ?? 0) > MAX_FRAME_ARROWS && wired.has(ref.to)) {
      (plan.chips[ref.from] ??= {})[ref.row] = `→ ${labels[ref.to]}`;
    } else {
      plan.arrows.push(ref);
      wired.add(ref.to);
    }
  }
  for (const box of layout.boxes) {
    if (box.kind !== 'object') continue;
    snapshot.objects[box.id]?.fields.forEach((field, row) => {
      if (field.to !== undefined && labels[field.to] !== undefined) plan.arrows.push({ from: box.id, row, to: field.to });
    });
  }
  return plan;
}

/** 'fit' follows the panel width; a number is a fixed scale chosen by the user. */
export type Zoom = 'fit' | number;

export const MIN_SCALE = 0.55;
export const MAX_SCALE = 1;
const ZOOM_STEP = 0.1;

const clampScale = (n: number): number => Math.min(MAX_SCALE, Math.max(MIN_SCALE, n));

/** Scale at which `layoutWidth` fits `panelWidth`, within 55-100%. Rounded down so it never overflows. */
export function fitScale(panelWidth: number, layoutWidth: number): number {
  if (panelWidth <= 0 || layoutWidth <= 0) return MAX_SCALE;
  return clampScale(Math.floor((panelWidth / layoutWidth) * 1000) / 1000);
}

/** One 10% step from the current scale, within 55-100%. */
export function stepZoom(scale: number, direction: 1 | -1): number {
  return clampScale(Math.round((scale + direction * ZOOM_STEP) * 1000) / 1000);
}

/** Reads the choice back from `vscode.getState()`, which is untrusted: anything unexpected means Fit. */
export function parseZoom(state: unknown): Zoom {
  if (typeof state !== 'object' || state === null || !('zoom' in state)) return 'fit';
  const zoom = state.zoom;
  return typeof zoom === 'number' && Number.isFinite(zoom) ? clampScale(zoom) : 'fit';
}
