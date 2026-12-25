// Loads the real panel script against a stand-in DOM, to check what a status message leaves on screen.
import { beforeAll, describe, expect, it, vi } from 'vitest';

interface FakeElement {
  textContent: string;
  title: string;
  hidden: boolean;
  [key: string]: unknown;
}

const elements = new Map<string, FakeElement>();
let receive: (event: { data: unknown }) => void = () => {};

function element(): FakeElement {
  return {
    textContent: '',
    title: '',
    hidden: false,
    disabled: false,
    clientWidth: 600,
    style: {},
    classList: { add: () => {}, remove: () => {}, toggle: () => {} },
    addEventListener: () => {},
    setAttribute: () => {},
    appendChild: () => {},
    replaceChildren: () => {},
  };
}

function byId(id: string): FakeElement {
  let found = elements.get(id);
  if (!found) elements.set(id, (found = element()));
  return found;
}

beforeAll(async () => {
  vi.stubGlobal('acquireVsCodeApi', () => ({ postMessage: () => {}, getState: () => undefined, setState: () => {} }));
  vi.stubGlobal('document', { getElementById: byId, addEventListener: () => {} });
  vi.stubGlobal('window', {
    setTimeout: () => 0,
    clearTimeout: () => {},
    matchMedia: () => ({ matches: true }),
    addEventListener: (type: string, listener: typeof receive) => {
      if (type === 'message') receive = listener;
    },
  });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
    },
  );
  await import('./main');
});

const crash = {
  type: 'show',
  snapshot: { frames: [], objects: {}, stats: { truncated: false }, stop: { reason: 'exception', error: 'ZeroDivisionError: division by zero' } },
  diff: null,
  layout: { boxes: [], width: 0, height: 0 },
  index: 0,
  total: 1,
};

describe('the error line', () => {
  it('is shown for a picture taken at a crash', () => {
    receive({ data: crash });
    expect(byId('stoperror').hidden).toBe(false);
    expect(byId('stoperror').textContent).toContain('ZeroDivisionError');
  });

  it('is hidden and cleared when a status message is shown', () => {
    receive({ data: crash });
    receive({ data: { type: 'status', state: 'capturing', message: 'Starting your program…' } });
    expect(byId('stoperror').hidden).toBe(true);
    expect(byId('stoperror').textContent).toBe('');
    expect(byId('stoperror').title).toBe('');
  });

  it('comes back with the picture', () => {
    receive({ data: { type: 'status', state: 'running', message: 'running' } });
    receive({ data: crash });
    expect(byId('stoperror').hidden).toBe(false);
  });
});
