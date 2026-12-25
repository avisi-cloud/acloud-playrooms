import { Injectable, effect, inject, untracked } from '@angular/core';
import { ConnectWhenReadyService } from './connect-when-ready';
import { PlayroomConnectService } from './playroom-connect';
import { PlayroomStateService } from './playroom-state';

/**
 * Opens the terminal for a waiting room when the room list says it is ready, with the
 * same direct connect as the Connect button. A room is forgotten before it connects, so
 * it never opens twice. Started once by the app shell.
 */
@Injectable({ providedIn: 'root' })
export class ConnectWhenReadyWatcher {
  private readonly state = inject(PlayroomStateService);
  private readonly waiting = inject(ConnectWhenReadyService);
  private readonly connections = inject(PlayroomConnectService);

  constructor() {
    effect(() => {
      const rooms = this.state.rooms();
      this.state.captureSelection();
      this.waiting.waitingNames();
      untracked(() => {
        const playhouse = this.state.playhouse();
        const roomNamed = (name: string) =>
          rooms.find((room) => room.name === name && room.playhouse === playhouse);
        const ready = this.waiting.settle((name) => roomNamed(name)?.status);
        for (const name of ready) {
          const room = roomNamed(name);
          if (room) void this.connections.connectDirectly(room);
        }
      });
    });
  }
}
