import { DestroyRef, Injectable, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { CREATE_SIMILAR_QUERY_PARAM } from '../../shared/data';
import { Playroom, StatusKey } from '../../shared/models';
import {
  formatAge,
  forwardedPortUrl,
  readCache,
  sshCommand,
  statusLabel,
  tailscaleUseInPlayhouse,
  updateCache,
} from '../../shared/utils';
import {
  PLAYROOM_CONNECTIONS,
  playroomConnectionType,
} from '../../shared/utils/playroom-connection';
import { CommandFixService } from './command-fix';
import { PlayroomConnectService } from './playroom-connect';
import { PlayroomDefaultsService } from './playroom-defaults';
import { PlayroomLifecycleService } from './playroom-lifecycle';
import { PlayroomSelection, PlayroomStateService } from './playroom-state';
import { TerminalPlayhouseService } from './terminal-playhouse';
import { ScopeService } from './scope';
import { ToastService } from './toast';
import { MenuBarRequest, MenuBarRooms, wailsApi } from './wails-api';

/** The status each menu bar action needs, as the room card offers it; Create similar needs none. */
const STATUS_FOR_ACTION: Record<MenuBarRequest['action'], StatusKey | null> = {
  'switch-playhouse': null,
  'create-similar': null,
  connect: 'ready',
  'open-in-editor': 'ready',
  start: 'stopped',
  stop: 'ready',
};

/** What the menu bar header shows about the signed-in account and the acloud scope. */
export interface MenuBarIdentity {
  signedIn: boolean;
  account: string;
  context: string;
  organisation: string;
}

const NO_IDENTITY: MenuBarIdentity = {
  signedIn: false,
  account: '',
  context: '',
  organisation: '',
};

export function describeMenuBarRooms(
  playhouse: string,
  roomsLoadedFor: string | null,
  rooms: Playroom[],
  pendingOperation: (name: string) => string,
  playhouses: string[] = [],
  playhousesLoaded = false,
  identity: MenuBarIdentity = NO_IDENTITY,
): MenuBarRooms {
  const loaded = !!playhouse && roomsLoadedFor === playhouse;
  return {
    Playhouse: playhouse,
    Playhouses: [...playhouses].sort((left, right) => left.localeCompare(right)),
    PlayhousesLoaded: playhousesLoaded,
    Loaded: loaded,
    SignedIn: identity.signedIn,
    Account: identity.signedIn ? identity.account.trim() : '',
    Context: identity.context.trim(),
    Organisation: identity.organisation.trim(),
    UsesTailscale: tailscaleUseInPlayhouse(playhouse, roomsLoadedFor, rooms) === 'used',
    Rooms: loaded
      ? rooms
          .filter((room) => room.playhouse === playhouse)
          .sort((left, right) => left.name.localeCompare(right.name))
          .map((room) => ({
            Name: room.name,
            Mine: identity.signedIn && !!identity.account && room.owner === identity.account,
            Status: room.status,
            StatusLabel: statusLabel(room),
            PendingOperation: pendingOperation(room.name),
            Host: room.host.trim(),
            SSHCommand: sshCommand(room.name),
            ConnectionLabel: PLAYROOM_CONNECTIONS[playroomConnectionType(room.host)].label,
            AgeLabel: room.ageMin === null ? '' : formatAge(room.ageMin),
            PortsReported: room.portForwards !== undefined,
            PortForwards: (room.portForwards ?? []).map((forward) => ({
              Port: forward.Port,
              TargetPort: forward.TargetPort,
              URL: forwardedPortUrl(room, forward.Port),
            })),
          }))
      : [],
  };
}

/**
 * Pushes the room list to the native menu bar and runs the room actions chosen
 * there through the same services as the room card.
 */
@Injectable({ providedIn: 'root' })
export class MenuBarService {
  private readonly scope = inject(ScopeService);
  private readonly state = inject(PlayroomStateService);
  private readonly terminalPlayhouse = inject(TerminalPlayhouseService);
  private readonly lifecycle = inject(PlayroomLifecycleService);
  private readonly connections = inject(PlayroomConnectService);
  private readonly defaults = inject(PlayroomDefaultsService);
  private readonly fixes = inject(CommandFixService);
  private readonly notify = inject(ToastService);
  private readonly router = inject(Router);
  readonly keepRunningInMenuBar = signal(readCache().keepRunningInMenuBar);
  private shownRooms = '';

  constructor() {
    const unsubscribeCloseChoice = wailsApi.onWindowCloseChoice((keepRunning) => {
      this.setKeepRunningInMenuBar(keepRunning);
    });
    inject(DestroyRef).onDestroy(unsubscribeCloseChoice);
    this.sendKeepRunningInMenuBar(this.keepRunningInMenuBar());
    effect(() => {
      this.state.scopeRevision();
      untracked(() => void this.scope.loadPlayhousesForMenu());
    });
    effect(() => {
      const rooms = describeMenuBarRooms(
        this.state.playhouse(),
        this.state.roomsLoadedFor(),
        this.state.rooms(),
        (name) => this.lifecycle.pendingOperation(name),
        this.scope.playhouses().map((playhouse) => playhouse.Slug),
        this.scope.playhousesLoaded(),
        {
          signedIn: this.state.loggedIn(),
          account: this.state.user(),
          context: this.scope.currentContext(),
          organisation: this.scope.currentOrganisation(),
        },
      );
      // Ages tick every minute; rebuild the native menu only when the shown text changes.
      const shown = JSON.stringify(rooms);
      if (shown === this.shownRooms) return;
      this.shownRooms = shown;
      void wailsApi.setMenuBarRooms(rooms).catch((error: unknown) => {
        console.warn('Could not update the menu bar', error);
      });
    });
    const unsubscribe = wailsApi.onMenuBarAction((request) => void this.runMenuBarRequest(request));
    inject(DestroyRef).onDestroy(unsubscribe);
  }

  setKeepRunningInMenuBar(keepRunningInMenuBar: boolean): void {
    updateCache({ keepRunningInMenuBar, keepRunningInMenuBarChoiceMade: true });
    const saved = readCache();
    if (
      !saved.keepRunningInMenuBarChoiceMade ||
      saved.keepRunningInMenuBar !== keepRunningInMenuBar
    ) {
      console.warn('Could not save keep running in the menu bar; the close choice is unanswered');
      this.notify.toast('Could not save Keep running in the menu bar.', 'warn');
      return;
    }
    this.keepRunningInMenuBar.set(keepRunningInMenuBar);
    this.sendKeepRunningInMenuBar(keepRunningInMenuBar);
  }

  async runMenuBarRequest(request: MenuBarRequest): Promise<void> {
    if (request.action === 'switch-playhouse') return this.switchPlayhouse(request.playhouse);
    const room = this.state
      .rooms()
      .find((entry) => entry.name === request.room && entry.playhouse === request.playhouse);
    if (
      !room ||
      request.playhouse !== this.state.playhouse() ||
      (STATUS_FOR_ACTION[request.action] !== null &&
        room.status !== STATUS_FOR_ACTION[request.action]) ||
      this.lifecycle.pendingOperation(room.name)
    ) {
      this.showMainWindow();
      this.notify.toast(
        `Nothing ran: "${request.room}" changed after the menu bar was updated.`,
        'warn',
      );
      return;
    }
    switch (request.action) {
      case 'connect':
        return this.connect(room);
      case 'open-in-editor':
        return this.openInEditor(room);
      case 'start':
        await this.lifecycle.start(room);
        return;
      case 'stop':
        await this.lifecycle.stop(room);
        return;
      case 'create-similar':
        return this.createSimilar(room);
    }
  }

  private async switchPlayhouse(slug: string): Promise<void> {
    if (this.scope.switching() || !this.scope.playhouses().some((entry) => entry.Slug === slug)) {
      this.showMainWindow();
      this.notify.toast(
        `Nothing ran: playhouse "${slug}" is unavailable or a scope switch is running.`,
        'warn',
      );
      return;
    }
    if (slug === this.state.playhouse()) return;
    void this.terminalPlayhouse.choose(slug);
    await this.router.navigate(['/rooms']);
  }

  /** The details screen opens the drawer, as it does for a connect link. */
  private async createSimilar(room: Playroom): Promise<void> {
    this.showMainWindow();
    await this.router.navigate(['/rooms', room.name], {
      queryParams: { [CREATE_SIMILAR_QUERY_PARAM]: '1' },
    });
  }

  /** Connects with the choices the connect dialog would open on. */
  private async connect(room: Playroom, forceInstall = false): Promise<void> {
    const selection = this.state.captureSelection();
    const terminal = readCache().lastTerminal || 'terminal';
    try {
      await this.defaults.loadConfiguredDefaultsOnce();
    } catch (error) {
      console.warn('Connecting with the built-in user and agent forwarding', error);
    }
    try {
      await this.connections.connect(
        room,
        this.defaults.configuredText('user', 'playroom'),
        terminal,
        this.defaults.configuredToggle('forward-agent', true),
        '',
        forceInstall,
      );
    } catch (error) {
      this.reportFailure(room, error, selection, () => this.connect(room, true));
    }
  }

  private async openInEditor(room: Playroom): Promise<void> {
    const selection = this.state.captureSelection();
    try {
      await this.connections.open(room, readCache().lastEditor || 'vscode');
    } catch (error) {
      this.reportFailure(room, error, selection);
    }
  }

  private reportFailure(
    room: Playroom,
    error: unknown,
    selection: PlayroomSelection,
    signIn?: () => Promise<void>,
  ): void {
    if (!this.state.isCurrentSelection(selection)) return;
    this.showMainWindow();
    this.notify.failure(
      `Could not open "${room.name}"`,
      error,
      '',
      this.fixes.action(error, {
        ...(signIn ? { signIn } : {}),
        ...(!room.ephemeral ? { updatePlayroom: () => this.lifecycle.updateOutdated(room) } : {}),
      }),
    );
  }

  private showMainWindow(): void {
    void wailsApi.showMainWindow().catch((error: unknown) => {
      console.warn('Could not show the window', error);
    });
  }

  private sendKeepRunningInMenuBar(keepRunningInMenuBar: boolean): void {
    void wailsApi
      .setKeepRunningInMenuBar(keepRunningInMenuBar, readCache().keepRunningInMenuBarChoiceMade)
      .catch((error: unknown) => {
        console.warn('Could not save keep running in the menu bar', error);
      });
  }
}
