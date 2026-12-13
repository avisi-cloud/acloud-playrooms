import { ChangeDetectionStrategy, Component, Input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { InfoTipComponent } from '../info-tip/info-tip';

/** One row of a switch list: the label on the left, then the ⓘ and the switch, as on the Settings pages. */
@Component({
  selector: 'app-switch-row',
  imports: [FormsModule, ToggleSwitchModule, InfoTipComponent],
  templateUrl: './switch-row.html',
  styleUrl: './switch-row.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SwitchRowComponent {
  readonly checked = model(false);
  @Input({ required: true }) inputId = '';
  @Input({ required: true }) label = '';
  /** What the switch does, behind an ⓘ; nothing when empty. */
  @Input() tip = '';
  @Input() disabled = false;
}
