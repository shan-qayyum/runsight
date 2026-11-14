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

/**
 * One self-contained expression evaluated inside the user's program. The only side effect is
 * `globalThis.__runsight = { m: WeakMap, n: number }`. Returns the object's number, or -1 for
 * non-objects and on any error.
 */
function jsIdentity(evaluateName: string): string {
  return (
    '(() => { try { const o = (' +
    evaluateName +
    '); if (o === null || (typeof o !== \'object\' && typeof o !== \'function\')) return -1; ' +
    'const g = globalThis; const s = g.__runsight || (g.__runsight = { m: new WeakMap(), n: 0 }); ' +
    'let i = s.m.get(o); if (i === undefined) { i = ++s.n; s.m.set(o, i); } return i; ' +
    '} catch (e) { return -1; } })()'
  );
}

export function identityExpression(sessionType: string, evaluateName: string): string | null {
  const name = evaluateName.trim();
  if (name === '') return null;
  if (PYTHON_TYPES.has(sessionType)) return `id(${name})`;
  if (JS_TYPES.has(sessionType)) return jsIdentity(name);
  return null;
}

/** Accepts an optional sign and digits only; `-1`, empty or anything else gives null. */
export function parseIdentity(result: string): string | null {
  const t = result.trim();
  if (!/^[+-]?\d+$/.test(t)) return null;
  if (t === '-1') return null;
  return t;
}
