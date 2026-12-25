export interface WebviewHtmlOptions {
  /** URI of the bundled dist/webview.js as the webview sees it. */
  scriptUri: string;
  /** webview.cspSource */
  cspSource: string;
  /** Fresh random nonce per panel. */
  nonce: string;
}

function escapeAttr(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const STYLE = `
:root {
  --rs-bg: var(--vscode-editor-background);
  --rs-fg: var(--vscode-foreground);
  --rs-dim: var(--vscode-descriptionForeground);
  --rs-border: var(--vscode-panel-border);
  --rs-focus: var(--vscode-focusBorder);
  --rs-frame: var(--vscode-charts-blue);
  --rs-new: var(--vscode-charts-green);
  --rs-changed: var(--vscode-charts-yellow);
  --rs-alias: var(--vscode-charts-purple);
  --rs-arrow: var(--vscode-charts-blue);
  --rs-font: var(--vscode-font-family, sans-serif);
  --rs-mono: var(--vscode-editor-font-family, monospace);
}
* { box-sizing: border-box; }
html, body { height: 100%; }
body { margin: 0; padding: 0; background: var(--rs-bg); color: var(--rs-fg); font: 13px/1.4 var(--rs-font); display: flex; flex-direction: column; overflow: hidden; }
header { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 16px; border-bottom: 1px solid var(--rs-border); }
header .title { font-weight: 600; margin-right: 4px; }
#step { color: var(--rs-dim); font-variant-numeric: tabular-nums; }
#pill { font-size: 11px; font-weight: 600; padding: 1px 8px; border-radius: 999px; border: 1px solid var(--rs-new); color: var(--rs-new); }
#pill.rewound { border-color: var(--rs-changed); color: var(--rs-changed); }
.spacer { flex: 1; }
#stoperror { padding: 4px 16px; border-bottom: 1px solid var(--rs-border); color: var(--vscode-errorForeground); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex: none; }
#stoperror[hidden] { display: none; }
button { font: inherit; color: var(--vscode-button-secondaryForeground, var(--rs-fg)); background: var(--vscode-button-secondaryBackground, transparent); border: 1px solid var(--rs-border); border-radius: 4px; padding: 2px 10px; cursor: pointer; }
button:hover:not(:disabled) { background: var(--vscode-button-secondaryHoverBackground, transparent); border-color: var(--rs-focus); }
button:focus-visible { outline: 1px solid var(--rs-focus); outline-offset: 1px; }
button:disabled { opacity: .45; cursor: default; }
button[aria-pressed="true"] { border-color: var(--rs-focus); box-shadow: inset 0 0 0 1px var(--rs-focus); }
.zoom { display: flex; gap: 4px; }
main { position: relative; flex: 1; min-height: 0; }
#scroller { position: absolute; inset: 0; overflow: auto; scrollbar-gutter: stable; }
#sizer { position: relative; }
#stage { position: absolute; left: 0; top: 0; transform-origin: 0 0; transition: opacity .2s; }
#stage.dim { opacity: .35; }
#wires { position: absolute; left: 0; top: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; transition: opacity .2s; }
#wires.hidden { opacity: 0; }
.wire { fill: none; stroke: var(--rs-arrow); stroke-width: 1.5; opacity: .85; }
.head { fill: var(--rs-arrow); }
.box { position: absolute; left: 0; top: 0; border-radius: 6px; border: 1px solid var(--rs-border); background: var(--vscode-editorWidget-background, var(--rs-bg)); overflow: hidden; font: 12px/1 var(--rs-mono); transition: transform .45s cubic-bezier(.2,.8,.2,1), opacity .35s; }
.box.nomove { transition: opacity .35s; }
.box.frame { border-color: var(--rs-frame); cursor: pointer; }
.box.frame.top { box-shadow: 0 0 0 1px var(--rs-frame); }
.box.untracked { border-style: dashed; }
.box.gap { border-style: dashed; background: transparent; }
.gaplabel { height: 100%; display: flex; align-items: center; justify-content: center; padding: 0 6px; font: italic 11px var(--rs-font); color: var(--rs-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.box.entering, .box.leaving { opacity: 0; }
.box.flash { animation: flash 1.2s ease; }
@keyframes flash { 0% { background: color-mix(in srgb, var(--rs-changed) 45%, transparent); } 100% { background: transparent; } }
.inner { margin: -1px; }
.boxhead { height: 24px; padding: 0 8px; display: flex; align-items: center; gap: 6px; font: 600 11px var(--rs-font); color: var(--rs-dim); white-space: nowrap; overflow: hidden; }
.tag { font-weight: 600; }
.tag.new { color: var(--rs-new); }
.tag.alias { color: var(--rs-alias); }
.tag.cut { color: var(--rs-dim); }
.row { height: 19px; padding: 0 8px; display: flex; align-items: center; justify-content: space-between; gap: 10px; white-space: nowrap; }
.row.changed { background: color-mix(in srgb, var(--rs-changed) 30%, transparent); box-shadow: inset 2px 0 0 var(--rs-changed); }
.row.more { color: var(--rs-dim); font-style: italic; justify-content: flex-start; }
.row .k { color: var(--rs-dim); flex: none; }
.row .v { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.dot { width: 8px; height: 8px; border-radius: 50%; background: var(--rs-arrow); flex: none; }
.chip { min-width: 0; overflow: hidden; text-overflow: ellipsis; padding: 1px 6px; border: 1px solid var(--rs-arrow); border-radius: 999px; font: 11px/1.2 var(--rs-font); color: var(--rs-fg); }
.empty { color: var(--rs-dim); padding: 0 8px; height: 19px; display: flex; align-items: center; font-style: italic; }
#message { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; text-align: center; padding: 24px; font-size: 14px; color: var(--rs-fg); pointer-events: none; }
#message[hidden] { display: none; }
footer { padding: 4px 16px; border-top: 1px solid var(--rs-border); color: var(--rs-dim); font-size: 11px; min-height: 22px; }
@media (prefers-reduced-motion: reduce) {
  .box, .box.nomove, #stage, #wires { transition: none; }
  .box.flash { animation: none; }
}
`;

/** Builds the panel HTML. Strict CSP: no remote anything, scripts only by nonce. Colours come only from VS Code theme variables. */
export function webviewHtml(opts: WebviewHtmlOptions): string {
  const nonce = escapeAttr(opts.nonce);
  const csp = [
    "default-src 'none'",
    `style-src ${opts.cspSource} 'nonce-${opts.nonce}'`,
    `script-src 'nonce-${opts.nonce}'`,
  ].join('; ');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${escapeAttr(csp)}">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Runsight</title>
<style nonce="${nonce}">${STYLE}</style>
</head>
<body>
<header>
  <span class="title">Runsight</span>
  <span id="step"></span>
  <span id="pill">Live</span>
  <span class="spacer"></span>
  <span class="zoom" role="group" aria-label="Zoom">
    <button id="fit" type="button" title="Fit the picture to the panel (0); + and - zoom" aria-pressed="true">Fit</button>
    <button id="actual" type="button" title="Actual size" aria-pressed="false">100%</button>
  </span>
  <button id="back" type="button" title="Previous pause (Left arrow)">Back</button>
  <button id="forward" type="button" title="Next pause (Right arrow)">Forward</button>
  <button id="live" type="button" title="Jump to the latest pause (End)">Live</button>
</header>
<div id="stoperror" role="alert" hidden></div>
<main>
  <div id="scroller"><div id="sizer"><div id="stage"><svg id="wires" aria-hidden="true"></svg></div></div></div>
  <div id="message" role="status" aria-live="polite">Pause the debugger to see your program.</div>
</main>
<footer id="note"></footer>
<script nonce="${nonce}" src="${escapeAttr(opts.scriptUri)}"></script>
</body>
</html>
`;
}
