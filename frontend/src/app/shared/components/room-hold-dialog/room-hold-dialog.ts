import { Component, EventEmitter, Input, Output, computed, signal, viewChild } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { Dialog, DialogModule } from 'primeng/dialog';
import { OverlayFocusDirective } from '../../directives';
import { Playroom } from '../../models';
import { formatClockTime } from '../../utils/idle-stop';
import {
  HOLD_ALPHA_HINT,
  HOLD_CHOICES,
  HOLD_OFF,
  HoldDuration,
  HoldRequest,
  isHeld,
} from '../../utils/room-hold';

const DEFAULT_HOLD_DURATION: HoldDuration = '4h';

/** Picks how long a running playroom is kept from stopping for being idle. */
@Component({
  selector: 'app-room-hold-dialog',
  host: { '(document:keydown.escape)': 'closeFromEscape($event)' },
  imports: [DialogModule, ButtonModule, OverlayFocusDirective],
  templateUrl: './room-hold-dialog.html',
  styleUrl: './room-hold-dialog.css',
})
export class RoomHoldDialogComponent {
  private readonly dialog = viewChild(Dialog);
  private readonly roomSignal = signal<Playroom | null>(null);

  readonly choices = HOLD_CHOICES;
  readonly alphaHint = HOLD_ALPHA_HINT;
  readonly selected = signal<HoldDuration>(DEFAULT_HOLD_DURATION);
  readonly holdOff = HOLD_OFF;

  @Input() visible = false;
  @Output() visibleChange = new EventEmitter<boolean>();
  @Output() confirm = new EventEmitter<HoldRequest>();

  @Input()
  set room(value: Playroom | null) {
    this.roomSignal.set(value);
  }

  /** The hold that is on now, in words; null when there is none. */
  readonly currentHold = computed(() => {
    const room = this.roomSignal();
    const holdUntil = room?.idleStop?.holdUntil;
    return room && holdUntil && isHeld(room, Date.now())
      ? `Kept running until ${formatClockTime(holdUntil, Date.now())}`
      : null;
  });

  get roomName(): string {
    return this.roomSignal()?.name ?? '';
  }

  select(duration: HoldDuration): void {
    this.selected.set(duration);
  }

  keepRunning(): void {
    this.confirm.emit(this.selected());
    this.close();
  }

  stopKeepingRunning(): void {
    this.confirm.emit(HOLD_OFF);
    this.close();
  }

  onVisibleChange(value: boolean): void {
    if (value) this.selected.set(DEFAULT_HOLD_DURATION);
    this.visible = value;
    this.visibleChange.emit(value);
  }

  close(): void {
    this.onVisibleChange(false);
  }

  closeFromEscape(event: Event): void {
    if (
      !this.visible ||
      event.defaultPrevented ||
      !(event.target instanceof Node) ||
      !this.dialog()?.container()?.contains(event.target)
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    this.close();
  }
}
