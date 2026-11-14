import type * as vscode from 'vscode';
import { Controller } from './adapter/controller';
import type { RunsightApi } from './adapter/controller';

export function activate(context: vscode.ExtensionContext): RunsightApi {
  const controller = new Controller(context.extensionUri);
  context.subscriptions.push(controller);
  return controller.api();
}

export function deactivate(): void {}
