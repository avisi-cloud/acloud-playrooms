import { Injectable, inject } from '@angular/core';
import { ConnectionPath, Playroom } from '../../shared/models';
import {
  LocalForwardInput,
  readCache,
  rememberedConnectChoices,
  rememberedForwards,
  updateCache,
} from '../../shared/utils';
import { CliConsoleService } from './cli-console';
import { CommandFixService } from './command-fix';
import { PlayroomConnectInput, wailsApi } from './wails-api';
import { PlayroomDefaultsService } from './playroom-defaults';
import { PlayroomLifecycleService } from './playroom-lifecycle';
import { PlayroomStateService } from './playroom-state';
import { ToastService } from './toast';

/**
 * The "connect in terminal" and "open in editor" flows, plus the cache writes
 * that record the last-used playroom, terminal and editor.
 */
@Injectable({ providedIn: 'root' })
export class PlayroomConnectService {
  private readonly console = inject(CliConsoleService);
  private readonly state = inject(PlayroomStateService);
  private readonly defaults = inject(PlayroomDefaultsService);
  private readonly lifecycle = inject(PlayroomLifecycleService);
  private readonly fixes = inject(CommandFixService);
  private readonly notify = inject(ToastService);

  /**
   * Connects without asking, with the choices remembered through "Use these
   * choices next time", else acloud's own defaults. acloud starts a stopped room
   * itself, so there is no separate start. The menu bar, cards, list, details and
   * command palette all come here. Failures are shown with their fixes.
   */
  async connectDirectly(
    room: Playroom,
    options: { forceInstall?: boolean; beforeFailureShown?: () => void } = {},
  ): Promise<void> {
    const selection = this.state.captureSelection();
    const terminal = readCache().lastTerminal || 'terminal';
    try {
      await this.defaults.loadConfiguredDefaultsOnce();
    } catch (error) {
      console.warn('Connecting with the built-in user and agent forwarding', error);
    }
    const remembered = rememberedConnectChoices();
    try {
      const operationId = await this.connect(
        room,
        remembered?.user ?? this.defaults.configuredText('user', 'playroom'),
        terminal,
        remembered?.forwardAgent ?? this.defaults.configuredToggle('forward-agent', true),
        remembered?.via ?? '',
        options.forceInstall ?? false,
        rememberedForwards(room),
      );
      this.announceConnected(room, terminal, operationId);
    } catch (error) {
      if (!this.state.isCurrentSelection(selection)) return;
      options.beforeFailureShown?.();
      this.notify.failure(
        `Could not open "${room.name}"`,
        error,
        '',
        this.fixes.action(error, {
          signIn: () => this.connectDirectly(room, { ...options, forceInstall: true }),
          ...(!room.ephemeral ? { updatePlayroom: () => this.lifecycle.updateOutdated(room) } : {}),
        }),
      );
    }
  }

  /** What the toast says once the terminal has taken over; a stopped room is being started by it. */
  announceConnected(room: Playroom, terminal: string, operationId: string): void {
    if (room.status === 'stopped') {
      this.notify.toast(
        `Starting "${room.name}" and opening it in ${terminal}`,
        'busy',
        operationId,
      );
    } else {
      this.notify.toast(`Opened "${room.name}" in ${terminal}`, 'ok', operationId);
    }
  }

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
    // acloud starts a stopped room as part of the connect; this shows it until the next read says so.
    if (room.status === 'stopped') {
      this.lifecycle.patch(
        room.name,
        { status: 'starting', host: '', rawStatus: '' },
        room.playhouse,
      );
    }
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
