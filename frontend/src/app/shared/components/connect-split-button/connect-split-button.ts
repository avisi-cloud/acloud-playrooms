import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { MenuItem } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { MenuModule } from 'primeng/menu';
import { DescribedMenuItemComponent } from '../described-menu-item/described-menu-item';

/**
 * Connect with the other ways to connect behind its arrow. PrimeNG's split button cannot show a
 * description under a menu item, so this is the same pair of buttons with a menu that can.
 */
@Component({
  selector: 'app-connect-split-button',
  imports: [ButtonModule, MenuModule, DescribedMenuItemComponent],
  templateUrl: './connect-split-button.html',
  styleUrl: './connect-split-button.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectSplitButtonComponent {
  readonly label = input.required<string>();
  readonly buttonAriaLabel = input.required<string>();
  readonly arrowAriaLabel = input.required<string>();
  readonly items = input.required<MenuItem[]>();
  /** Extra classes for both buttons, so a card can size them like its other buttons. */
  readonly buttonClass = input('');
  readonly connect = output<void>();
  readonly menuOpen = signal(false);
}
