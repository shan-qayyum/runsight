import type { Scope, StackFrame, Variable } from './dap';
import { isJsSession, isPythonSession } from './probes';

const NON_USER_PATH_PARTS = [
  'node:internal',
  'node_internals',
  '<node_internals>',
  'site-packages',
  'dist-packages',
  '\\lib\\python',
  '/lib/python',
  // Installed JavaScript packages, like Python's site-packages: a route handler called by express is
  // drawn without express's own frames and their request/response internals.
  '\\node_modules\\',
  '/node_modules/',
];

export function isUserFrame(f: StackFrame): boolean {
  if (f.presentationHint === 'label' || f.presentationHint === 'subtle') return false;
  const source = f.source;
  if (!source) return typeof f.name === 'string' && f.name.length > 0;
  if (source.presentationHint === 'deemphasize') return false;
  const path = (source.path ?? '').toLowerCase();
  return !NON_USER_PATH_PARTS.some((part) => path.includes(part));
}

const NEVER_SCOPE = /^(global|globals|script|module)\b/i;

export function pickLocalScopes(scopes: Scope[]): Scope[] {
  return scopes.filter((s) => {
    if (s.expensive === true) return false;
    if (NEVER_SCOPE.test(s.name)) return false;
    return s.presentationHint === 'locals' || /^(local|block)/i.test(s.name);
  });
}

const HIDDEN_NAMES = new Set([
  'special variables',
  'function variables',
  'class variables',
  'protected variables',
  '[[Prototype]]',
  '__proto__',
  '[[Scopes]]',
  '[[FunctionLocation]]',
  '[[Entries]]',
]);

const HIDDEN_TYPES = new Set([
  'function',
  'module',
  'type',
  'builtin_function_or_method',
  'method',
  'Function',
]);

/** Rows the adapter adds that are not data: group headings, internals, dunders. Dropped everywhere. */
function isPseudoRow(v: Variable): boolean {
  if (HIDDEN_NAMES.has(v.name)) return true;
  // debugpy pseudo-rows: the list length row and "(return) fn" values of finished calls.
  if (v.name === 'len()' || v.name.startsWith('(return) ')) return true;
  return v.name.length >= 4 && v.name.startsWith('__') && v.name.endsWith('__');
}

/** For frame locals: functions, classes and modules are setup, not the program's data. */
export function isHiddenVariable(v: Variable): boolean {
  return isPseudoRow(v) || (v.type !== undefined && HIDDEN_TYPES.has(v.type));
}

/**
 * For the children of an object: a value is never dropped for its type. The exception is js-debug's
 * accessor rows, which are lazy and hold the getter function rather than a value.
 */
export function isHiddenChild(v: Variable): boolean {
  return isPseudoRow(v) || (v.lazy === true && (v.type === 'function' || v.type === 'Function'));
}

const PY_TEXT_TYPES = new Set([
  'function',
  'method',
  'builtin_function_or_method',
  'type',
  'module',
  'generator',
  'coroutine',
  'async_generator',
  'code',
  'frame',
  'traceback',
  'cell',
]);

const JS_TEXT_TYPES = new Set(['function', 'Function']);

/** True for a value that is only ever a text row: opening it would show interpreter internals. */
export function isTextOnly(v: Variable, sessionType: string): boolean {
  if (v.type === undefined) return false;
  if (isPythonSession(sessionType)) return PY_TEXT_TYPES.has(v.type);
  return isJsSession(sessionType) && JS_TEXT_TYPES.has(v.type);
}

const GLOBAL_THIS_TYPES = new Set(['global', 'Window', 'globalThis']);

/** True for a JS `this` that is the global object: drawing it would show the whole runtime. */
export function isGlobalThis(v: Variable): boolean {
  if (v.name !== 'this') return false;
  if (v.type !== undefined && GLOBAL_THIS_TYPES.has(v.type)) return true;
  // The name must stand alone ("global {…}", "Window", "globalThis"), so a user class such as
  // GlobalCounter or WindowManager is still drawn.
  return /^(global|window|globalthis)\s*(\{|$)/i.test(v.value.trim());
}

const WRAPPER_MARKERS = ['exports', 'module', '__filename', '__dirname'];
const WRAPPER_NAMES = new Set([...WRAPPER_MARKERS, 'require', 'this']);

/** True for the top frame of a CommonJS file: Node runs it inside a function with these parameters. */
export function isCommonJsWrapper(vars: Variable[]): boolean {
  return WRAPPER_MARKERS.every((name) => vars.some((v) => v.name === name));
}

/** Drops the wrapper's own bindings. All four markers are required, so a user's `module` elsewhere stays. */
export function hideCommonJsWrapper(vars: Variable[]): Variable[] {
  return isCommonJsWrapper(vars) ? vars.filter((v) => !WRAPPER_NAMES.has(v.name)) : vars;
}

/** js-debug calls a plain function `global.total`; the prefix says nothing about the user's code. */
export function displayFrameName(name: string): string {
  return name.replace(/^global\.(?=.)/, '');
}
