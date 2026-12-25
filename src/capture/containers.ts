// How debugpy and js-debug really list the members of containers. Pure helpers for capture.ts.
import type { Variable } from './dap';
import { isHiddenChild } from './filters';

/**
 * debugpy moves the function, method and class members of these containers out of the list into
 * group rows. Dicts keep theirs in place.
 */
const PY_GROUPING_TYPES = new Set(['list', 'tuple', 'set', 'frozenset', 'deque']);
const PY_GROUPS = new Set(['function variables', 'class variables']);

/** An element is named by its index (sets: by a number); the groups also hold the container's methods. */
const isElement = (v: Variable): boolean => /^-?\d+$/.test(v.name);

/** The container's size when it lists fewer elements than that, else null. */
export function pythonMissingFrom(type: string, raw: Variable[]): number | null {
  if (!PY_GROUPING_TYPES.has(type)) return null;
  const size = Number(raw.find((v) => v.name === 'len()')?.value);
  return Number.isInteger(size) && size > raw.filter(isElement).length ? size : null;
}

export function pythonGroups(raw: Variable[]): Variable[] {
  return raw.filter((v) => PY_GROUPS.has(v.name) && v.variablesReference > 0);
}

/** Puts the grouped elements back among the others, as text only, in index order (sets have none). */
export function mergeGrouped(type: string, kids: Variable[], grouped: Variable[]): Variable[] {
  const found = grouped.filter((v) => isElement(v) && !isHiddenChild(v)).map((v) => ({ ...v, variablesReference: 0 }));
  const elements = [...kids.filter(isElement), ...found];
  if (type !== 'set' && type !== 'frozenset') elements.sort((a, b) => Number(a.name) - Number(b.name));
  return [...elements, ...kids.filter((v) => !isElement(v))];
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

export function isEntry(v: Variable): boolean {
  return /^\d+$/.test(v.name) && v.variablesReference > 0;
}

/**
 * The one row that stands for a js-debug entry: the entry's `value`, named by the key's display text
 * (Map) or the entry's index (Set). Null when the entry does not have exactly the expected children.
 */
export function entryRow(type: string, entry: Variable, children: Variable[], maxName: number): Variable | null {
  const parts = children.filter((c) => !isHiddenChild(c));
  const value = parts.find((c) => c.name === 'value');
  if (value === undefined) return null;
  if (SET_TYPES.has(type)) return parts.length === 1 ? { ...value, name: entry.name } : null;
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
