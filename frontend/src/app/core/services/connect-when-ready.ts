import { Injectable, computed, inject, signal } from '@angular/core';
import { Playroom } from '../../shared/models';
import { PlayroomSelection, PlayroomStateService } from './playroom-state';

/**
 * The rooms that open a terminal by themselves once they are ready. Only the app's
 * own memory: nothing is saved, so closing the app forgets them. The watcher in
 * `ConnectWhenReadyWatcher` does the connecting; this only says who is waiting.
 */
@Injectable({ providedIn: 'root' })
export class ConnectWhenReadyService {
  private readonly state = inject(PlayroomStateService);
  private readonly waitingRooms = signal<readonly { name: string; selection: PlayroomSelection }[]>(
    [],
  );

  /** The rooms waiting in the playhouse, context and organisation that is selected now. */
  readonly waitingNames = computed(() => {
    this.state.captureSelection();
    return new Set(
      this.waitingRooms()
        .filter((waiting) => this.state.isCurrentSelection(waiting.selection))
        .map((waiting) => waiting.name),
    );
  });

  isWaiting(name: string): boolean {
    return this.waitingNames().has(name);
  }

  /** Starts waiting for a room of the selection that is current; asking twice waits once. */
  wait(name: string): void {
    if (this.isWaiting(name)) return;
    this.waitingRooms.update((rooms) => [
      ...rooms,
      { name, selection: this.state.captureSelection() },
    ]);
  }

  /** Stops waiting for a room of the current selection; nothing opens for it any more. */
  cancel(name: string): void {
    this.waitingRooms.update((rooms) =>
      rooms.filter(
        (waiting) => waiting.name !== name || !this.state.isCurrentSelection(waiting.selection),
      ),
    );
  }

  /**
   * What the watcher asks for on every room read: a waiting room that is ready is
   * given out once and forgotten, a failed one is forgotten, and the rooms of
   * another playhouse, context or organisation are forgotten too.
   */
  settle(statusOf: (name: string) => Playroom['status'] | undefined): string[] {
    const ready: string[] = [];
    const stillWaiting = this.waitingRooms().filter((waiting) => {
      if (!this.state.isCurrentSelection(waiting.selection)) return false;
      const status = statusOf(waiting.name);
      if (status === 'ready') ready.push(waiting.name);
      return status !== 'ready' && status !== 'failed';
    });
    if (stillWaiting.length !== this.waitingRooms().length) this.waitingRooms.set(stillWaiting);
    return ready;
  }
}
