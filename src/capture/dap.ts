/**
 * Minimal Debug Adapter Protocol types and runtime guards.
 * Adapter responses are untrusted: every parser skips malformed parts and never throws.
 */

export interface DapClient {
  request(command: string, args: Record<string, unknown>): Promise<unknown>;
}

export interface DapSource {
  name?: string;
  path?: string;
  presentationHint?: string;
}

export interface StackFrame {
  id: number;
  name: string;
  line: number;
  source?: DapSource;
  presentationHint?: string;
}

export interface Scope {
  name: string;
  variablesReference: number;
  presentationHint?: string;
  expensive?: boolean;
}

export interface Variable {
  name: string;
  value: string;
  type?: string;
  variablesReference: number;
  evaluateName?: string;
  /** DAP VariablePresentationHint.lazy: the value is only computed on demand (e.g. a JS getter). */
  lazy?: boolean;
  /** DAP Variable.indexedVariables / namedVariables: child counts the adapter reports (may exceed what it returned). */
  indexedVariables?: number;
  namedVariables?: number;
}

export interface EvaluateResponseBody {
  result: string;
  variablesReference?: number;
}

function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function str(x: unknown): string | undefined {
  return typeof x === 'string' ? x : undefined;
}

/** Largest frame/child count we believe from an adapter. */
export const MAX_REPORTED_COUNT = 1_000_000;

function count(x: unknown): number | undefined {
  return typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.min(Math.floor(x), MAX_REPORTED_COUNT) : undefined;
}

function refNumber(x: unknown): number {
  return typeof x === 'number' && Number.isFinite(x) && x > 0 ? Math.floor(x) : 0;
}

export function asSource(x: unknown): DapSource | undefined {
  if (!isRecord(x)) return undefined;
  const out: DapSource = {};
  const name = str(x.name);
  const path = str(x.path);
  const hint = str(x.presentationHint);
  if (name !== undefined) out.name = name;
  if (path !== undefined) out.path = path;
  if (hint !== undefined) out.presentationHint = hint;
  return out;
}

export function asStackFrame(x: unknown): StackFrame | null {
  if (!isRecord(x)) return null;
  if (typeof x.id !== 'number' || !Number.isFinite(x.id)) return null;
  const frame: StackFrame = {
    id: x.id,
    name: str(x.name) ?? '',
    line: typeof x.line === 'number' && Number.isFinite(x.line) ? x.line : 0,
  };
  const source = asSource(x.source);
  if (source) frame.source = source;
  const hint = str(x.presentationHint);
  if (hint !== undefined) frame.presentationHint = hint;
  return frame;
}

/** Returns null when the body has no usable `stackFrames` array at all. */
export function parseStackFrames(body: unknown): StackFrame[] | null {
  if (!isRecord(body) || !Array.isArray(body.stackFrames)) return null;
  const out: StackFrame[] = [];
  for (const item of body.stackFrames) {
    const f = asStackFrame(item);
    if (f) out.push(f);
  }
  return out;
}

/** StackTraceResponse.totalFrames, or null when absent or not a sane number. */
export function parseTotalFrames(body: unknown): number | null {
  if (!isRecord(body)) return null;
  return count(body.totalFrames) ?? null;
}

export function asScope(x: unknown): Scope | null {
  if (!isRecord(x)) return null;
  const name = str(x.name);
  if (name === undefined) return null;
  const scope: Scope = { name, variablesReference: refNumber(x.variablesReference) };
  const hint = str(x.presentationHint);
  if (hint !== undefined) scope.presentationHint = hint;
  if (typeof x.expensive === 'boolean') scope.expensive = x.expensive;
  return scope;
}

export function parseScopes(body: unknown): Scope[] {
  if (!isRecord(body) || !Array.isArray(body.scopes)) return [];
  const out: Scope[] = [];
  for (const item of body.scopes) {
    const s = asScope(item);
    if (s) out.push(s);
  }
  return out;
}

export function asVariable(x: unknown): Variable | null {
  if (!isRecord(x)) return null;
  const name = str(x.name);
  if (name === undefined) return null;
  const v: Variable = {
    name,
    value: str(x.value) ?? '',
    variablesReference: refNumber(x.variablesReference),
  };
  const type = str(x.type);
  if (type !== undefined) v.type = type;
  const en = str(x.evaluateName);
  if (en !== undefined) v.evaluateName = en;
  if (isRecord(x.presentationHint) && x.presentationHint.lazy === true) v.lazy = true;
  const indexed = count(x.indexedVariables);
  if (indexed !== undefined) v.indexedVariables = indexed;
  const named = count(x.namedVariables);
  if (named !== undefined) v.namedVariables = named;
  return v;
}

export function parseVariables(body: unknown): Variable[] {
  if (!isRecord(body) || !Array.isArray(body.variables)) return [];
  const out: Variable[] = [];
  for (const item of body.variables) {
    const v = asVariable(item);
    if (v) out.push(v);
  }
  return out;
}

export function parseEvaluateResult(body: unknown): string | null {
  if (!isRecord(body)) return null;
  return str(body.result) ?? null;
}
