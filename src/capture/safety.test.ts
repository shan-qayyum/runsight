import { describe, expect, it } from 'vitest';
import { captureSnapshot } from './capture';
import { asVariable } from './dap';
import { isHiddenVariable } from './filters';
import { fakeClient, v } from './fixtures/fakeDap';

const opts = { sessionType: 'node', threadId: 1, seq: 0, now: () => 0, identityProbe: true };

describe('lazy values (getters) are never probed', () => {
  it('reads presentationHint.lazy from the adapter', () => {
    expect(asVariable({ name: 'g', value: '(...)', variablesReference: 9, presentationHint: { lazy: true } })?.lazy).toBe(true);
    expect(asVariable({ name: 'g', value: '1', variablesReference: 0, presentationHint: 'lazy' })?.lazy).toBeUndefined();
  });

  it('does not evaluate the path of a lazy variable, but still draws it untracked', async () => {
    const evaluated: string[] = [];
    const client = fakeClient({
      stackFrames: [{ id: 1, name: 'main', line: 3, source: { path: 'C:/app/main.js' } }],
      scopes: { 1: [{ name: 'Local', variablesReference: 10 }] },
      variables: {
        10: [
          v('plain', 'Object', 'Object', 11, 'plain'),
          { ...v('viaGetter', '(...)', 'Object', 12, 'obj.viaGetter'), presentationHint: { lazy: true } },
        ],
        11: [v('x', '1', 'number')],
        12: [v('y', '2', 'number')],
      },
      evaluate: (expression) => {
        evaluated.push(expression);
        return '1';
      },
    });
    const snap = await captureSnapshot(client, opts);
    expect(evaluated.some((e) => e.includes('obj.viaGetter'))).toBe(false);
    expect(evaluated.some((e) => e.includes('(plain)'))).toBe(true);
    const local = snap.frames[0]?.locals.find((l) => l.name === 'viaGetter');
    expect(local?.to?.startsWith('ref:')).toBe(true);
  });
});

describe('debugpy pseudo-rows are hidden', () => {
  it('hides len() and (return) values', () => {
    expect(isHiddenVariable({ name: 'len()', value: '3', variablesReference: 0 })).toBe(true);
    expect(isHiddenVariable({ name: '(return) build', value: 'Node', variablesReference: 5 })).toBe(true);
    expect(isHiddenVariable({ name: 'length', value: '3', variablesReference: 0 })).toBe(false);
  });
});
