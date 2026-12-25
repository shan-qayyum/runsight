import { randomBytes } from 'node:crypto';
import * as vscode from 'vscode';
import { CaptureCancelled, CaptureError, captureSnapshot } from '../capture/capture';
import type { DapClient } from '../capture/dap';
import { describeStop } from '../capture/stop';
import type { StoppedInfo } from '../capture/stop';
import { diffSnapshots } from '../core/diff';
import { current, emptyHistory, goTo, previousOfCursor, pushSnapshot, step, toLive } from '../core/history';
import type { History } from '../core/history';
import { layoutSnapshot } from '../core/layout';
import type { Snapshot, ToWebview } from '../core/types';
import { webviewHtml } from '../webview/html';
import { drawFile, PendingStart, singleStart } from './start';

export interface HistorySummary {
  sessionId: string;
  count: number;
  cursor: number;
  ended: boolean;
}

export interface RunsightApi {
  histories(): HistorySummary[];
  /** History of the session the panel is showing, or null. */
  history(): History | null;
  lastSnapshot(): Snapshot | null;
  panelVisible(): boolean;
  /** The status line last sent to the panel, or '' while it shows a picture. */
  statusMessage(): string;
  /** Resolves when no capture is in flight. */
  idle(): Promise<void>;
}

const MIN_OBJECTS = 10;
const MAX_OBJECTS = 500;

function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

export class Controller implements vscode.Disposable {
  private readonly histories = new Map<string, History>();
  private readonly seqs = new Map<string, number>();
  private readonly ended = new Set<string>();
  private readonly opened = new Set<string>();
  private readonly inflight = new Map<string, { cancelled: boolean }>();
  private readonly running = new Set<Promise<void>>();
  private readonly disposables: vscode.Disposable[] = [];
  private readonly output = vscode.window.createOutputChannel('Runsight');

  private panel: vscode.WebviewPanel | undefined;
  private ready = false;
  private activeId: string | null = null;
  private readonly starting = new PendingStart();
  private last: Snapshot | null = null;
  private latest: ToWebview = {
    type: 'status',
    state: 'no-session',
    message: 'Start debugging and pause the program to see it here.',
  };

  constructor(private readonly extensionUri: vscode.Uri) {
    this.disposables.push(
      this.output,
      vscode.debug.registerDebugAdapterTrackerFactory('*', {
        createDebugAdapterTracker: (session) => this.tracker(session),
      }),
      vscode.debug.onDidStartDebugSession(() => this.onStart()),
      vscode.debug.onDidTerminateDebugSession((s) => this.onEnd(s)),
      // The promise is returned so a failure reaches the user as a command error.
      vscode.commands.registerCommand(
        'runsight.drawFile',
        singleStart(
          () => this.starting.pending,
          () => this.drawFile(),
          () =>
            void vscode.window.showInformationMessage(
              'Runsight is still starting the last program. Wait for it to pause, or stop it.',
            ),
        ),
      ),
      vscode.commands.registerCommand('runsight.open', () => this.safe(() => this.openPanel(false))),
      vscode.commands.registerCommand('runsight.back', () => this.safe(() => this.move((h) => step(h, -1)))),
      vscode.commands.registerCommand('runsight.forward', () => this.safe(() => this.move((h) => step(h, 1)))),
      vscode.commands.registerCommand('runsight.live', () => this.safe(() => this.move(toLive))),
    );
  }

  api(): RunsightApi {
    return {
      histories: () =>
        [...this.histories].map(([sessionId, h]) => ({
          sessionId,
          count: h.items.length,
          cursor: h.cursor,
          ended: this.ended.has(sessionId),
        })),
      history: () => (this.activeId ? (this.histories.get(this.activeId) ?? null) : null),
      lastSnapshot: () => this.last,
      panelVisible: () => this.panel !== undefined && this.panel.visible,
      statusMessage: () => (this.latest.type === 'status' ? this.latest.message : ''),
      idle: async () => {
        while (this.running.size > 0) await Promise.allSettled([...this.running]);
      },
    };
  }

  dispose(): void {
    for (const c of this.inflight.values()) c.cancelled = true;
    this.panel?.dispose();
    for (const d of this.disposables) d.dispose();
  }

  private drawFile(): Promise<void> {
    return drawFile(vscode, {
      starting: (mark) => {
        this.starting.begin(mark);
        this.setStatus('capturing', 'Starting your program…');
        this.openPanel(true);
      },
      failed: () => {
        this.starting.cancel();
        // Another session may still be paused with its picture: show that again.
        if (!this.postShow()) this.setStatus('no-session', 'Pause the debugger to see your program.');
      },
      log: (message) => this.output.appendLine(message),
      keep: (disposable) => this.disposables.push(disposable),
    });
  }

  // ---- debug session events -------------------------------------------------

  private tracker(session: vscode.DebugSession): vscode.DebugAdapterTracker {
    return {
      onDidSendMessage: (m: unknown) => {
        try {
          if (!isRecord(m) || m['type'] !== 'event') return;
          if (m['event'] === 'stopped') {
            const body = m['body'];
            const info = isRecord(body) ? body : {};
            const tid = info['threadId'];
            const reason = info['reason'];
            const text = info['text'];
            this.onStopped(session, {
              threadId: typeof tid === 'number' ? tid : 1,
              ...(typeof reason === 'string' ? { reason } : {}),
              ...(typeof text === 'string' ? { text } : {}),
            });
          } else if (m['event'] === 'continued') {
            this.cancel(session.id);
            this.setStatus('running', 'Your program is running. Pause or hit a breakpoint to see it.');
          }
        } catch (e) {
          this.log(e);
        }
      },
    };
  }

  private onStart(): void {
    try {
      // A new session replaces the browsable history of sessions that already ended.
      for (const id of this.ended) {
        this.histories.delete(id);
        this.seqs.delete(id);
        this.opened.delete(id);
      }
      if (this.ended.size > 0) this.last = null;
      this.ended.clear();
      if (this.activeId !== null && !this.histories.has(this.activeId)) {
        this.activeId = null;
        if (!this.starting.pending) this.setStatus('no-session', 'Pause the debugger to see your program.');
      }
    } catch (e) {
      this.log(e);
    }
  }

  private onEnd(session: vscode.DebugSession): void {
    try {
      this.cancel(session.id);
      if (this.histories.has(session.id)) this.ended.add(session.id);
      if (this.activeId === session.id) {
        this.setStatus('ended', 'The program has finished. Use Back to look at earlier steps.');
      }
      if (this.starting.ended(session)) {
        this.setStatus('ended', 'The program finished without pausing, so there is nothing to draw.');
      }
    } catch (e) {
      this.log(e);
    }
  }

  private cancel(sessionId: string): void {
    const c = this.inflight.get(sessionId);
    if (c) c.cancelled = true;
  }

  // ---- capture --------------------------------------------------------------

  private onStopped(session: vscode.DebugSession, stopped: StoppedInfo): void {
    this.cancel(session.id);
    // It paused, whatever becomes of reading it.
    this.starting.stopped(session);
    const signal = { cancelled: false };
    this.inflight.set(session.id, signal);
    this.activeId = session.id;
    this.setStatus('capturing', 'Reading your program…');

    const job: Promise<void> = this.capture(session, stopped, signal)
      .catch((e: unknown) => this.log(e))
      .finally(() => {
        this.running.delete(job);
        if (this.inflight.get(session.id) === signal) this.inflight.delete(session.id);
      });
    this.running.add(job);
  }

  private async capture(
    session: vscode.DebugSession,
    stopped: StoppedInfo,
    signal: { cancelled: boolean },
  ): Promise<void> {
    const cfg = vscode.workspace.getConfiguration('runsight');
    const probe = cfg.get<boolean>('identityProbe', true);
    const rawMax = cfg.get<number>('maxObjects', 150);
    const maxObjects = Math.min(
      MAX_OBJECTS,
      Math.max(MIN_OBJECTS, Number.isFinite(rawMax) ? Math.floor(rawMax) : 150),
    );
    const seq = this.seqs.get(session.id) ?? 0;
    const client: DapClient = { request: (cmd, args) => session.customRequest(cmd, args) as Promise<unknown> };
    let snapshot: Snapshot;
    try {
      snapshot = await captureSnapshot(client, {
        sessionType: session.type,
        threadId: stopped.threadId,
        seq,
        now: () => Date.now(),
        identityProbe: probe,
        limits: { maxObjects },
        signal,
      });
      const stop = await describeStop(client, stopped, signal, (e) => this.log(e));
      if (stop !== undefined) snapshot = { ...snapshot, stop };
    } catch (e) {
      if (e instanceof CaptureCancelled || signal.cancelled) return;
      if (e instanceof CaptureError) {
        this.log(e);
        this.setStatus('error', 'Runsight could not read the program at this pause. Step again to retry.');
        return;
      }
      throw e;
    }
    if (signal.cancelled) return;
    this.seqs.set(session.id, seq + 1);
    const hist = pushSnapshot(this.histories.get(session.id) ?? emptyHistory(), snapshot);
    this.histories.set(session.id, hist);
    this.last = snapshot;
    this.activeId = session.id;
    if (!this.opened.has(session.id)) {
      this.opened.add(session.id);
      if (cfg.get<boolean>('openOnPause', true)) this.openPanel(true);
    }
    this.postShow();
  }

  // ---- history cursor -------------------------------------------------------

  private move(fn: (h: History) => History): void {
    if (this.activeId === null) return;
    const h = this.histories.get(this.activeId);
    if (!h || h.items.length === 0) return;
    this.histories.set(this.activeId, fn(h));
    this.postShow();
  }

  /** Send the picture at the history cursor. False when there is none to show. */
  private postShow(): boolean {
    if (this.activeId === null) return false;
    const h = this.histories.get(this.activeId);
    const snap = h ? current(h) : null;
    if (!h || !snap) return false;
    this.send({
      type: 'show',
      snapshot: snap,
      diff: diffSnapshots(previousOfCursor(h), snap),
      layout: layoutSnapshot(snap),
      index: h.cursor,
      total: h.items.length,
    });
    return true;
  }

  private setStatus(state: 'no-session' | 'running' | 'capturing' | 'ended' | 'error', message: string): void {
    this.send({ type: 'status', state, message });
  }

  // ---- panel ----------------------------------------------------------------

  private send(msg: ToWebview): void {
    this.latest = msg;
    if (this.panel && this.ready) {
      void this.panel.webview.postMessage(msg).then(undefined, (e: unknown) => this.log(e));
    }
  }

  private openPanel(preserveFocus: boolean): void {
    if (this.panel) {
      this.panel.reveal(vscode.ViewColumn.Beside, preserveFocus);
      return;
    }
    const dist = vscode.Uri.joinPath(this.extensionUri, 'dist');
    const panel = vscode.window.createWebviewPanel(
      'runsight.picture',
      'Runsight',
      { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [dist] },
    );
    this.panel = panel;
    this.ready = false;
    const nonce = randomBytes(16).toString('hex');
    panel.webview.html = webviewHtml({
      scriptUri: panel.webview.asWebviewUri(vscode.Uri.joinPath(dist, 'webview.js')).toString(),
      cspSource: panel.webview.cspSource,
      nonce,
    });
    panel.webview.onDidReceiveMessage((m: unknown) => this.safe(() => this.onWebviewMessage(m)));
    panel.onDidDispose(() => {
      this.panel = undefined;
      this.ready = false;
    });
  }

  private onWebviewMessage(m: unknown): void {
    if (!isRecord(m)) return;
    switch (m['type']) {
      case 'ready':
        this.ready = true;
        this.send(this.latest);
        return;
      case 'goto': {
        const i = m['index'];
        if (typeof i === 'number' && Number.isFinite(i)) this.move((h) => goTo(h, i));
        return;
      }
      case 'reveal': {
        const fi = m['frameIndex'];
        if (typeof fi === 'number') void this.reveal(fi).catch((e: unknown) => this.log(e));
        return;
      }
    }
  }

  private async reveal(frameIndex: number): Promise<void> {
    if (!Number.isInteger(frameIndex) || this.activeId === null) return;
    const h = this.histories.get(this.activeId);
    const snap = h ? current(h) : null;
    const frame = snap?.frames[frameIndex];
    if (!frame || !frame.sourcePath) return;
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(frame.sourcePath));
    const line = Math.max(0, Math.floor(frame.line) - 1);
    const pos = new vscode.Position(line, 0);
    await vscode.window.showTextDocument(doc, {
      viewColumn: vscode.ViewColumn.One,
      selection: new vscode.Range(pos, pos),
      preserveFocus: false,
    });
  }

  // ---- helpers --------------------------------------------------------------

  private safe(fn: () => void): void {
    try {
      fn();
    } catch (e) {
      this.log(e);
    }
  }

  private log(e: unknown): void {
    const text = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    this.output.appendLine(text);
  }
}
