import { CAPTURE_LIMITS } from '../core/types';
import type { Field, FrameView, ObjNode, ObjectKey, Snapshot } from '../core/types';
import {
  parseEvaluateResult,
  parseScopes,
  parseStackFrames,
  parseVariables,
} from './dap';
import type { DapClient, StackFrame, Variable } from './dap';
import { isHiddenVariable, isUserFrame, pickLocalScopes } from './filters';
import { identityExpression, parseIdentity } from './probes';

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
  let rawFrames: StackFrame[] | null;
  try {
    rawFrames = parseStackFrames(
      await call('stackTrace', { threadId: opts.threadId, startFrame: 0, levels: lim.maxFrames * 3 }),
    );
  } catch (e) {
    if (e instanceof CaptureCancelled) throw e;
    throw new CaptureError(`stackTrace failed: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (rawFrames === null) throw new CaptureError('stackTrace returned no usable stackFrames');
  const userFrames = rawFrames.filter(isUserFrame).slice(0, lim.maxFrames);

  const probeKey = async (v: Variable, frameId: number): Promise<string | null> => {
    // Never probe a lazy value: re-evaluating its path could run a getter in the user's program.
    if (!opts.identityProbe || !v.evaluateName || v.lazy === true) return null;
    const expression = identityExpression(opts.sessionType, v.evaluateName);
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

  const expand = async (node: ObjNode, vref: number, frameId: number, depth: number): Promise<void> => {
    if (depth >= lim.maxDepth || !budgetOk()) {
      node.truncated = true;
      truncated = true;
      return;
    }
    const body = await safe('variables', { variablesReference: vref });
    if (body === undefined) {
      node.truncated = true;
      return;
    }
    const kids = parseVariables(body).filter((k) => !isHiddenVariable(k));
    const used = kids.slice(0, lim.maxFieldsPerObject);
    if (used.length < kids.length) {
      node.truncated = true;
      truncated = true;
    }
    for (const k of used) node.fields.push(await toField(k, frameId, depth + 1));
  };

  const toField = async (v: Variable, frameId: number, depth: number): Promise<Field> => {
    const text = cut(v.value, lim.valueTextMax);
    const plain = (): Field => (v.type !== undefined ? { name: v.name, value: text, type: v.type } : { name: v.name, value: text });
    if (v.variablesReference <= 0) return plain();

    const id = await probeKey(v, frameId);
    const key: ObjectKey = id !== null ? `id:${id}` : `ref:${v.variablesReference}@${opts.seq}`;
    if (Object.prototype.hasOwnProperty.call(objects, key)) return { name: v.name, to: key };
    if (objectCount >= lim.maxObjects) {
      truncated = true;
      return plain();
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
    await expand(node, v.variablesReference, frameId, depth);
    return { name: v.name, to: key };
  };

  // --- frames ---
  const frames: FrameView[] = [];
  for (const f of userFrames) {
    const view: FrameView = { index: frames.length, name: f.name, line: f.line, locals: [] };
    if (f.source?.path !== undefined) view.sourcePath = f.source.path;
    if (f.source?.name !== undefined) view.sourceName = f.source.name;
    frames.push(view);

    if (!budgetOk()) continue;
    const scopes = pickLocalScopes(parseScopes(await safe('scopes', { frameId: f.id })));
    for (const scope of scopes) {
      if (scope.variablesReference <= 0) continue;
      if (!budgetOk()) break;
      const body = await safe('variables', { variablesReference: scope.variablesReference });
      if (body === undefined) continue;
      for (const v of parseVariables(body)) {
        if (isHiddenVariable(v)) continue;
        view.locals.push(await toField(v, f.id, 0));
      }
    }
  }

  return {
    seq: opts.seq,
    at: opts.now(),
    sessionType: opts.sessionType,
    threadId: opts.threadId,
    frames,
    objects,
    stats: { ms: opts.now() - t0, requests, truncated, probes, probeHits },
  };
}
