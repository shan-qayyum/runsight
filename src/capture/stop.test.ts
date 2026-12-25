import { describe, expect, it } from 'vitest';
import { CaptureCancelled } from './capture';
import type { DapClient } from './dap';
import { describeStop } from './stop';

const answering = (body: unknown): DapClient & { asked: unknown[] } => {
  const asked: unknown[] = [];
  return {
    asked,
    async request(command, args) {
      asked.push([command, args]);
      if (body instanceof Error) throw body;
      return body;
    },
  };
};

const signal = { cancelled: false };
const crash = { threadId: 7, reason: 'exception', text: 'ZeroDivisionError' };

describe('describeStop', () => {
  it('asks nothing at a breakpoint and reports only the reason', async () => {
    const client = answering({});
    expect(await describeStop(client, { threadId: 7, reason: 'breakpoint', text: 'x' }, signal)).toEqual({ reason: 'breakpoint' });
    expect(client.asked).toEqual([]);
  });

  it('is undefined when the event gave no reason', async () => {
    expect(await describeStop(answering({}), { threadId: 7 }, signal)).toBeUndefined();
  });

  it('joins the exception id and description (debugpy)', async () => {
    const client = answering({ exceptionId: 'ZeroDivisionError', description: 'division by zero', breakMode: 'unhandled' });
    expect(await describeStop(client, crash, signal)).toEqual({ reason: 'exception', error: 'ZeroDivisionError: division by zero' });
    expect(client.asked).toEqual([['exceptionInfo', { threadId: 7 }]]);
  });

  it('uses whichever exists (js-debug gives only the id)', async () => {
    expect((await describeStop(answering({ exceptionId: 'RangeError: boom' }), crash, signal))?.error).toBe('RangeError: boom');
    expect((await describeStop(answering({ description: 'bad' }), crash, signal))?.error).toBe('bad');
  });

  it('falls back to the event text when the request fails or says nothing, and reports the failure', async () => {
    const logged: unknown[] = [];
    const failed = await describeStop(answering(new Error('unsupported')), crash, signal, (e) => logged.push(e));
    expect(failed).toEqual({ reason: 'exception', error: 'ZeroDivisionError' });
    expect(logged).toHaveLength(1);
    for (const body of [null, 'x', {}, { exceptionId: 5, description: '' }]) {
      expect((await describeStop(answering(body), crash, signal))?.error).toBe('ZeroDivisionError');
    }
    expect(await describeStop(answering({}), { threadId: 7, reason: 'exception' }, signal)).toEqual({ reason: 'exception' });
  });

  it('cuts the error to 200 characters', async () => {
    const error = (await describeStop(answering({ description: 'e'.repeat(500) }), crash, signal))?.error;
    expect(error).toHaveLength(200);
    expect(error?.endsWith('…')).toBe(true);
  });

  it('is cancelled like a capture: before asking, and when cancelled during the request', async () => {
    const client = answering({});
    await expect(describeStop(client, crash, { cancelled: true })).rejects.toBeInstanceOf(CaptureCancelled);
    expect(client.asked).toEqual([]);

    for (const body of [{ exceptionId: 'E' }, new Error('gone')]) {
      const during = { cancelled: false };
      const slow: DapClient = {
        async request() {
          during.cancelled = true;
          if (body instanceof Error) throw body;
          return body;
        },
      };
      await expect(describeStop(slow, crash, during)).rejects.toBeInstanceOf(CaptureCancelled);
    }
  });
});
