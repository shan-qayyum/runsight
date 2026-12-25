import { CAPTURE_LIMITS } from '../core/types';
import type { Field, FrameView, ObjNode, ObjectKey, Snapshot } from '../core/types';
import {
  closedEntry,
  entriesExpression,
  entryRow,
  groupedElements,
  isEntry,
  isEntryWrapper,
  isJsCollection,
  mergeGrouped,
  pythonGroups,
  pythonMissingFrom,
  stillMissing,
  uniqueName,
  weakEntriesRow,
} from './containers';
import {
  parseEvaluateResult,
  parseScopes,
  parseStackFrames,
  parseTotalFrames,
  parseVariables,
} from './dap';
import type { DapClient, StackFrame, Variable } from './dap';
import {
  displayFrameName,
  hideCommonJsWrapper,
  isCommonJsWrapper,
  isGlobalThis,
  isHiddenChild,
  isHiddenVariable,
  isTextOnly,
  isUserFrame,
  pickLocalScopes,
} from './filters';
import {
  batchIdentityExpression,
  identityExpression,
  isJsSession,
  isPythonSession,
  parseIdentity,
  parseIdentityBatch,
} from './probes';

/** Outer-frame search: window size and the most extra stackTrace requests it may make. */
const OUTER_WINDOW = 20;
const MAX_OUTER_REQUESTS = 3;
/** Most values asked about in one batched identity probe. */
const PROBE_BATCH_SIZE = 25;
/** Longest Map key shown as a row name. */
const KEY_NAME_MAX = 40;

export class CaptureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CaptureError';
  }
}

export class CaptureCancelled extends Error {
  constructor() {
    super('Capture cancelled');
    this.name = 'CaptureCancelled';
  }
}

export type CaptureLimits = { -readonly [K in keyof typeof CAPTURE_LIMITS]: number };

export interface CaptureOptions {
  sessionType: string;
  threadId: number;
  seq: number;
  now: () => number;
  identityProbe: boolean;
  limits?: Partial<CaptureLimits>;
  signal?: { cancelled: boolean };
}

function cut(text: string, max: number): string {
  return text.length > max ? text.slice(0, Math.max(0, max - 1)) + '…' : text;
}

export async function captureSnapshot(client: DapClient, opts: CaptureOptions): Promise<Snapshot> {
  const lim: CaptureLimits = { ...CAPTURE_LIMITS };
  for (const k of Object.keys(lim) as (keyof CaptureLimits)[]) {
    const v = opts.limits?.[k];
    if (typeof v === 'number' && Number.isFinite(v)) lim[k] = v;
  }

  const t0 = opts.now();
  let requests = 0;
  let truncated = false;
  let probes = 0;
  let probeHits = 0;
  let objectCount = 0;
  const objects: Record<ObjectKey, ObjNode> = {};

  const checkCancel = (): void => {
    if (opts.signal?.cancelled) throw new CaptureCancelled();
  };

  const call = async (command: string, args: Record<string, unknown>): Promise<unknown> => {
    checkCancel();
    requests += 1;
    const r = await client.request(command, args);
    checkCancel();
    return r;
  };

  /** One failing request skips its item (undefined); cancellation always propagates. */
  const safe = async (command: string, args: Record<string, unknown>): Promise<unknown> => {
    try {
      return await call(command, args);
    } catch (e) {
      if (e instanceof CaptureCancelled) throw e;
      return undefined;
    }
  };

  const budgetOk = (): boolean => {
    if (requests >= lim.maxRequests || opts.now() - t0 >= lim.timeBudgetMs) {
      truncated = true;
      return false;
    }
    return true;
  };

  // --- stack ---
  let firstBody: unknown;
  try {
    firstBody = await call('stackTrace', { threadId: opts.threadId, startFrame: 0, levels: lim.maxFrames * 3 });
  } catch (e) {
    if (e instanceof CaptureCancelled) throw e;
    throw new CaptureError(`stackTrace failed: ${e instanceof Error ? e.message : String(e)}`);
  }
  const firstFrames = parseStackFrames(firstBody);
  if (firstFrames === null) throw new CaptureError('stackTrace returned no usable stackFrames');
  const total = parseTotalFrames(firstBody);

  // The outermost frames hold the program's data. When the adapter says there are more frames than it returned,
  // walk backwards from the end in windows (a Node stack ends in ~7 loader frames) until enough user frames are found.
  const windows: StackFrame[][] = [];
  if (total !== null && total > firstFrames.length) {
    let end = total;
    let found = 0;
    for (let i = 0; i < MAX_OUTER_REQUESTS && end > firstFrames.length && found < lim.keepOuterFrames; i++) {
      const start = Math.max(firstFrames.length, end - OUTER_WINDOW);
      const got = parseStackFrames(await safe('stackTrace', { threadId: opts.threadId, startFrame: start, levels: end - start })) ?? [];
      end = start;
      windows.unshift(got);
      found += got.filter(isUserFrame).length;
    }
  }
  const firstIds = new Set(firstFrames.map((f) => f.id));
  const seenIds = new Set<number>();
  const allFrames: StackFrame[] = [];
  for (const f of [...firstFrames, ...windows.flat()]) {
    if (seenIds.has(f.id)) continue;
    seenIds.add(f.id);
    allFrames.push(f);
  }
  // Frames the adapter counts but we never saw (the unfetched middle) cannot be classified; they are counted as hidden.
  const unfetched = total !== null ? Math.max(0, total - allFrames.length) : 0;

  const userAll = allFrames.filter(isUserFrame);
  const outerN = Math.min(lim.keepOuterFrames, Math.max(0, lim.maxFrames - 1));
  const innerN = lim.maxFrames - outerN;
  let userFrames: StackFrame[] = userAll;
  let hiddenFrames: Snapshot['hiddenFrames'];
  if (userAll.length > lim.maxFrames) {
    const middle = userAll.slice(innerN, userAll.length - outerN);
    userFrames = [...userAll.slice(0, innerN), ...(outerN > 0 ? userAll.slice(userAll.length - outerN) : [])];
    const names: string[] = [];
    for (const f of middle) {
      const name = displayFrameName(f.name);
      if (!names.includes(name) && names.length < 3) names.push(name);
    }
    hiddenFrames = { afterIndex: innerN - 1, count: middle.length + unfetched, names };
  } else if (unfetched > 0) {
    const inner = userAll.filter((f) => firstIds.has(f.id)).length;
    if (inner > 0) hiddenFrames = { afterIndex: inner - 1, count: unfetched, names: [] };
  }
  if (hiddenFrames !== undefined || unfetched > 0) truncated = true;

  // Identities answered by a batch, by variablesReference (null = the program said it has none).
  const probed = new Map<number, string | null>();

  // Expressions through a subclass's entries() call the program's own method, which may build new
  // objects each time: nothing reached that way is probed.
  const untrusted = new Set<string>();

  /** The expression that may be re-evaluated to identify this value, or null when none may. */
  const probeName = (v: Variable): string | null => {
    // Never probe a lazy value: re-evaluating its path could run a getter in the user's program.
    // An entry wrapper is a new object on every evaluation.
    const name = v.evaluateName;
    if (!name || v.lazy === true || isEntryWrapper(v)) return null;
    return [...untrusted].some((prefix) => name.startsWith(prefix)) ? null : name;
  };

  const probeKey = async (v: Variable, frameId: number): Promise<string | null> => {
    const batched = probed.get(v.variablesReference);
    if (batched !== undefined) return batched;
    const name = probeName(v);
    if (!opts.identityProbe || name === null) return null;
    const expression = identityExpression(opts.sessionType, name);
    if (expression === null || !budgetOk()) return null;
    probes += 1;
    const result = parseEvaluateResult(
      await safe('evaluate', { expression, frameId, context: 'watch' }),
    );
    const id = result === null ? null : parseIdentity(result);
    if (id === null) return null;
    probeHits += 1;
    return id;
  };

  /**
   * Probes a group of sibling values with one request per batch, before they are visited one by one.
   * Anything not answered here (a group of one, a failed or unparsable batch) is left to `probeKey`.
   */
  const probeBatch = async (vars: Variable[], frameId: number): Promise<void> => {
    if (!opts.identityProbe) return;
    const seen = new Set<number>();
    const wanted: { ref: number; name: string }[] = [];
    for (const v of vars) {
      const ref = v.variablesReference;
      // The first sighting of a reference decides, as it does when visiting one by one.
      if (ref <= 0 || isTextOnly(v, opts.sessionType) || seen.has(ref) || keyByRef.has(ref) || probed.has(ref)) continue;
      seen.add(ref);
      const name = probeName(v);
      if (name === null || identityExpression(opts.sessionType, name) === null) continue;
      wanted.push({ ref, name });
    }
    for (let start = 0; start < wanted.length; start += PROBE_BATCH_SIZE) {
      const batch = wanted.slice(start, start + PROBE_BATCH_SIZE);
      if (batch.length < 2) continue;
      const expression = batchIdentityExpression(opts.sessionType, batch.map((w) => w.name));
      if (expression === null || !budgetOk()) return;
      const result = parseEvaluateResult(await safe('evaluate', { expression, frameId, context: 'watch' }));
      const ids = result === null ? null : parseIdentityBatch(result, batch.length);
      if (ids === null) continue;
      batch.forEach((w, i) => {
        const id = ids[i] ?? null;
        probed.set(w.ref, id);
        probes += 1;
        if (id !== null) probeHits += 1;
      });
    }
  };

  const plainField = (v: Variable): Field => {
    const text = cut(v.value, lim.valueTextMax);
    return v.type !== undefined ? { name: v.name, value: text, type: v.type } : { name: v.name, value: text };
  };

  const childrenOf = async (ref: number): Promise<Variable[] | null> => {
    if (!budgetOk()) return null;
    const body = await safe('variables', { variablesReference: ref });
    return body === undefined ? null : parseVariables(body);
  };

  /** The rows of one object: the adapter's children, put into the shape the program's data has. */
  const childRows = async (node: ObjNode, raw: Variable[]): Promise<{ kids: Variable[]; missingFrom: number | null }> => {
    let kids = raw.filter((k) => !isHiddenChild(k));
    let missingFrom: number | null = null;
    const size = isPythonSession(opts.sessionType) ? pythonMissingFrom(raw) : null;
    if (size !== null) {
      const grouped: Variable[] = [];
      let unread = false;
      for (const g of pythonGroups(raw)) {
        const inside = await childrenOf(g.variablesReference);
        if (inside === null) unread = true;
        else grouped.push(...inside);
      }
      const found = groupedElements(grouped);
      kids = mergeGrouped(node.type, kids, found);
      if (unread || stillMissing(node.type, size, kids, found.length)) missingFrom = size;
    }
    const weak = isJsSession(opts.sessionType) ? weakEntriesRow(node.type, raw) : null;
    if (weak !== null) {
      const entries = await childrenOf(weak.variablesReference);
      if (entries === null) {
        node.truncated = true;
        truncated = true;
      } else {
        kids = [...entries.filter((e) => isEntry(node.type, e)), ...kids];
      }
    }
    return { kids, missingFrom };
  };

  /**
   * js-debug wraps every Map and Set entry in an object of its own. Each wrapper is opened here (as it
   * was when it was drawn as a box) and replaced by the value it holds; the wrappers are never drawn.
   */
  const unwrapEntries = async (node: ObjNode, rows: Variable[], open: boolean): Promise<Variable[]> => {
    const out: Variable[] = [];
    const names = new Set<string>();
    let opened = 0;
    for (const row of rows) {
      if (!isEntry(node.type, row)) {
        out.push(row);
        continue;
      }
      const source = isJsCollection(node.type) ? null : entriesExpression(row);
      if (source !== null) untrusted.add(source);
      let value: Variable | null = null;
      let wrapper = true;
      if (open && opened < lim.maxExpandedChildren) {
        opened += 1;
        const inside = await childrenOf(row.variablesReference);
        if (inside !== null) {
          value = entryRow(row, inside, KEY_NAME_MAX);
          // Not the shape expected of an entry: draw what the adapter gave.
          wrapper = value !== null;
        }
      }
      if (value !== null) {
        out.push({ ...value, name: uniqueName(value.name, names) });
      } else if (wrapper) {
        out.push(closedEntry(row));
        node.truncated = true;
        truncated = true;
      } else {
        out.push(row);
      }
    }
    return out;
  };

  const expand = async (node: ObjNode, v: Variable, frameId: number, depth: number, maxDepth: number): Promise<void> => {
    if (depth >= maxDepth || !budgetOk()) {
      node.truncated = true;
      truncated = true;
      return;
    }
    const body = await safe('variables', { variablesReference: v.variablesReference });
    if (body === undefined) {
      node.truncated = true;
      return;
    }
    const raw = parseVariables(body);
    const { kids, missingFrom } = await childRows(node, raw);
    let used = kids.slice(0, lim.maxFieldsPerObject);
    // The adapter may report more children than it returned (paging): trust its counts only when they exceed what came back.
    const reported = (v.indexedVariables ?? 0) + (v.namedVariables ?? 0);
    const totalFields = Math.max(kids.length, reported > raw.length ? reported : 0, missingFrom ?? 0);
    if (totalFields > used.length) {
      node.totalFields = totalFields;
      node.truncated = true;
      truncated = true;
    }
    const opensBox = (k: Variable): boolean => k.variablesReference > 0 && !isTextOnly(k, opts.sessionType);
    if (isJsSession(opts.sessionType) && used.some((k) => isEntry(node.type, k))) {
      used = await unwrapEntries(node, used, depth + 1 < maxDepth);
    }
    // Children at or past the depth limit are never probed.
    if (depth + 1 < maxDepth) {
      await probeBatch(used.filter(opensBox).slice(0, lim.maxExpandedChildren), frameId);
    }
    let expandedChildren = 0;
    for (const k of used) {
      if (opensBox(k)) {
        if (expandedChildren >= lim.maxExpandedChildren) {
          node.fields.push(plainField(k));
          node.truncated = true;
          truncated = true;
          continue;
        }
        expandedChildren += 1;
      }
      node.fields.push(await toField(k, frameId, depth + 1, maxDepth));
    }
  };

  // Within one pause, the same variablesReference always denotes the same object (in every adapter),
  // so an object seen from several frames is probed and expanded once.
  const keyByRef = new Map<number, ObjectKey>();

  const toField = async (v: Variable, frameId: number, depth: number, maxDepth: number): Promise<Field> => {
    const text = cut(v.value, lim.valueTextMax);
    if (v.variablesReference <= 0 || isTextOnly(v, opts.sessionType)) return plainField(v);
    // Past this frame's depth limit, show the value's summary text: no box, no identity probe, no requests.
    if (depth >= maxDepth) {
      truncated = true;
      return plainField(v);
    }

    const known = keyByRef.get(v.variablesReference);
    if (known !== undefined && Object.prototype.hasOwnProperty.call(objects, known)) return { name: v.name, to: known };
    const id = await probeKey(v, frameId);
    const key: ObjectKey = id !== null ? `id:${id}` : `ref:${v.variablesReference}@${opts.seq}`;
    keyByRef.set(v.variablesReference, key);
    if (Object.prototype.hasOwnProperty.call(objects, key)) return { name: v.name, to: key };
    if (objectCount >= lim.maxObjects) {
      truncated = true;
      return plainField(v);
    }
    objectCount += 1;
    const node: ObjNode = {
      key,
      type: v.type ?? 'object',
      summary: text,
      fields: [],
      truncated: false,
      stable: id !== null,
    };
    objects[key] = node;
    await expand(node, v, frameId, depth, maxDepth);
    return { name: v.name, to: key };
  };

  // --- frames ---
  const frames: FrameView[] = [];
  for (const f of userFrames) {
    const view: FrameView = { index: frames.length, name: displayFrameName(f.name), line: f.line, locals: [] };
    if (f.source?.path !== undefined) view.sourcePath = f.source.path;
    if (f.source?.name !== undefined) view.sourceName = f.source.name;
    frames.push(view);

    if (!budgetOk()) continue;
    const scopes = pickLocalScopes(parseScopes(await safe('scopes', { frameId: f.id })));
    // All of the frame's locals are read first, so that they can be probed together.
    const found: Variable[] = [];
    for (const scope of scopes) {
      if (scope.variablesReference <= 0) continue;
      if (!budgetOk()) break;
      const body = await safe('variables', { variablesReference: scope.variablesReference });
      if (body === undefined) continue;
      found.push(...parseVariables(body));
    }
    // Detected before hidden rows go: `exports` reassigned to a function would otherwise mask the wrapper.
    if (isCommonJsWrapper(found)) view.name = '<module>';
    const locals = hideCommonJsWrapper(found).filter((v) => !isHiddenVariable(v) && !isGlobalThis(v));
    // The paused frame gets the full depth; outer frames only a summary-level view, to keep each step fast.
    const frameDepth = frames.length === 1 ? lim.maxDepth : Math.min(lim.maxDepth, lim.outerFrameDepth);
    if (frameDepth > 0) await probeBatch(locals, f.id);
    for (const v of locals) view.locals.push(await toField(v, f.id, 0, frameDepth));
  }

  return {
    seq: opts.seq,
    at: opts.now(),
    sessionType: opts.sessionType,
    threadId: opts.threadId,
    frames,
    objects,
    stats: { ms: opts.now() - t0, requests, truncated, probes, probeHits },
    ...(hiddenFrames !== undefined ? { hiddenFrames } : {}),
  };
}
