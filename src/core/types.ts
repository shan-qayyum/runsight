/**
 * Runsight phase 1 — the fixed contract shared by capture, core, webview and the extension.
 * Change it only on purpose: every module and test depends on it.
 *
 * src/core and src/capture are pure: no `vscode` import, no Date.now(), no I/O, never mutate inputs.
 * Time is passed in as epoch milliseconds.
 */

/** Stable key: `id:<probe result>` when the language's identity probe worked; otherwise `ref:<variablesReference>@<seq>` (not stable across pauses). */
export type ObjectKey = string;

/** One row inside a frame or an object. Exactly one of `value` or `to` is set. */
export interface Field {
  name: string;
  /** Display string as the debug adapter gave it (primitives, or an object not expanded). */
  value?: string;
  /** Runtime type name as the adapter gave it, when known. */
  type?: string;
  /** Reference to another object in Snapshot.objects. */
  to?: ObjectKey;
}

export interface ObjNode {
  key: ObjectKey;
  /** Runtime type name, e.g. "list", "dict", "Node", "Array", "Object". */
  type: string;
  /** Short one-line value from the adapter, e.g. "[3, 1, 2]" or "Node {value: 3, …}". */
  summary: string;
  fields: Field[];
  /** True when fields were cut by CAPTURE_LIMITS.maxFieldsPerObject or depth. */
  truncated: boolean;
  /** True when `key` came from an identity probe (safe to animate as "the same object"). */
  stable: boolean;
  /** Phase 2: how many children the adapter reported, when more than `fields` holds (draw "… N more"). */
  totalFields?: number;
}

export interface FrameView {
  /** 0 = innermost (the line about to run). */
  index: number;
  name: string;
  /** 1-based line, as DAP reports it. */
  line: number;
  sourcePath?: string;
  sourceName?: string;
  locals: Field[];
}

export interface CaptureStats {
  ms: number;
  requests: number;
  /** True when any CAPTURE_LIMITS budget was hit. */
  truncated: boolean;
  /** Identity probes attempted / succeeded. */
  probes: number;
  probeHits: number;
}

export interface Snapshot {
  /** Increases by 1 per captured pause within a debug session, starting at 0. */
  seq: number;
  at: number;
  /** The debug session type, e.g. "debugpy", "node", "pwa-node". */
  sessionType: string;
  threadId: number;
  /** Innermost first. Only frames that belong to the user's code. */
  frames: FrameView[];
  objects: Record<ObjectKey, ObjNode>;
  stats: CaptureStats;
  /**
   * Phase 2: frames left out of a deep stack. `frames[0..afterIndex]` are the innermost kept frames,
   * then `count` frames are hidden, then the outermost kept frames follow. Absent when nothing was hidden.
   */
  hiddenFrames?: { afterIndex: number; count: number; names: string[] };
  /** Phase 5: why the program paused (the DAP `stopped` reason) and, at an exception, what was thrown. */
  stop?: { reason: string; error?: string };
}

export interface Diff {
  /** Objects present now but not in the previous snapshot (stable keys only). */
  created: ObjectKey[];
  /** Objects present before but not now (stable keys only). */
  removed: ObjectKey[];
  /** Objects present in both whose fields changed: key -> names of the changed fields. */
  changed: Record<ObjectKey, string[]>;
  /** Frames are compared from the outermost: how many were added / removed at the inner end. */
  framesPushed: number;
  framesPopped: number;
  /** For each frame index (innermost = 0), names of locals whose value or target changed. */
  changedLocals: Record<number, string[]>;
}

/** Box ids: frames are `frame:<depthFromOutermost>` (outermost = 0) so a frame keeps its box while inner calls come and go; objects use their ObjectKey. */
export interface LayoutBox {
  id: string;
  kind: 'frame' | 'object' | 'gap';
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Layout {
  boxes: LayoutBox[];
  width: number;
  height: number;
}

/** Messages from the extension to the webview. */
export type ToWebview =
  | {
      type: 'show';
      snapshot: Snapshot;
      /** Diff against the snapshot shown before this one in history order (null for the first). */
      diff: Diff | null;
      layout: Layout;
      /** Position in history (0-based) and history length; index === total - 1 means "live". */
      index: number;
      total: number;
    }
  | {
      type: 'status';
      state: 'no-session' | 'running' | 'capturing' | 'ended' | 'error';
      /** Plain-English text to show, e.g. "Pause the debugger to see your program." */
      message: string;
    };

/** Messages from the webview to the extension. */
export type FromWebview =
  | { type: 'ready' }
  | { type: 'goto'; index: number }
  /** User clicked a frame: reveal its source line in the editor. */
  | { type: 'reveal'; frameIndex: number };

export const CAPTURE_LIMITS = {
  maxFrames: 8,
  maxDepth: 4,
  maxObjects: 150,
  maxFieldsPerObject: 12,
  /** Phase 2: child objects expanded per collection/object; later children are listed by their summary text only. */
  maxExpandedChildren: 6,
  /** Phase 2: when a stack is cut, how many outermost user frames are always kept (where the program's data lives). */
  keepOuterFrames: 2,
  /** Phase 2: object levels drawn for frames other than the innermost (the innermost uses maxDepth). */
  outerFrameDepth: 2,
  maxRequests: 400,
  timeBudgetMs: 2000,
  valueTextMax: 80,
} as const;

export const HISTORY_LIMIT = 200;

export const LAYOUT = {
  pad: 16,
  frameX: 16,
  frameW: 180,
  objectX: 280,
  objectW: 190,
  columnGap: 40,
  rowGap: 14,
  headerH: 24,
  rowH: 19,
  frameGap: 16,
  maxColumns: 4,
  /** Phase 2: height of the "… N more calls" marker between kept frames. */
  gapH: 28,
} as const;
