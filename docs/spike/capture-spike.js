// THROWAWAY SPIKE. Question: can we build a graph of frames -> variables -> objects from any DAP
// debug session on each pause, and recognise the same object across steps?
const vscode = require('vscode');

const MAX_DEPTH = 4;
const MAX_VARS = 400;
const SKIP_GROUPS = /^(special variables|function variables|class variables|protected variables)$/;

const snapshots = [];
let pending = Promise.resolve();

async function collect(session, threadId) {
  const t0 = Date.now();
  let requests = 0;
  const req = async (cmd, args) => {
    requests += 1;
    return session.customRequest(cmd, args);
  };
  const st = await req('stackTrace', { threadId, startFrame: 0, levels: 20 });
  const frames = [];
  const objects = {}; // key -> {type, value, fields:[{name, value, ref}]}
  let varCount = 0;

  // Identity probe per language: Python id(); JS a WeakMap tag kept on globalThis in the debuggee.
  const probe = (expr) => {
    if (session.type === 'debugpy') return `id(${expr})`;
    if (/node|chrome|msedge/.test(session.type)) {
      return `((o) => { const g = globalThis; g.__vzMap = g.__vzMap || new WeakMap(); g.__vzN = g.__vzN || 0; if (!g.__vzMap.has(o)) g.__vzMap.set(o, ++g.__vzN); return g.__vzMap.get(o); })(${expr})`;
    }
    return null;
  };
  const identity = async (v, frameId) => {
    const expression = v.evaluateName ? probe(v.evaluateName) : null;
    if (!expression) return null;
    try {
      const r = await req('evaluate', { expression, frameId, context: 'watch' });
      return r.result;
    } catch {
      return null;
    }
  };

  const walk = async (v, frameId, depth) => {
    const pid = await identity(v, frameId);
    const key = pid ? `id:${pid}` : `ref:${v.variablesReference}`;
    if (objects[key] || depth > MAX_DEPTH || varCount > MAX_VARS) return key;
    const node = { type: v.type, value: v.value, ref: v.variablesReference, pid, fields: [] };
    objects[key] = node;
    const kids = await req('variables', { variablesReference: v.variablesReference });
    for (const k of kids.variables) {
      if (SKIP_GROUPS.test(k.name) || k.name.startsWith('__') || k.name === 'len()') continue;
      varCount += 1;
      if (k.variablesReference > 0) {
        node.fields.push({ name: k.name, to: await walk(k, frameId, depth + 1) });
      } else {
        node.fields.push({ name: k.name, value: k.value, type: k.type });
      }
    }
    return key;
  };

  for (const f of st.stackFrames.slice(0, 8)) {
    const frame = { name: f.name, line: f.line, file: f.source && f.source.name, locals: [] };
    const scopes = await req('scopes', { frameId: f.id });
    const local = scopes.scopes.find((s) => /local/i.test(s.name)) || scopes.scopes[0];
    if (!local) continue;
    const vars = await req('variables', { variablesReference: local.variablesReference });
    for (const v of vars.variables) {
      if (SKIP_GROUPS.test(v.name) || v.name.startsWith('__')) continue;
      if (/^(function|module|type|builtin_function_or_method)$/.test(v.type)) continue;
      varCount += 1;
      if (v.variablesReference > 0) frame.locals.push({ name: v.name, to: await walk(v, f.id, 1) });
      else frame.locals.push({ name: v.name, value: v.value, type: v.type });
    }
    frames.push(frame);
  }
  snapshots.push({ step: snapshots.length, ms: Date.now() - t0, requests, varCount, frames, objects });
}

function activate() {
  vscode.debug.registerDebugAdapterTrackerFactory('*', {
    createDebugAdapterTracker(session) {
      return {
        onDidSendMessage(m) {
          if (m.type === 'event' && m.event === 'stopped') {
            const threadId = m.body.threadId;
            pending = pending.then(() => collect(session, threadId)).catch((e) => {
              snapshots.push({ step: snapshots.length, error: String(e && e.message ? e.message : e) });
            });
          }
        },
      };
    },
  });
  return { snapshots, idle: () => pending };
}

module.exports = { activate, deactivate() {} };
