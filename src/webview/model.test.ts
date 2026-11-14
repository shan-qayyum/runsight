import { describe, expect, it } from 'vitest';
import type { Snapshot } from '../core/types';
import { aliasCounts, arrowPath, formatValue, stepLabel } from './model';

function snap(frames: Snapshot['frames']): Snapshot {
  return {
    seq: 0, at: 0, sessionType: 'debugpy', threadId: 1, frames, objects: {},
    stats: { ms: 0, requests: 0, truncated: false, probes: 0, probeHits: 0 },
  };
}

describe('aliasCounts', () => {
  it('counts frame locals that point at the same object across frames', () => {
    const s = snap([
      { index: 0, name: 'f', line: 1, locals: [{ name: 'a', to: 'id:1' }, { name: 'n', value: '3' }] },
      { index: 1, name: '<module>', line: 2, locals: [{ name: 'x', to: 'id:1' }, { name: 'y', to: 'id:2' }, { name: 'z', to: 'id:1' }] },
    ]);
    expect(aliasCounts(s)).toEqual({ 'id:1': 3, 'id:2': 1 });
  });
  it('is empty without references', () => {
    expect(aliasCounts(snap([]))).toEqual({});
  });
});

describe('arrowPath', () => {
  it('curves straight across when the target is to the right', () => {
    expect(arrowPath(0, 0, 100, 40)).toBe('M0,0 C50,0 50,40 100,40');
  });
  it('loops out to the right when the target is to the left', () => {
    const p = arrowPath(200, 10, 100, 90);
    expect(p).toBe('M200,10 C240,10 140,90 100,90');
    const m = /C(\S+),\S+ (\S+),/.exec(p);
    expect(Number(m?.[1])).toBeGreaterThan(200);
  });
  it('loops for a same-x target too', () => {
    expect(arrowPath(50, 0, 50, 200)).toBe('M50,0 C150,0 150,200 50,200');
  });
});

describe('stepLabel', () => {
  it('is 1-based', () => expect(stepLabel(0, 10)).toBe('Step 1 of 10'));
  it('handles last and out-of-range', () => {
    expect(stepLabel(9, 10)).toBe('Step 10 of 10');
    expect(stepLabel(99, 10)).toBe('Step 10 of 10');
  });
  it('handles empty', () => expect(stepLabel(-1, 0)).toBe('No steps yet'));
});

describe('formatValue', () => {
  it('keeps short text', () => expect(formatValue('abc', 5)).toBe('abc'));
  it('cuts with an ellipsis', () => expect(formatValue('abcdefgh', 5)).toBe('abcd…'));
  it('handles tiny max', () => {
    expect(formatValue('abc', 1)).toBe('…');
    expect(formatValue('abc', 0)).toBe('');
  });
});
