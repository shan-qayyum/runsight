import type { Snapshot } from '../core/types';
import { CaptureCancelled } from './capture';
import type { DapClient } from './dap';

const ERROR_TEXT_MAX = 200;

/** What the DAP `stopped` event said. */
export interface StoppedInfo {
  threadId: number;
  reason?: string;
  text?: string;
}

const textOf = (x: unknown): string => (typeof x === 'string' ? x : '');

/**
 * The snapshot's `stop` field. At an exception the adapter is asked what was thrown; when it cannot
 * say, the event's own text is used, so a failing request never costs the picture.
 */
export async function describeStop(
  client: DapClient,
  stopped: StoppedInfo,
  signal: { cancelled: boolean },
  onError: (e: unknown) => void = () => {},
): Promise<Snapshot['stop']> {
  const { reason } = stopped;
  if (reason === undefined) return undefined;
  if (reason !== 'exception') return { reason };
  if (signal.cancelled) throw new CaptureCancelled();

  let body: unknown;
  try {
    body = await client.request('exceptionInfo', { threadId: stopped.threadId });
  } catch (e) {
    onError(e);
  }
  if (signal.cancelled) throw new CaptureCancelled();

  const info = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  const parts = [textOf(info['exceptionId']), textOf(info['description'])].filter((p) => p !== '');
  const error = parts.join(': ') || textOf(stopped.text);
  if (error === '') return { reason };
  return { reason, error: error.length > ERROR_TEXT_MAX ? error.slice(0, ERROR_TEXT_MAX - 1) + '…' : error };
}
