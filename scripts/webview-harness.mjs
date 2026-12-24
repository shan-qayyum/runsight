// Writes a standalone page that runs dist/webview.js against the Python fixture, with acquireVsCodeApi stubbed.
// Usage: node scripts/webview-harness.mjs <outDir> [python|deep]   (run `npm run build` first; default fixture: python)
import { build } from 'esbuild';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = process.argv[2];
const fixture = process.argv[3] ?? 'python';
if (!outDir || !['python', 'deep'].includes(fixture)) {
  console.error('Usage: node scripts/webview-harness.mjs <outDir> [python|deep]');
  process.exit(1);
}
const bundlePath = join(root, 'dist', 'webview.js');
if (!existsSync(bundlePath)) {
  console.error(`Missing ${bundlePath}. Run "npm run build" first.`);
  process.exit(1);
}

// Bundle the pure core + html builder + fixture for Node so the harness uses the real implementations.
const entry = `
import { layoutSnapshot } from './src/core/layout';
import { diffSnapshots } from './src/core/diff';
import { webviewHtml } from './src/webview/html';
import pythonSteps from './src/webview/fixtures/python-steps.json';
import deepSteps from './src/webview/fixtures/deep-steps.json';
export { layoutSnapshot, diffSnapshots, webviewHtml, pythonSteps, deepSteps };
`;
const built = await build({
  stdin: { contents: entry, resolveDir: root, sourcefile: 'harness-entry.ts', loader: 'ts' },
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'silent',
});
const code = built.outputFiles[0].text;
const mod = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

const steps = fixture === 'deep' ? mod.deepSteps : mod.pythonSteps;
const messages = steps.map((snapshot, i) => ({
  type: 'show',
  snapshot,
  diff: mod.diffSnapshots(i > 0 ? steps[i - 1] : null, snapshot),
  layout: mod.layoutSnapshot(snapshot),
  index: i,
  total: steps.length,
}));

const nonce = 'harness';
const html = mod.webviewHtml({ scriptUri: 'webview.js', cspSource: "'self'", nonce });

// Stand-ins for the VS Code theme variables (VS Code defines these itself inside a real webview).
const themeCss = `
:root { --vscode-editor-background:#ffffff; --vscode-foreground:#3b3b3b; --vscode-descriptionForeground:#717171; --vscode-panel-border:#d4d4d4; --vscode-focusBorder:#005fb8; --vscode-charts-blue:#1a85ff; --vscode-charts-green:#388a34; --vscode-charts-yellow:#bf8803; --vscode-charts-purple:#652d90; --vscode-editorWidget-background:#f8f8f8; --vscode-font-family:"Segoe UI",sans-serif; --vscode-editor-font-family:Consolas,monospace; }
@media (prefers-color-scheme: dark) { :root { --vscode-editor-background:#1f1f1f; --vscode-foreground:#cccccc; --vscode-descriptionForeground:#9d9d9d; --vscode-panel-border:#2b2b2b; --vscode-focusBorder:#0078d4; --vscode-charts-blue:#3794ff; --vscode-charts-green:#89d185; --vscode-charts-yellow:#cca700; --vscode-charts-purple:#b180d7; --vscode-editorWidget-background:#202020; } }
`;

const stub = `
(function () {
  var steps = JSON.parse(document.getElementById('steps-data').textContent);
  function send(i) { window.dispatchEvent(new MessageEvent('message', { data: steps[i] })); }
  window.__sent = [];
  var state;
  window.acquireVsCodeApi = function () {
    return { getState: function () { return state; }, setState: function (s) { state = s; }, postMessage: function (m) {
      window.__sent.push(m);
      if (m.type === 'ready') setTimeout(function () { send(steps.length - 1); }, 0);
      else if (m.type === 'goto' && steps[m.index]) send(m.index);
    } };
  };
})();
`;

const scriptTag = `<script nonce="${nonce}" src="webview.js"></script>`;
if (!html.includes(scriptTag)) throw new Error('webviewHtml no longer contains the expected script tag');
const safeJson = JSON.stringify(messages).replace(/</g, '\\u003c');
const page = html
  .replace('</head>', `<style nonce="${nonce}">${themeCss}</style>\n</head>`)
  .replace(
    scriptTag,
    `<script type="application/json" id="steps-data">${safeJson}</script>\n<script nonce="${nonce}">${stub}</script>\n<script nonce="${nonce}">\n${readFileSync(bundlePath, 'utf8').replace(/<\/script/gi, '<\\/script')}\n</script>`,
  );

mkdirSync(outDir, { recursive: true });
const outFile = join(resolve(outDir), 'index.html');
writeFileSync(outFile, page);
console.log(`Wrote ${outFile} (${steps.length} steps)`);
