import { describe, expect, it } from 'vitest';
import {
  asScope,
  asStackFrame,
  asVariable,
  parseEvaluateResult,
  parseScopes,
  parseStackFrames,
  parseTotalFrames,
  parseVariables,
} from './dap';

describe('dap guards', () => {
  it('reads a well-formed stack frame', () => {
    expect(
      asStackFrame({ id: 3, name: 'f', line: 9, source: { name: 'a.py', path: '/a.py' }, presentationHint: 'subtle' }),
    ).toEqual({ id: 3, name: 'f', line: 9, source: { name: 'a.py', path: '/a.py' }, presentationHint: 'subtle' });
  });

  it('rejects frames without a numeric id and non-objects', () => {
    expect(asStackFrame(null)).toBeNull();
    expect(asStackFrame(7)).toBeNull();
    expect(asStackFrame([])).toBeNull();
    expect(asStackFrame({ id: '1', name: 'f' })).toBeNull();
  });

  it('defaults bad frame fields instead of throwing', () => {
    expect(asStackFrame({ id: 1, name: 5, line: 'x', source: 'nope' })).toEqual({ id: 1, name: '', line: 0 });
  });

  it('parseStackFrames skips malformed items and reports a missing array as null', () => {
    expect(parseStackFrames({ stackFrames: [null, { id: 1, name: 'a', line: 1 }, 'x'] })).toHaveLength(1);
    expect(parseStackFrames({})).toBeNull();
    expect(parseStackFrames(undefined)).toBeNull();
    expect(parseStackFrames({ stackFrames: 'x' })).toBeNull();
  });

  it('parses scopes and variables defensively', () => {
    expect(asScope({ name: 'Locals', variablesReference: 4, expensive: false })).toEqual({
      name: 'Locals',
      variablesReference: 4,
      expensive: false,
    });
    expect(asScope({ variablesReference: 4 })).toBeNull();
    expect(parseScopes({ scopes: 'bad' })).toEqual([]);
    expect(parseScopes(null)).toEqual([]);
    expect(asVariable({ name: 'x', value: 1, variablesReference: -5 })).toEqual({
      name: 'x',
      value: '',
      variablesReference: 0,
    });
    expect(asVariable({ value: 'x' })).toBeNull();
    expect(parseVariables({ variables: [null, 3, { name: 'ok', value: 'v', type: 'int', variablesReference: 2 }] })).toEqual([
      { name: 'ok', value: 'v', type: 'int', variablesReference: 2 },
    ]);
    expect(parseVariables({})).toEqual([]);
  });

  it('parseEvaluateResult needs a string result', () => {
    expect(parseEvaluateResult({ result: '12' })).toBe('12');
    expect(parseEvaluateResult({ result: 12 })).toBeNull();
    expect(parseEvaluateResult(undefined)).toBeNull();
  });
});

describe('phase 2 guards', () => {
  it('reads indexedVariables / namedVariables only when they are non-negative finite numbers', () => {
    expect(asVariable({ name: 'l', value: '[]', variablesReference: 3, indexedVariables: 60, namedVariables: 2 })).toMatchObject({
      indexedVariables: 60,
      namedVariables: 2,
    });
    const bad = asVariable({ name: 'l', value: '', variablesReference: 3, indexedVariables: -1, namedVariables: 'x' });
    expect(bad?.indexedVariables).toBeUndefined();
    expect(bad?.namedVariables).toBeUndefined();
    expect(asVariable({ name: 'l', value: '', indexedVariables: Infinity })?.indexedVariables).toBeUndefined();
  });

  it('parseTotalFrames accepts only a finite non-negative number', () => {
    expect(parseTotalFrames({ stackFrames: [], totalFrames: 41 })).toBe(41);
    expect(parseTotalFrames({ totalFrames: 41.9 })).toBe(41);
    expect(parseTotalFrames({ totalFrames: '41' })).toBeNull();
    expect(parseTotalFrames({ totalFrames: -2 })).toBeNull();
    expect(parseTotalFrames({ totalFrames: NaN })).toBeNull();
    expect(parseTotalFrames({})).toBeNull();
    expect(parseTotalFrames(null)).toBeNull();
    expect(parseTotalFrames({ totalFrames: 1e12 })).toBe(1_000_000);
  });
});
