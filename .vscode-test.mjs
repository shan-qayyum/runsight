import { defineConfig } from '@vscode/test-cli';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  files: 'out/test/**/*.test.js',
  useInstallation: {
    fromPath:
      process.env.RUNSIGHT_VSCODE_PATH ?? 'C:\\Users\\hp\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe',
  },
  workspaceFolder: join(root, 'test-workspace'),
  launchArgs: [
    `--user-data-dir=${join(root, '.vscode-test', 'user-data')}`,
    '--extensions-dir=C:\\Users\\hp\\adhd-flow\\.vscode-test\\vz\\ext',
    '--disable-workspace-trust',
  ],
  mocha: { ui: 'tdd', timeout: 120000 },
});
