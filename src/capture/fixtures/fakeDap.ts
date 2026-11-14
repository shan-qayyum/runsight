import type { DapClient } from '../dap';

export interface FakeSession {
  stackFrames: unknown;
  scopes: Record<number, unknown>;
  variables: Record<number, unknown>;
  /** Called for `evaluate`; return the result text or throw. */
  evaluate?: (expression: string, frameId: number) => string;
}

export interface Call {
  command: string;
  args: Record<string, unknown>;
}

export interface FakeClient extends DapClient {
  calls: Call[];
}

export function fakeClient(s: FakeSession, hooks?: { onRequest?: (n: number) => void }): FakeClient {
  const calls: Call[] = [];
  return {
    calls,
    async request(command, args) {
      calls.push({ command, args });
      hooks?.onRequest?.(calls.length);
      switch (command) {
        case 'stackTrace':
          if (s.stackFrames instanceof Error) throw s.stackFrames;
          return { stackFrames: s.stackFrames, totalFrames: 99 };
        case 'scopes': {
          const r = s.scopes[args.frameId as number];
          if (r instanceof Error) throw r;
          return r === undefined ? { scopes: [] } : { scopes: r };
        }
        case 'variables': {
          const r = s.variables[args.variablesReference as number];
          if (r instanceof Error) throw r;
          if (r === undefined) throw new Error('unknown variablesReference');
          return Array.isArray(r) ? { variables: r } : r;
        }
        case 'evaluate': {
          if (!s.evaluate) throw new Error('evaluate not supported');
          return { result: s.evaluate(String(args.expression), args.frameId as number) };
        }
        default:
          throw new Error(`unexpected ${command}`);
      }
    },
  };
}

export function v(
  name: string,
  value: string,
  type: string,
  variablesReference = 0,
  evaluateName?: string,
): Record<string, unknown> {
  const out: Record<string, unknown> = { name, value, type, variablesReference };
  if (evaluateName !== undefined) out.evaluateName = evaluateName;
  return out;
}
