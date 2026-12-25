import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { Playroom } from '../../models/playroom';
import { formatClockTime } from '../../utils/idle-stop';
import { HOLD_ALPHA_HINT, HoldSupport, describeHoldMenu, isHeld } from '../../utils/room-hold';
import { InfoTipComponent } from '../info-tip/info-tip';

const KEEP_RUNNING_TIP =
  'Keeps the playroom from stopping for being idle, for the time you choose.';

/** The acloud hold on the details page: one button that opens the dialog, with an ⓘ for what it does. */
@Component({
  selector: 'app-room-keep-running',
  imports: [ButtonModule, InfoTipComponent],
  templateUrl: './room-keep-running.html',
  styleUrl: './room-keep-running.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoomKeepRunningComponent {
  readonly room = input.required<Playroom>();
  /** What acloud says about the hold; null until its features are known. */
  readonly support = input.required<HoldSupport | null>();
  readonly now = input.required<number>();
  /** While another command runs on this room. */
  readonly busy = input(false);
  readonly choose = output<void>();

  /** Null when the room has no hold to offer: not running, features unknown, or no idle stop. */
  private readonly entry = computed(
    () => describeHoldMenu(this.room(), this.support(), this.now())[0] ?? null,
  );
  readonly shown = computed(() => this.entry() !== null);
  readonly unavailable = computed(() => this.entry()?.disabled ?? false);
  readonly label = computed(() => {
    const room = this.room();
    const now = this.now();
    const holdUntil = room.idleStop?.holdUntil;
    return holdUntil && isHeld(room, now)
      ? `Kept running until ${formatClockTime(holdUntil, now)}`
      : 'Keep running…';
  });
  /** Why it cannot be used when acloud is too old; otherwise what it does, and that it is alpha. */
  readonly tip = computed(() => {
    const entry = this.entry();
    return entry?.disabled ? entry.hint : `${KEEP_RUNNING_TIP} ${HOLD_ALPHA_HINT}`;
  });
}
