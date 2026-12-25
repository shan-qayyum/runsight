// "Runsight: Draw This File": one click from an open file to a paused program and its picture.
// `vscode` is passed in (type import only) so the pure parts run under vitest.
import * as path from 'node:path';
import type * as vscode from 'vscode';

export type SupportedLanguage = 'python' | 'javascript';

export interface LaunchInput {
  languageId: SupportedLanguage;
  filePath: string;
  workspaceFolderPath: string | undefined;
  hasBreakpointsInFile: boolean;
}

export interface PanelHooks {
  /** Show the picture panel before the program has paused. */
  starting(): void;
  /** The session never started; undo the waiting state. */
  failed(): void;
  /** Write one line to the Runsight output channel. */
  log(message: string): void;
  /** Dispose this with the extension, if it has not disposed itself before. */
  keep(disposable: vscode.Disposable): void;
}

export interface LineRange {
  start: number;
  end: number;
}

interface SymbolRange {
  start: { line: number };
  end: { line: number };
}

/** The parts of DocumentSymbol and SymbolInformation used here. */
export interface SymbolLike {
  kind: number;
  range?: SymbolRange;
  selectionRange?: SymbolRange;
  location?: { range: SymbolRange };
}

/** Launch configuration field that ties a debug session to one "Draw This File" click. */
export const LAUNCH_MARK = '__runsightLaunch';

const PYTHON_DEBUGGER = 'ms-python.debugpy';

export function isSupportedLanguage(languageId: string): languageId is SupportedLanguage {
  return languageId === 'python' || languageId === 'javascript';
}

export function isSameFile(a: string, b: string, platform: NodeJS.Platform): boolean {
  const norm = (p: string): string => {
    const n = path.normalize(p);
    return platform === 'win32' ? n.toLowerCase() : n;
  };
  return norm(a) === norm(b);
}

export function buildLaunchConfig(input: LaunchInput): vscode.DebugConfiguration {
  const { languageId, filePath, workspaceFolderPath, hasBreakpointsInFile } = input;
  const base = {
    request: 'launch',
    name: `Runsight: ${path.basename(filePath)}`,
    program: filePath,
    cwd: workspaceFolderPath ?? path.dirname(filePath),
    console: 'internalConsole',
    // Without a breakpoint the program would run to the end with nothing to draw.
    stopOnEntry: !hasBreakpointsInFile,
  };
  return languageId === 'python'
    ? { ...base, type: 'debugpy', justMyCode: true }
    : { ...base, type: 'node', skipFiles: ['<node_internals>/**'] };
}

const DECLARATION = /^\s*(export\s+(default\s+)?)?(async\s+)?(class|function)\b/;

/**
 * Line ranges of the class and function declarations among `symbols`. The outline also lists
 * callbacks such as `items.forEach(() => ...)` as functions; those run, so they are left out.
 */
export function declarationRanges(symbols: readonly SymbolLike[], lines: string[], kinds: number[]): LineRange[] {
  const ranges: LineRange[] = [];
  for (const s of symbols) {
    const range = s.range ?? s.location?.range;
    if (!range || !kinds.includes(s.kind)) continue;
    const nameLine = (s.selectionRange ?? range).start.line;
    if (DECLARATION.test(lines[nameLine] ?? '')) ranges.push({ start: range.start.line, end: range.end.line });
  }
  return ranges;
}

/** First line (0-based) holding top-level code outside every declaration, or null. */
export function firstRunnableLine(lines: string[], declarations: LineRange[]): number | null {
  let inComment = false;
  for (let i = 0; i < lines.length; i += 1) {
    if (declarations.some((d) => i >= d.start && i <= d.end)) continue;
    if (i === 0 && lines[0]?.startsWith('#!')) continue;
    let rest = (lines[i] ?? '').trim();
    while (rest !== '') {
      if (inComment) {
        const close = rest.indexOf('*/');
        if (close < 0) break;
        inComment = false;
        rest = rest.slice(close + 2).trim();
      } else if (rest.startsWith('//')) {
        break;
      } else if (rest.startsWith('/*')) {
        inComment = true;
        rest = rest.slice(2);
      } else {
        return i;
      }
    }
  }
  return null;
}

/**
 * Add a breakpoint that removes itself at the first pause of the launch marked `mark`, or when
 * that launch ends. Disposing removes it too.
 */
export function addTemporaryBreakpoint(
  vs: typeof vscode,
  uri: vscode.Uri,
  line: number,
  mark: string,
): vscode.Disposable {
  const breakpoint = new vs.SourceBreakpoint(new vs.Location(uri, new vs.Position(line, 0)));
  const listeners: vscode.Disposable[] = [];
  let removed = false;
  const dispose = (): void => {
    if (removed) return;
    removed = true;
    vs.debug.removeBreakpoints([breakpoint]);
    for (const l of listeners) l.dispose();
  };
  // js-debug pauses in a child session, so the mark is looked for up the parent chain.
  const isOurs = (session: vscode.DebugSession | undefined): boolean =>
    session !== undefined && (session.configuration[LAUNCH_MARK] === mark || isOurs(session.parentSession));
  listeners.push(
    vs.debug.onDidChangeActiveStackItem((item) => {
      // A focused thread is not a pause; only a stack frame is.
      if (item instanceof vs.DebugStackFrame && isOurs(item.session)) dispose();
    }),
    vs.debug.onDidTerminateDebugSession((session) => {
      if (isOurs(session)) dispose();
    }),
  );
  vs.debug.addBreakpoints([breakpoint]);
  return { dispose };
}

/** Ask until the answer is not undefined, at most `attempts` times. */
export async function retryWhileUndefined<T>(
  ask: () => PromiseLike<T | undefined>,
  attempts: number,
  wait: () => Promise<void>,
): Promise<T | undefined> {
  for (let i = 1; ; i += 1) {
    const answer = await ask();
    if (answer !== undefined || i >= attempts) return answer;
    await wait();
  }
}

// VS Code answers undefined until its JavaScript outline provider has loaded, which in a new
// window is after the first click. Together these allow it about ten seconds.
const OUTLINE_ATTEMPTS = 50;
const OUTLINE_WAIT_MS = 200;

/** The first top-level statement of a JavaScript document, or why it could not be found. */
async function entryLine(vs: typeof vscode, doc: vscode.TextDocument): Promise<number | string> {
  const ask = (): PromiseLike<SymbolLike[] | string | undefined> =>
    vs.commands.executeCommand<SymbolLike[] | undefined>('vscode.executeDocumentSymbolProvider', doc.uri).then(
      (result) => result,
      (e: unknown) => (e instanceof Error ? e.message : String(e)),
    );
  const symbols = await retryWhileUndefined(
    ask,
    OUTLINE_ATTEMPTS,
    () => new Promise((resolve) => setTimeout(resolve, OUTLINE_WAIT_MS)),
  );
  if (typeof symbols === 'string') return `the outline could not be read (${symbols})`;
  if (!symbols || symbols.length === 0) return 'VS Code returned no outline for the file';
  const lines = doc.getText().split(/\r?\n/);
  const line = firstRunnableLine(
    lines,
    declarationRanges(symbols, lines, [vs.SymbolKind.Class, vs.SymbolKind.Function]),
  );
  return line ?? 'no statement was found outside classes and functions';
}

export async function drawFile(vs: typeof vscode, panel: PanelHooks): Promise<void> {
  const doc = vs.window.activeTextEditor?.document;
  if (!doc || doc.uri.scheme !== 'file' || !isSupportedLanguage(doc.languageId)) {
    // Not awaited: the command must not stay pending until the message is dismissed.
    void vs.window.showInformationMessage(
      'Runsight can draw saved Python (.py) and JavaScript (.js) files. Open one and try again.',
    );
    return;
  }
  const languageId = doc.languageId;

  if (languageId === 'python' && vs.extensions.getExtension(PYTHON_DEBUGGER) === undefined) {
    const show = 'Show Extension';
    void vs.window
      .showWarningMessage("Runsight needs Microsoft's Python Debugger extension to run Python files.", show)
      .then((choice) =>
        choice === show ? vs.commands.executeCommand('workbench.extensions.search', PYTHON_DEBUGGER) : undefined,
      );
    return;
  }

  if (doc.isDirty && !(await doc.save())) {
    void vs.window.showErrorMessage('Runsight could not save the file, so it was not run.');
    return;
  }

  const folder = vs.workspace.getWorkspaceFolder(doc.uri);
  const filePath = doc.uri.fsPath;
  const name = path.basename(filePath);
  const inFile = vs.debug.breakpoints.filter(
    (b): b is vscode.SourceBreakpoint =>
      b instanceof vs.SourceBreakpoint && isSameFile(b.location.uri.fsPath, filePath, process.platform),
  );
  const hasBreakpointsInFile = inFile.some((b) => b.enabled);
  const config = buildLaunchConfig({
    languageId,
    filePath,
    workspaceFolderPath: folder?.uri.fsPath,
    hasBreakpointsInFile,
  });

  // Every launch is marked, so the controller can tell when one of ours ends without ever pausing.
  const mark = `${Date.now()}-${Math.random()}`;
  config[LAUNCH_MARK] = mark;

  // Before starting: the first pause can arrive before startDebugging resolves.
  panel.starting();
  let temporary: vscode.Disposable | undefined;
  let started = false;
  try {
    // js-debug's stopOnEntry is a breakpoint at the top of the file, which lands inside a leading
    // class (or is never hit). A breakpoint on the first top-level statement does not.
    if (languageId === 'javascript' && !hasBreakpointsInFile) {
      const line = await entryLine(vs, doc);
      // VS Code keeps one breakpoint per line, so a disabled one there would swallow ours.
      const taken = inFile.some((b) => b.location.range.start.line === line);
      if (typeof line === 'number' && !taken) {
        config['stopOnEntry'] = false;
        temporary = addTemporaryBreakpoint(vs, doc.uri, line, mark);
        panel.keep(temporary);
      } else {
        const why = typeof line === 'string' ? line : 'a disabled breakpoint is on the first statement';
        panel.log(
          `${name}: using stopOnEntry because ${why}. With a class at the top it may pause inside it, or not at all.`,
        );
      }
    }
    started = await vs.debug.startDebugging(folder, config);
  } finally {
    if (!started) {
      temporary?.dispose();
      panel.failed();
    }
  }
  if (!started) {
    void vs.window.showErrorMessage(`Runsight could not start the debugger for ${name}.`);
  }
}
