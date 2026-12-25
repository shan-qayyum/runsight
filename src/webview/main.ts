import type { Diff, Field, FromWebview, Layout, LayoutBox, Snapshot, ToWebview } from '../core/types';
import { LAYOUT } from '../core/types';
import {
  aliasCounts, arrowPath, fitScale, formatValue, gapLabel, objectLabels, parseZoom, stepLabel, stepZoom,
  displayFieldName, stopLine, tidyValue, truncationNote, wirePlan,
} from './model';
import type { Arrow, Zoom } from './model';

declare function acquireVsCodeApi(): {
  postMessage(message: FromWebview): void;
  getState(): unknown;
  setState(state: { zoom: Zoom }): void;
};

const SVG_NS = 'http://www.w3.org/2000/svg';
const SETTLE_MS = 480;
const LEAVE_MS = 380;
const VALUE_MAX = 40;

interface BoxState {
  el: HTMLElement;
  kind: 'frame' | 'object' | 'gap';
  stable: boolean;
  leaving: boolean;
  removeTimer: number | undefined;
  /** Snapshot frame index for frame boxes (innermost = 0). */
  frameIndex: number;
}

const vscode = acquireVsCodeApi();

function must<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Runsight webview: missing #${id}`);
  return found as T;
}

const stage = must<HTMLDivElement>('stage');
const sizer = must<HTMLDivElement>('sizer');
const scroller = must<HTMLDivElement>('scroller');
const fitBtn = must<HTMLButtonElement>('fit');
const actualBtn = must<HTMLButtonElement>('actual');
const wires = document.getElementById('wires') as unknown as SVGSVGElement;
const stepEl = must<HTMLSpanElement>('step');
const pillEl = must<HTMLSpanElement>('pill');
const backBtn = must<HTMLButtonElement>('back');
const forwardBtn = must<HTMLButtonElement>('forward');
const liveBtn = must<HTMLButtonElement>('live');
const messageEl = must<HTMLDivElement>('message');
const noteEl = must<HTMLElement>('note');
const errorEl = must<HTMLDivElement>('stoperror');

const boxes = new Map<string, BoxState>();
let arrows: Arrow[] = [];
let layoutById = new Map<string, LayoutBox>();
let wireTimer: number | undefined;
let currentIndex = -1;
let currentTotal = 0;
let zoom: Zoom = parseZoom(vscode.getState());
let scale = 1;
let layoutSize = { width: 0, height: 0 };

const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function h(tag: string, className: string, text?: string): HTMLElement {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function post(message: FromWebview): void {
  vscode.postMessage(message);
}

function nextFrame(fn: () => void): void {
  requestAnimationFrame(() => requestAnimationFrame(fn));
}

function rowEl(field: Field, changed: boolean, chip?: string, name = field.name): HTMLElement {
  const row = h('div', changed ? 'row changed' : 'row');
  row.appendChild(h('span', 'k', name));
  if (chip !== undefined) {
    const c = h('span', 'chip', chip);
    c.title = chip;
    row.appendChild(c);
  } else if (field.to !== undefined) {
    row.appendChild(h('span', 'dot'));
  } else {
    const v = h('span', 'v', formatValue(tidyValue(field.value ?? ''), VALUE_MAX));
    v.title = field.type ? `${field.value ?? ''} (${field.type})` : (field.value ?? '');
    row.appendChild(v);
  }
  return row;
}

function fillBox(state: BoxState, title: string, titleTip: string, tags: { cls: string; text: string }[], rows: HTMLElement[]): void {
  const inner = h('div', 'inner');
  const head = h('div', 'boxhead');
  head.title = titleTip;
  head.appendChild(h('span', '', title));
  for (const tag of tags) head.appendChild(h('span', `tag ${tag.cls}`, tag.text));
  inner.appendChild(head);
  if (rows.length === 0) inner.appendChild(h('div', 'empty', 'nothing yet'));
  for (const row of rows) inner.appendChild(row);
  state.el.replaceChildren(inner);
}

function place(el: HTMLElement, lb: LayoutBox): void {
  el.style.transform = `translate(${lb.x}px, ${lb.y}px)`;
  el.style.width = `${lb.w}px`;
  el.style.height = `${lb.h}px`;
}

/** Find or create the box for `id`. Boxes persist by id; untracked (unstable) objects are replaced instead of moved. */
function upsert(id: string, kind: 'frame' | 'object' | 'gap', stable: boolean, lb: LayoutBox, frameIndex: number): BoxState {
  let state = boxes.get(id);
  if (state && kind === 'object' && !(state.stable && stable)) {
    window.clearTimeout(state.removeTimer);
    state.el.remove();
    boxes.delete(id);
    state = undefined;
  }
  if (state) {
    if (state.leaving) {
      window.clearTimeout(state.removeTimer);
      state.leaving = false;
      state.el.classList.remove('leaving');
    }
    state.frameIndex = frameIndex;
    place(state.el, lb);
    return state;
  }
  const el = h('div', `box ${kind}${stable ? '' : ' untracked'}`);
  const created: BoxState = { el, kind, stable, leaving: false, removeTimer: undefined, frameIndex };
  el.classList.add('nomove');
  place(el, lb);
  if (kind === 'frame') {
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    el.addEventListener('click', () => post({ type: 'reveal', frameIndex: created.frameIndex }));
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        post({ type: 'reveal', frameIndex: created.frameIndex });
      }
    });
  }
  stage.appendChild(el);
  boxes.set(id, created);
  if (stable) {
    el.classList.add('entering');
    nextFrame(() => {
      el.classList.remove('entering');
      el.classList.remove('nomove');
    });
  }
  return created;
}

function flash(el: HTMLElement): void {
  el.classList.remove('flash');
  void el.offsetWidth;
  el.classList.add('flash');
}

function removeBox(id: string, state: BoxState): void {
  if (state.leaving) return;
  if (!state.stable || reducedMotion()) {
    state.el.remove();
    boxes.delete(id);
    return;
  }
  state.leaving = true;
  state.el.classList.add('leaving');
  state.removeTimer = window.setTimeout(() => {
    state.el.remove();
    boxes.delete(id);
  }, LEAVE_MS);
}

function renderSnapshot(snapshot: Snapshot, diff: Diff | null, layout: Layout): void {
  layoutById = new Map(layout.boxes.map((b) => [b.id, b]));
  layoutSize = { width: Math.max(layout.width, 1), height: Math.max(layout.height, 1) };
  stage.style.width = `${layoutSize.width}px`;
  stage.style.height = `${layoutSize.height}px`;
  applyZoom();
  const labels = objectLabels(snapshot, layout);
  const plan = wirePlan(snapshot, layout);
  const aliases = aliasCounts(snapshot);
  const created = new Set(diff?.created ?? []);
  const alive = new Set<string>();
  const frameCount = snapshot.frames.length;

  for (const frame of snapshot.frames) {
    const id = `frame:${frameCount - 1 - frame.index}`;
    const lb = layoutById.get(id);
    if (!lb) continue;
    alive.add(id);
    const state = upsert(id, 'frame', true, lb, frame.index);
    state.el.classList.toggle('top', frame.index === 0);
    const changedNames = new Set(diff?.changedLocals[frame.index] ?? []);
    const chips = plan.chips[id];
    const rows = frame.locals.map((local, i) => rowEl(local, changedNames.has(local.name), chips?.[i]));
    fillBox(state, frame.name, `${frame.name}, line ${frame.line}`, [{ cls: 'cut', text: `line ${frame.line}` }], rows);
    state.el.setAttribute('aria-label', `Go to ${frame.name}, line ${frame.line}`);
  }

  const gapBox = layoutById.get('gap');
  if (gapBox && snapshot.hiddenFrames) {
    alive.add('gap');
    const state = upsert('gap', 'gap', true, gapBox, -1);
    const label = gapLabel(snapshot.hiddenFrames);
    state.el.replaceChildren(h('div', 'gaplabel', label));
    state.el.title = label;
    state.el.setAttribute('aria-label', label);
  }

  for (const lb of layout.boxes) {
    if (lb.kind !== 'object') continue;
    const obj = snapshot.objects[lb.id];
    if (!obj) continue;
    alive.add(lb.id);
    const state = upsert(lb.id, 'object', obj.stable, lb, -1);
    const changedNames = new Set(obj.stable ? (diff?.changed[lb.id] ?? []) : []);
    const tags: { cls: string; text: string }[] = [];
    if (obj.stable && created.has(lb.id)) tags.push({ cls: 'new', text: 'new' });
    const names = aliases[lb.id] ?? 0;
    if (names > 1) tags.push({ cls: 'alias', text: `${names} names` });
    if (obj.truncated) tags.push({ cls: 'cut', text: 'cut' });
    const rows = obj.fields.map((field) =>
      rowEl(field, changedNames.has(field.name), undefined, displayFieldName(obj.type, field.name)));
    if (obj.totalFields !== undefined && obj.totalFields > obj.fields.length) {
      rows.push(h('div', 'row more', `… ${obj.totalFields - obj.fields.length} more`));
    }
    fillBox(state, labels[lb.id] ?? obj.type, obj.summary, tags, rows);
    state.el.title = obj.stable ? '' : 'Not tracked between steps: the debugger could not tell if this is the same object as before.';
    if (changedNames.size > 0) flash(state.el);
  }

  for (const [id, state] of [...boxes]) {
    if (!alive.has(id)) removeBox(id, state);
  }

  arrows = plan.arrows;
  noteEl.textContent = truncationNote(snapshot);
  showError(stopLine(snapshot));
  scheduleWires();
}

function scheduleWires(): void {
  window.clearTimeout(wireTimer);
  wires.classList.add('hidden');
  const delay = reducedMotion() ? 0 : SETTLE_MS;
  wireTimer = window.setTimeout(drawWires, delay);
}

function drawWires(): void {
  wires.replaceChildren();
  const defs = document.createElementNS(SVG_NS, 'defs');
  const marker = document.createElementNS(SVG_NS, 'marker');
  marker.setAttribute('id', 'arrowhead');
  marker.setAttribute('viewBox', '0 0 8 8');
  marker.setAttribute('refX', '7');
  marker.setAttribute('refY', '4');
  marker.setAttribute('markerWidth', '7');
  marker.setAttribute('markerHeight', '7');
  marker.setAttribute('orient', 'auto');
  const tip = document.createElementNS(SVG_NS, 'path');
  tip.setAttribute('d', 'M0,0 L8,4 L0,8 z');
  tip.setAttribute('class', 'head');
  marker.appendChild(tip);
  defs.appendChild(marker);
  wires.appendChild(defs);

  // All coordinates are unscaled stage coordinates: the SVG is inside the stage and is scaled with it.
  for (const arrow of arrows) {
    const source = layoutById.get(arrow.from);
    const target = layoutById.get(arrow.to);
    if (!source || !target) continue;
    const x1 = source.x + source.w;
    const y1 = source.y + LAYOUT.headerH + LAYOUT.rowH * arrow.row + LAYOUT.rowH / 2;
    const forward = target.x >= x1;
    const x2 = forward ? target.x : target.x + target.w;
    const y2 = target.y + LAYOUT.headerH / 2;
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('class', 'wire');
    path.setAttribute('marker-end', 'url(#arrowhead)');
    path.setAttribute('d', arrowPath(x1, y1, x2, y2));
    wires.appendChild(path);
  }
  wires.classList.remove('hidden');
}

/** Scales boxes and wires together; the sizer gives the scroller the scaled size. */
function applyZoom(): void {
  scale = zoom === 'fit' ? fitScale(scroller.clientWidth, layoutSize.width) : zoom;
  stage.style.transform = scale === 1 ? '' : `scale(${scale})`;
  sizer.style.width = `${Math.floor(layoutSize.width * scale)}px`;
  sizer.style.height = `${Math.floor(layoutSize.height * scale)}px`;
  fitBtn.setAttribute('aria-pressed', String(zoom === 'fit'));
  actualBtn.setAttribute('aria-pressed', String(zoom === 1));
}

function setZoom(next: Zoom): void {
  zoom = next;
  vscode.setState({ zoom });
  applyZoom();
}

function updateHeader(index: number, total: number): void {
  currentIndex = index;
  currentTotal = total;
  stepEl.textContent = stepLabel(index, total);
  const live = total > 0 && index === total - 1;
  pillEl.textContent = live ? 'Live' : 'Rewound';
  pillEl.classList.toggle('rewound', !live);
  backBtn.disabled = index <= 0;
  forwardBtn.disabled = total === 0 || index >= total - 1;
  liveBtn.disabled = total === 0 || live;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

function isShow(m: Record<string, unknown>): m is Extract<ToWebview, { type: 'show' }> {
  const layout = m['layout'];
  const snapshot = m['snapshot'];
  return (
    isRecord(layout) && Array.isArray(layout['boxes']) &&
    isRecord(snapshot) && Array.isArray(snapshot['frames']) && isRecord(snapshot['objects']) &&
    typeof m['index'] === 'number' && typeof m['total'] === 'number'
  );
}

/** The "Stopped on an error" line under the header; null hides it. */
function showError(error: string | null): void {
  errorEl.textContent = error ?? '';
  errorEl.title = error ?? '';
  errorEl.hidden = error === null;
}

function showMessage(text: string): void {
  // The error belongs to a paused program; under a status message it would be about an earlier moment.
  showError(null);
  messageEl.textContent = text;
  messageEl.hidden = false;
  stage.classList.add('dim');
}

window.addEventListener('message', (event: MessageEvent<unknown>) => {
  const data = event.data;
  if (!isRecord(data)) return;
  if (data['type'] === 'show' && isShow(data)) {
    messageEl.hidden = true;
    stage.classList.remove('dim');
    updateHeader(data.index, data.total);
    renderSnapshot(data.snapshot, data.diff, data.layout);
  } else if (data['type'] === 'status' && typeof data['message'] === 'string') {
    showMessage(data['message']);
  }
});

backBtn.addEventListener('click', () => post({ type: 'goto', index: Math.max(0, currentIndex - 1) }));
forwardBtn.addEventListener('click', () => post({ type: 'goto', index: Math.min(currentTotal - 1, currentIndex + 1) }));
liveBtn.addEventListener('click', () => post({ type: 'goto', index: currentTotal - 1 }));

fitBtn.addEventListener('click', () => setZoom('fit'));
actualBtn.addEventListener('click', () => setZoom(1));
new ResizeObserver(() => applyZoom()).observe(scroller);

document.addEventListener('keydown', (e: KeyboardEvent) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  // Zoom keys come before the Shift check: "+" needs Shift on many keyboards.
  if (e.key === '+' || e.key === '-' || e.key === '0') {
    e.preventDefault();
    setZoom(e.key === '0' ? 'fit' : stepZoom(scale, e.key === '+' ? 1 : -1));
    return;
  }
  if (e.shiftKey || currentTotal === 0) return;
  if (e.key === 'ArrowLeft' && currentIndex > 0) {
    e.preventDefault();
    post({ type: 'goto', index: currentIndex - 1 });
  } else if (e.key === 'ArrowRight' && currentIndex < currentTotal - 1) {
    e.preventDefault();
    post({ type: 'goto', index: currentIndex + 1 });
  } else if (e.key === 'End' && currentIndex < currentTotal - 1) {
    e.preventDefault();
    post({ type: 'goto', index: currentTotal - 1 });
  }
});

applyZoom();
updateHeader(-1, 0);
post({ type: 'ready' });
