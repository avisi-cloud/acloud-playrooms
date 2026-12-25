import { TooltipModule } from 'primeng/tooltip';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, Input, computed } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { MenuModule } from 'primeng/menu';
import { DescribedMenuItemComponent } from '../described-menu-item/described-menu-item';
import { PlayroomCardComponent } from '../playroom-card/playroom-card';
import { PlayroomStatusChipComponent } from '../playroom-status-chip/playroom-status-chip';
import { UsageMeterComponent } from '../usage-meter/usage-meter';

/** The list has room for a word, not a sentence, beside each small meter. */
const SHORT_USAGE_LABEL: Record<string, string> = {
  'CPU used': 'CPU',
  'Memory used': 'Mem',
  'Disk used': 'Disk',
};

// Inherit the card's inputs, outputs and interactions so both views keep identical actions.
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- Keep native table row semantics.
  selector: 'tr[app-playroom-row]',
  imports: [
    DescribedMenuItemComponent,
    TooltipModule,
    CommonModule,
    ButtonModule,
    MenuModule,
    PlayroomStatusChipComponent,
    UsageMeterComponent,
  ],
  templateUrl: './playroom-row.html',
  styleUrl: './playroom-row.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.selected]': 'selected',
    '[class.stopped]': 'room.status === "stopped"',
    '[attr.aria-busy]': '!!pendingOperation',
  },
})
export class PlayroomRowComponent extends PlayroomCardComponent {
  protected override readonly createSimilarButtonOnFailedRoom = false;
  protected override readonly connectArrow = false;

  /** Only when the list mixes owners, which is when acloud has not said who you are. */
  @Input() showOwner = false;

  /**
   * One small meter per reported metric. The figure only shows once the metric
   * is almost full (the bar is amber then); below that the numbers are in the
   * tooltip. Without a known limit there is no bar, so the value is spelled out.
   */
  readonly usageMeters = computed(() =>
    this.reportedUsage().map((metric) => ({
      label: metric.label,
      short: SHORT_USAGE_LABEL[metric.label] ?? metric.label,
      metric,
      figure:
        metric.usedFraction === null
          ? metric.text
          : metric.tone === 'warning'
            ? `${Math.round(metric.usedFraction * 100)}%`
            : null,
    })),
  );

  /** The exact numbers of all three meters, for the tooltip on the group. */
  readonly usageTooltip = computed(() =>
    this.reportedUsage()
      .map((metric) => `${metric.label} ${metric.text}`)
      .join(' · '),
  );
}
