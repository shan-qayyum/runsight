import { describe, expect, it } from 'vitest';
import {
  asScope,
  asStackFrame,
  asVariable,
  parseEvaluateResult,
  parseScopes,
  parseStackFrames,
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
