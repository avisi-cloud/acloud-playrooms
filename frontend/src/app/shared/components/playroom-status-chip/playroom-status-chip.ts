import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TooltipModule } from 'primeng/tooltip';
import { STATUS } from '../../data/status';
import { Playroom } from '../../models';
import { statusIconClass, statusLabel, statusTooltip } from '../../utils/playroom-display';

@Component({
  selector: 'app-playroom-status-chip',
  imports: [TooltipModule],
  template: `
    <span
      class="status-chip"
      [class]="tone()"
      [pTooltip]="tooltip()"
      tooltipEvent="both"
      tabindex="0"
      ><i [class]="icon()" aria-hidden="true"></i>{{ label() }}</span
    >
  `,
  styleUrl: './playroom-status-chip.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.on-dark]': 'onDark()' },
})
export class PlayroomStatusChipComponent {
  readonly room = input.required<Playroom>();
  readonly onDark = input(false);

  readonly tone = computed(() => STATUS[this.room().status].tone);
  readonly label = computed(() => statusLabel(this.room()));
  readonly icon = computed(() => statusIconClass(this.room().status));
  readonly tooltip = computed(() => statusTooltip(this.room()));
}
