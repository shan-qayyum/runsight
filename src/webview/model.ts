import { CAPTURE_LIMITS } from '../core/types';
import type { ObjectKey, Snapshot } from '../core/types';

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
