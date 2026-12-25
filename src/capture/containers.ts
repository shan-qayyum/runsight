// How debugpy and js-debug really list the members of containers. Pure helpers for capture.ts.
import type { Variable } from './dap';
import { isHiddenChild } from './filters';

/**
 * debugpy moves every function and class value of a container into group rows (get_var_scope in
 * pydevd_resolver.py), except dict entries whose key reads as a quoted string.
 */
const PY_GROUPS = new Set(['function variables', 'class variables']);
const PY_BUILTIN_CONTAINERS = new Set([
  'list', 'tuple', 'set', 'frozenset', 'deque', 'dict', 'defaultdict', 'OrderedDict', 'Counter',
]);
/** Dict keys whose repr looks like an attribute name. */
const WORD_KEYS = new Set(['None', 'True', 'False', 'inf', 'nan']);

/**
 * Elements are named by index, set number or key repr; methods and attributes by a plain identifier.
 * Rows below a group have no evaluateName, so for them the name is all there is.
 */
function isElement(v: Variable): boolean {
  if (v.name === 'len()') return false;
  return !/^[A-Za-z_]\w*$/.test(v.name) || WORD_KEYS.has(v.name) || v.evaluateName?.endsWith(']') === true;
}

/** The container's size when it lists fewer elements than its len() says, else null. */
export function pythonMissingFrom(raw: Variable[]): number | null {
  const size = Number(raw.find((v) => v.name === 'len()')?.value);
  return Number.isInteger(size) && size > raw.filter((v) => !isHiddenChild(v) && isElement(v)).length ? size : null;
}

export function pythonGroups(raw: Variable[]): Variable[] {
  return raw.filter((v) => PY_GROUPS.has(v.name) && v.variablesReference > 0);
}

/** The elements among the rows of the groups, as text only: the groups also hold the container's methods. */
export function groupedElements(rows: Variable[]): Variable[] {
  return rows.filter((v) => !isHiddenChild(v) && isElement(v)).map((v) => ({ ...v, variablesReference: 0 }));
}

/** Puts the grouped elements back among the others: by index for a sequence, after them otherwise. */
export function mergeGrouped(type: string, kids: Variable[], found: Variable[]): Variable[] {
  if (found.length === 0) return kids;
  const elements = [...kids.filter(isElement), ...found];
  const indexes = elements.map((v) => (/^\d+$/.test(v.name) ? Number(v.name) : -1)).sort((a, b) => a - b);
  // A list or tuple, or a subclass of one, names its elements 0 to n-1. Dicts keep the adapter's order.
  if (!/dict|Counter/.test(type) && indexes.every((n, i) => n === i)) {
    elements.sort((a, b) => Number(a.name) - Number(b.name));
  }
  return [...elements, ...kids.filter((v) => !isElement(v))];
}

/**
 * Whether elements still missing should be reported. Some other object with a len(), in which the
 * groups held no elements at all, is not claimed to be incomplete.
 */
export function stillMissing(type: string, size: number, rows: Variable[], found: number): boolean {
  return (PY_BUILTIN_CONTAINERS.has(type) || found > 0) && rows.filter(isElement).length < size;
}

const MAP_TYPES = new Set(['Map', 'WeakMap']);
const SET_TYPES = new Set(['Set', 'WeakSet']);

export function isJsCollection(type: string): boolean {
  return MAP_TYPES.has(type) || SET_TYPES.has(type);
}

/** WeakMap and WeakSet keep their entries under this row instead of listing them directly. */
export function weakEntriesRow(type: string, raw: Variable[]): Variable | null {
  if (type !== 'WeakMap' && type !== 'WeakSet') return null;
  return raw.find((v) => v.name === '[[Entries]]' && v.variablesReference > 0) ?? null;
}

const isIndexed = (v: Variable): boolean => /^\d+$/.test(v.name) && v.variablesReference > 0;

/** js-debug's wrapper around one entry, whatever the collection's type is called: `[...m.entries()][0]`. */
export function isEntryWrapper(v: Variable): boolean {
  return isIndexed(v) && /\.entries\(\)\]\[\d+\]$/.test(v.evaluateName ?? '');
}

/** Entry rows of an object: its wrappers, and every indexed row of an exact Map or Set. */
export function isEntry(type: string, v: Variable): boolean {
  return isEntryWrapper(v) || (isJsCollection(type) && isIndexed(v));
}

/** The `[...m.entries()]` part that every expression reached through a wrapper starts with. */
export function entriesExpression(wrapper: Variable): string | null {
  const m = /^(.*\.entries\(\)\])\[\d+\]$/.exec(wrapper.evaluateName ?? '');
  return m?.[1] ?? null;
}

/**
 * The one row that stands for a js-debug entry: the entry's `value`, named by the key's display text
 * (Map) or the entry's index (Set, which has no `key`). Null when the entry has other children.
 */
export function entryRow(entry: Variable, children: Variable[], maxName: number): Variable | null {
  const parts = children.filter((c) => !isHiddenChild(c));
  const value = parts.find((c) => c.name === 'value');
  if (value === undefined) return null;
  if (parts.length === 1) return { ...value, name: entry.name };
  const key = parts.find((c) => c.name === 'key');
  if (key === undefined || parts.length !== 2) return null;
  const name = key.value.length > maxName ? key.value.slice(0, maxName - 1) + '…' : key.value;
  return { ...value, name };
}

/** Rows are compared between steps by name, so two keys that read the same are numbered. */
export function uniqueName(name: string, taken: Set<string>): string {
  let unique = name;
  for (let n = 2; taken.has(unique); n++) unique = `${name} (${n})`;
  taken.add(unique);
  return unique;
}

/** An entry that was not opened: its summary text only, never a box of its own. */
export function closedEntry(entry: Variable): Variable {
  return { name: entry.name, value: entry.value, variablesReference: 0 };
}
