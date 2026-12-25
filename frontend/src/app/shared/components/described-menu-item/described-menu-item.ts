import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MenuItem } from 'primeng/api';

/** What the menu's `#item` template shows: the label, and a grey line under it that says what it does. */
@Component({
  selector: 'app-described-menu-item',
  template: `
    <a class="p-menu-item-link" tabindex="-1" [attr.title]="item().title">
      <span [class]="'p-menu-item-icon ' + item().icon"></span>
      <span class="menu-item-text">
        <span class="p-menu-item-label">{{ item().label }}</span>
        @if (item()['description']; as description) {
          <span class="menu-item-description">{{ description }}</span>
        }
      </span>
    </a>
  `,
  styles: `
    :host {
      display: contents;
    }
    .menu-item-text {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .menu-item-description {
      color: var(--tx-2);
      font-size: 11.5px;
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DescribedMenuItemComponent {
  readonly item = input.required<MenuItem>();
}
