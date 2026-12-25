import { TooltipModule } from 'primeng/tooltip';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { MenuModule } from 'primeng/menu';
import { DescribedMenuItemComponent } from '../described-menu-item/described-menu-item';
import { PlayroomCardComponent } from '../playroom-card/playroom-card';
import { PlayroomStatusChipComponent } from '../playroom-status-chip/playroom-status-chip';

/**
 * One line for a colleague's playroom: name, who and what, status, Connect.
 * Stop, Edit and Delete sit in the menu. It takes the card's inputs and
 * outputs, so the overview wires it like a card.
 */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- Keep native list item semantics.
  selector: 'li[app-playroom-colleague-row]',
  imports: [
    DescribedMenuItemComponent,
    TooltipModule,
    CommonModule,
    ButtonModule,
    MenuModule,
    PlayroomStatusChipComponent,
  ],
  templateUrl: './playroom-colleague-row.html',
  styleUrl: './playroom-colleague-row.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.stopped]': 'room.status === "stopped"',
    '[attr.aria-busy]': '!!pendingOperation',
  },
})
export class PlayroomColleagueRowComponent extends PlayroomCardComponent {
  protected override readonly runActionsInMenu = true;
  protected override readonly connectArrow = false;

  /** Who owns it; an owner acloud did not report stays "Not reported". */
  ownerText(): string {
    return this.room.owner ? this.room.owner.split('@')[0] : 'Not reported';
  }
}
