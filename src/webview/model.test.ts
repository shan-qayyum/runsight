import { describe, expect, it } from 'vitest';
import type { Snapshot } from '../core/types';
import { aliasCounts, arrowPath, formatValue, gapLabel, stepLabel, truncationNote } from './model';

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

describe('gapLabel', () => {
  it('names the hidden calls', () => {
    expect(gapLabel({ afterIndex: 1, count: 33, names: ['depth'] })).toBe('… 33 more calls of depth()');
    expect(gapLabel({ afterIndex: 1, count: 5, names: ['a', 'b'] })).toBe('… 5 more calls of a(), b()');
  });
  it('says + others when the names were capped at 3', () => {
    expect(gapLabel({ afterIndex: 0, count: 9, names: ['a', 'b', 'c'] })).toBe('… 9 more calls of a(), b(), c() + others');
  });
  it('handles one call and no names', () => {
    expect(gapLabel({ afterIndex: 0, count: 1, names: ['f'] })).toBe('… 1 more call of f()');
    expect(gapLabel({ afterIndex: 0, count: 4, names: [] })).toBe('… 4 more calls');
  });
});

describe('truncationNote', () => {
  const field = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `${i}`, value: '0' }));
  const node = (key: string, extra: object = {}) => ({ key, type: 'list', summary: '', fields: field(12), truncated: false, stable: true, ...extra });
  it('is empty when nothing was cut', () => {
    expect(truncationNote(snap([]))).toBe('');
  });
  it('names hidden frames and capped lists', () => {
    const s = {
      ...snap([{ index: 0, name: 'd', line: 1, locals: [] }, { index: 1, name: 'm', line: 1, locals: [] }]),
      hiddenFrames: { afterIndex: 0, count: 39, names: ['d'] },
      objects: { 'id:1': node('id:1', { totalFields: 60 }) },
      stats: { ms: 0, requests: 0, truncated: true, probes: 0, probeHits: 0 },
    };
    expect(truncationNote(s)).toBe('Showing 2 of 41 calls; some lists are cut to 12 items.');
  });
  it('mentions only the frame cut', () => {
    const s = { ...snap([{ index: 0, name: 'd', line: 1, locals: [] }]), hiddenFrames: { afterIndex: 0, count: 4, names: [] }, stats: { ms: 0, requests: 0, truncated: true, probes: 0, probeHits: 0 } };
    expect(truncationNote(s)).toBe('Showing 1 of 5 calls.');
  });
  it('mentions only cut lists, using the largest field count', () => {
    const s = { ...snap([]), objects: { 'id:1': node('id:1', { totalFields: 60 }) }, stats: { ms: 0, requests: 0, truncated: true, probes: 0, probeHits: 0 } };
    expect(truncationNote(s)).toBe('Some lists are cut to 12 items.');
  });
  it('mentions deeper objects that were cut', () => {
    const s = { ...snap([]), objects: { 'id:1': node('id:1', { truncated: true, fields: field(3) }) }, stats: { ms: 0, requests: 0, truncated: true, probes: 0, probeHits: 0 } };
    expect(truncationNote(s)).toBe('Some objects are shown only in part.');
  });
  it('falls back to a generic sentence when only a budget was hit', () => {
    const s = { ...snap([]), stats: { ms: 0, requests: 0, truncated: true, probes: 0, probeHits: 0 } };
    expect(truncationNote(s)).toBe('Some of your program is not shown (the capture hit its limits).');
  });
});
