import { Component, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { Playroom } from '../../models';
import { PlayroomStateService } from '../../../core/services/playroom-state';
import { wailsApi } from '../../../core/services/wails-api';
import { ToastService } from '../../../core/services/toast';

@Component({
  selector: 'app-room-keep-running',
  imports: [FormsModule, ToggleSwitchModule],
  template: `
    @if (room().owner === state.user() && state.user()) {
      <div class="keep-running-control">
        <label class="keep-running-label" for="room-keep-running">Keep running</label>
        <p-toggleswitch
          inputId="room-keep-running"
          [ngModel]="keepRunning()"
          (ngModelChange)="save($event)"
          [disabled]="busy() || !loaded()"
          aria-describedby="keep-running-hint"
        />
      </div>
      <p class="keep-running-note" id="keep-running-hint">
        Skip evening stops for this playroom on this Mac. Idle reminders still apply.
      </p>
      @if (error()) {
        <p class="keep-running-note keep-running-error" role="alert">{{ error() }}</p>
      }
    }
  `,
  // The host adds no box: the control and the note become items of the action bar panel.
  styles: `
    :host {
      display: contents;
    }
    .keep-running-control {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-left: auto;
    }
    .keep-running-label {
      color: var(--tx-2);
      font-size: 13px;
      font-weight: 500;
    }
    .keep-running-note {
      order: 1;
      flex: 0 0 100%;
      margin: 4px 0 0;
      padding-top: 10px;
      border-top: 1px solid var(--border);
      color: var(--tx-2);
      font-size: 12px;
      line-height: 1.5;
    }
    .keep-running-error {
      margin-top: 0;
      padding-top: 0;
      border-top: none;
      color: var(--bad);
    }
  `,
})
export class RoomKeepRunningComponent {
  readonly room = input.required<Playroom>();
  readonly state = inject(PlayroomStateService);
  private readonly notify = inject(ToastService);
  readonly keepRunning = signal(false);
  readonly loaded = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');

  constructor() {
    effect((cleanup) => {
      const room = this.room();
      const selection = this.state.captureSelection();
      let cancelled = false;
      cleanup(() => {
        cancelled = true;
      });
      this.loaded.set(false);
      if (!this.state.user() || room.owner !== this.state.user()) return;
      void wailsApi
        .getRoomKeepRunning(room.playhouse, room.name)
        .then((keep) => {
          if (cancelled || !this.state.isCurrentSelection(selection)) return;
          this.keepRunning.set(keep);
          this.loaded.set(true);
          this.error.set('');
        })
        .catch(() => {
          if (!cancelled) this.error.set('Could not load Keep running. Refresh to try again.');
        });
    });
  }

  async save(keep: boolean): Promise<void> {
    const room = this.room();
    this.busy.set(true);
    try {
      await wailsApi.setRoomKeepRunning(room.playhouse, room.name, keep);
      if (this.room().name === room.name && this.room().playhouse === room.playhouse)
        this.keepRunning.set(keep);
    } catch (error) {
      this.notify.failure('Could not save Keep running', error);
    } finally {
      this.busy.set(false);
    }
  }
}
