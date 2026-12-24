import { Injectable, inject } from '@angular/core';
import { ConnectionPath, Playroom } from '../../shared/models';
import { LocalForwardInput, updateCache } from '../../shared/utils';
import { CliConsoleService } from './cli-console';
import { PlayroomConnectInput, wailsApi } from './wails-api';
import { PlayroomStateService } from './playroom-state';

/**
 * The "connect in terminal" and "open in editor" flows, plus the cache writes
 * that record the last-used playroom, terminal and editor.
 */
@Injectable({ providedIn: 'root' })
export class PlayroomConnectService {
  private readonly console = inject(CliConsoleService);
  private readonly state = inject(PlayroomStateService);

  /**
   * Hands `acloud playroom connect` to the user's terminal, since an SSH session
   * needs a real TTY; `forwards` stay up while that session is open. Returns the activity-log id, so a toast can link to it.
   */
  async connect(
    room: Playroom,
    user: string,
    terminal: string,
    forwardAgent: boolean,
    via: ConnectionPath = '',
    forceInstall = false,
    forwards: LocalForwardInput[] = [],
  ): Promise<string> {
    const scope = {
      name: room.name,
      playhouse: room.playhouse,
      scopeRevision: this.state.scopeRevision(),
    };
    const input: Partial<PlayroomConnectInput> = {
      Name: room.name,
      Playhouse: room.playhouse,
      User: user,
      ForwardAgent: forwardAgent,
      Via: via,
      Terminal: terminal,
      ForceInstall: forceInstall,
      Forwards: forwards,
    };
    await wailsApi.connectPlayroom(input);
    updateCache({ lastPlayroom: room.name, lastPlayhouse: room.playhouse, lastTerminal: terminal });
    const operationId = this.console.recordHandoff(
      await this.commandFor(input),
      terminal || 'your terminal',
    );
    this.console.associatePlayroom(operationId, scope);
    return operationId;
  }

  /** Opens the playroom in a desktop editor. No TTY needed, so it streams. */
  async open(room: Playroom, editor: string, via: ConnectionPath = ''): Promise<void> {
    const scope = {
      name: room.name,
      playhouse: room.playhouse,
      scopeRevision: this.state.scopeRevision(),
    };
    await this.console.run(`Opening "${room.name}" in ${editor}`, (operationId) => {
      this.console.associatePlayroom(operationId, scope);
      return wailsApi.openPlayroomInEditor(operationId, {
        Name: room.name,
        Playhouse: room.playhouse,
        Editor: editor,
        Via: via,
      });
    });
    updateCache({ lastPlayroom: room.name, lastPlayhouse: room.playhouse, lastEditor: editor });
  }

  /**
   * The command line that was handed off, from the backend rather than rebuilt.
   * A failure here must not fail the connect, which already happened.
   */
  private async commandFor(input: Partial<PlayroomConnectInput>): Promise<string> {
    try {
      return (await wailsApi.previewConnectPlayroom(input)).join(' ');
    } catch {
      return 'Command not reported';
    }
  }
}
