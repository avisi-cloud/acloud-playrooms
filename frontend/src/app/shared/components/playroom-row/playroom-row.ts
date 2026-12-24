import { TooltipModule } from 'primeng/tooltip';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { MenuModule } from 'primeng/menu';
import { PlayroomCardComponent } from '../playroom-card/playroom-card';
import { PlayroomStatusChipComponent } from '../playroom-status-chip/playroom-status-chip';

// Inherit the card's inputs, outputs and interactions so both views keep identical actions.
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- Keep native table row semantics.
  selector: 'tr[app-playroom-row]',
  imports: [TooltipModule, CommonModule, ButtonModule, MenuModule, PlayroomStatusChipComponent],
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

  /** One entry per mapping, so a mapping like "8080 → 80" never splits across lines. */
  portMappings(): string[] {
    return this.room.ports ? this.room.ports.split(', ') : [];
  }
}
