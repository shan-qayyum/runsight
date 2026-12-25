const PYTHON_TYPES = new Set(['debugpy', 'python']);
const JS_TYPES = new Set([
  'node',
  'pwa-node',
  'node-terminal',
  'pwa-chrome',
  'chrome',
  'pwa-msedge',
  'msedge',
]);

export function isPythonSession(sessionType: string): boolean {
  return PYTHON_TYPES.has(sessionType);
}

/** Session types served by js-debug (and its older names). */
export function isJsSession(sessionType: string): boolean {
  return JS_TYPES.has(sessionType) || sessionType === 'node2' || sessionType === 'pwa-extensionHost';
}

/**
 * One self-contained expression evaluated inside the user's program. The only side effect is
 * `globalThis.__runsight = { m: WeakMap, n: number }`. Returns the object's number, or -1 for
 * non-objects and on any error.
 */
function jsIdentity(evaluateName: string): string {
  return (
    // Internal names carry a __rs_ prefix: a short name like `o` would shadow the user's own variable `o`.
    '(() => { try { const __rs_o = (' +
    evaluateName +
    '); if (__rs_o === null || (typeof __rs_o !== \'object\' && typeof __rs_o !== \'function\')) return -1; ' +
    'const __rs_g = globalThis; const __rs_s = __rs_g.__runsight || (__rs_g.__runsight = { m: new WeakMap(), n: 0 }); ' +
    'let __rs_i = __rs_s.m.get(__rs_o); if (__rs_i === undefined) { __rs_i = ++__rs_s.n; __rs_s.m.set(__rs_o, __rs_i); } return __rs_i; ' +
    '} catch (__rs_e) { return -1; } })()'
  );
}

export function identityExpression(sessionType: string, evaluateName: string): string | null {
  const name = evaluateName.trim();
  if (name === '') return null;
  if (PYTHON_TYPES.has(sessionType)) return `id(${name})`;
  if (JS_TYPES.has(sessionType)) return jsIdentity(name);
  return null;
}

/**
 * One `evaluate` for several values: a list of the single-value probes, in the order given.
 * Python raises for the whole list when one name is bad; each JS element guards itself.
 */
export function batchIdentityExpression(sessionType: string, evaluateNames: readonly string[]): string | null {
  const parts: string[] = [];
  for (const name of evaluateNames) {
    const part = identityExpression(sessionType, name);
    if (part === null) return null;
    parts.push(part);
  }
  if (parts.length === 0) return null;
  const list = `[${parts.join(', ')}]`;
  return PYTHON_TYPES.has(sessionType) ? list : `JSON.stringify(${list})`;
}

/**
 * The adapter's display of the batch result: a bracketed list, possibly shown as a quoted string.
 * All or nothing, so that an identity can never land on the wrong value: null unless there are exactly
 * `expectedCount` integers. A `-1` element is null for that element only.
 */
export function parseIdentityBatch(result: string, expectedCount: number): (string | null)[] | null {
  let t = result.trim();
  const quote = t[0];
  if (quote === '"' || quote === "'") {
    if (t.length < 2 || !t.endsWith(quote)) return null;
    t = t.slice(1, -1).trim();
  }
  if (!t.startsWith('[') || !t.endsWith(']')) return null;
  const inner = t.slice(1, -1).trim();
  const items = inner === '' ? [] : inner.split(',').map((item) => item.trim());
  if (items.length !== expectedCount) return null;
  if (!items.every((item) => /^[+-]?\d+$/.test(item))) return null;
  return items.map(parseIdentity);
}

/** Accepts an optional sign and digits only; `-1`, empty or anything else gives null. */
export function parseIdentity(result: string): string | null {
  const t = result.trim();
  if (!/^[+-]?\d+$/.test(t)) return null;
  if (t === '-1') return null;
  return t;
}
