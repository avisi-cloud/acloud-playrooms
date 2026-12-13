import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type UsageTone = 'normal' | 'warning';

/**
 * A thin bar for "used out of limit". Draw it only for a known fraction (see
 * `measurePlayroomUsage`); the exact value goes in `text`, so the bar never has
 * to carry the meaning on its own.
 */
@Component({
  selector: 'app-usage-meter',
  templateUrl: './usage-meter.html',
  styleUrl: './usage-meter.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UsageMeterComponent {
  /** What is measured, for the accessible name, for example `CPU used`. */
  readonly label = input.required<string>();
  /** The exact value, for example `0.12 / 4 cores`. */
  readonly text = input.required<string>();
  /** Used / capacity, 0 to 1. Values outside are clamped. */
  readonly fraction = input.required<number>();

  /** `warning` recolours the bar; the value text is coloured by the caller. */
  readonly tone = input<UsageTone>('normal');

  readonly percent = computed(() => Math.round(Math.min(Math.max(this.fraction(), 0), 1) * 100));
}
