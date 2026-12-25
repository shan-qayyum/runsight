import { describe, expect, it } from 'vitest';
import { layoutSnapshot } from '../core/layout';
import type { Field, ObjNode, Snapshot } from '../core/types';
import {
  aliasCounts, arrowPath, fitScale, formatValue, gapLabel, objectLabels, parseZoom, stepLabel, stepZoom,
  displayFieldName, stopLine, tidyValue, truncationNote, wirePlan,
} from './model';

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

describe('tidyValue', () => {
  it('shortens a Python default repr to the class name', () => {
    expect(tidyValue('<__main__.Customer object at 0x000002D3A1B2C3D0>')).toBe('<Customer>');
    expect(tidyValue('<shop.models.Order object at 0x7f3a>')).toBe('<Order>');
    expect(tidyValue('<Node object at 0x2>')).toBe('<Node>');
  });
  it('shortens every repr inside a container', () => {
    expect(tidyValue('[<__main__.Order object at 0x01>, <__main__.Order object at 0x02>]')).toBe('[<Order>, <Order>]');
    expect(tidyValue("{1: <__main__.Customer object at 0xA>}")).toBe('{1: <Customer>}');
  });
  it('shortens a repr the capture cut off at the end', () => {
    expect(tidyValue('[<__main__.Order object at 0x01>, <__main__.Order object at 0x0…')).toBe('[<Order>, <Order…');
    expect(tidyValue('[<__main__.Order object at 0x01>, <__main__.Ord…')).toBe('[<Order>, <__main__.Ord…');
  });
  it('shortens functions, lambdas, generators and coroutines to kind and name', () => {
    expect(tidyValue('<function <lambda> at 0x000001F2>')).toBe('<function <lambda>>');
    expect(tidyValue('<function make_counter.<locals>.bump at 0x1A>')).toBe('<function bump>');
    expect(tidyValue('[<function <lambda> at 0x1>, <function <lambda> at 0x2>]')).toBe('[<function <lambda>>, <function <lambda>>]');
    expect(tidyValue('<generator object evens at 0x0000024B>')).toBe('<generator evens>');
    expect(tidyValue('<coroutine object load at 0x3>')).toBe('<coroutine load>');
  });
  it('leaves everything else alone', () => {
    for (const t of ["'customer-0'", '42', 'Customer {cid: 0}', '<built-in function len>', 'an object at 0x1', "<bound method Account.withdraw of Account('ana', 70)>"]) {
      expect(tidyValue(t)).toBe(t);
    }
  });
});

describe('displayFieldName', () => {
  it('shows Python set members as bullets instead of their internal numbers', () => {
    expect(displayFieldName('set', '140705696594032')).toBe('•');
    expect(displayFieldName('frozenset', '-12')).toBe('•');
  });
  it('keeps every other name', () => {
    expect(displayFieldName('set', 'len')).toBe('len');
    expect(displayFieldName('dict', '140705696594032')).toBe('140705696594032');
    expect(displayFieldName('list', '0')).toBe('0');
    expect(displayFieldName('Set', '0')).toBe('0');
  });
});

describe('stopLine', () => {
  const stopped = (stop: Snapshot['stop']): Snapshot => ({ ...snap([]), ...(stop ? { stop } : {}) });
  it('says what went wrong, on one line', () => {
    expect(stopLine(stopped({ reason: 'exception', error: 'ZeroDivisionError: division by zero' })))
      .toBe('Stopped on an error: ZeroDivisionError: division by zero');
    expect(stopLine(stopped({ reason: 'exception', error: 'RangeError: boom\n  second line' })))
      .toBe('Stopped on an error: RangeError: boom second line');
  });
  it('is absent without an error', () => {
    expect(stopLine(stopped(undefined))).toBeNull();
    expect(stopLine(stopped({ reason: 'breakpoint' }))).toBeNull();
    expect(stopLine(stopped({ reason: 'exception' }))).toBeNull();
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

function obj(key: string, type: string, fields: Field[] = []): ObjNode {
  return { key, type, summary: '', fields, truncated: false, stable: true };
}

function sharing(frameCount: number): Snapshot {
  const frames = Array.from({ length: frameCount }, (_, i) => ({
    index: i, name: 'depth', line: 1, locals: [{ name: 'n', value: `${i}` }, { name: 'trail', to: 'id:1' }],
  }));
  return { ...snap(frames), objects: { 'id:1': obj('id:1', 'list') } };
}

describe('objectLabels', () => {
  it('numbers drawn objects in layout order', () => {
    const s = {
      ...snap([{ index: 0, name: 'f', line: 1, locals: [{ name: 'a', to: 'id:2' }, { name: 'b', to: 'id:1' }] }]),
      objects: {
        'id:1': obj('id:1', 'list'),
        'id:2': obj('id:2', 'dict', [{ name: 'k', to: 'id:3' }]),
        'id:3': obj('id:3', 'list'),
        'id:9': obj('id:9', 'set'),
      },
    };
    expect(objectLabels(s, layoutSnapshot(s))).toEqual({ 'id:2': 'dict #1', 'id:1': 'list #2', 'id:3': 'list #3' });
  });
  it('is empty without objects', () => {
    expect(objectLabels(snap([]), layoutSnapshot(snap([])))).toEqual({});
  });
});

describe('wirePlan', () => {
  it('draws one arrow and seven chips when 8 frames share one list', () => {
    const s = sharing(8);
    const plan = wirePlan(s, layoutSnapshot(s));
    expect(plan.arrows).toEqual([{ from: 'frame:7', row: 1, to: 'id:1' }]);
    const chips = Object.entries(plan.chips);
    expect(chips).toHaveLength(7);
    expect(plan.chips['frame:7']).toBeUndefined();
    for (const [, rows] of chips) expect(rows).toEqual({ 1: '→ list #1' });
  });
  it('keeps both arrows when only 2 rows share an object', () => {
    const s = sharing(2);
    const plan = wirePlan(s, layoutSnapshot(s));
    expect(plan.arrows).toHaveLength(2);
    expect(plan.chips).toEqual({});
  });
  it('counts rows, not frames, and keeps the first row of the innermost frame', () => {
    const s = {
      ...snap([{ index: 0, name: 'f', line: 1, locals: [{ name: 'a', to: 'id:1' }, { name: 'b', to: 'id:1' }, { name: 'c', to: 'id:1' }] }]),
      objects: { 'id:1': obj('id:1', 'list') },
    };
    const plan = wirePlan(s, layoutSnapshot(s));
    expect(plan.arrows).toEqual([{ from: 'frame:0', row: 0, to: 'id:1' }]);
    expect(plan.chips).toEqual({ 'frame:0': { 1: '→ list #1', 2: '→ list #1' } });
  });
  it('leaves object fields unaffected', () => {
    const base = sharing(3);
    const s = {
      ...base,
      objects: {
        'id:1': obj('id:1', 'list', [{ name: '0', to: 'id:2' }, { name: '1', to: 'id:2' }, { name: '2', to: 'id:2' }]),
        'id:2': obj('id:2', 'dict', [{ name: 'back', to: 'id:1' }]),
      },
    };
    const plan = wirePlan(s, layoutSnapshot(s));
    expect(plan.arrows.filter((a) => a.from === 'id:1')).toHaveLength(3);
    expect(plan.arrows.filter((a) => a.from === 'id:2')).toEqual([{ from: 'id:2', row: 0, to: 'id:1' }]);
    expect(Object.keys(plan.chips)).toHaveLength(2);
  });
  it('ignores references to objects that are not drawn', () => {
    const s = snap([{ index: 0, name: 'f', line: 1, locals: [{ name: 'a', to: 'id:404' }] }]);
    expect(wirePlan(s, layoutSnapshot(s))).toEqual({ arrows: [], chips: {} });
  });
});

describe('fitScale', () => {
  it('shrinks to the panel width', () => expect(fitScale(600, 800)).toBe(0.75));
  it('never goes above 100%', () => expect(fitScale(900, 500)).toBe(1));
  it('never goes below 55%', () => expect(fitScale(300, 1176)).toBe(0.55));
  it('rounds down so the result never overflows', () => {
    expect(fitScale(585, 716) * 716).toBeLessThanOrEqual(585);
  });
  it('is 100% when a size is unknown', () => {
    expect(fitScale(0, 716)).toBe(1);
    expect(fitScale(600, 0)).toBe(1);
  });
});

describe('stepZoom', () => {
  it('steps by 10%', () => {
    expect(stepZoom(0.75, 1)).toBe(0.85);
    expect(stepZoom(0.75, -1)).toBe(0.65);
  });
  it('stays within 55-100%', () => {
    expect(stepZoom(0.95, 1)).toBe(1);
    expect(stepZoom(0.6, -1)).toBe(0.55);
  });
});

describe('parseZoom', () => {
  it('restores a stored choice', () => {
    expect(parseZoom({ zoom: 1 })).toBe(1);
    expect(parseZoom({ zoom: 'fit' })).toBe('fit');
    expect(parseZoom({ zoom: 0.7 })).toBe(0.7);
  });
  it('falls back to Fit for anything else and clamps numbers', () => {
    for (const bad of [undefined, null, 3, {}, { zoom: 'big' }, { zoom: Number.NaN }]) expect(parseZoom(bad)).toBe('fit');
    expect(parseZoom({ zoom: 7 })).toBe(1);
    expect(parseZoom({ zoom: 0.1 })).toBe(0.55);
  });
});
