import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { TooltipModule } from 'primeng/tooltip';

let nextInfoTipNumber = 1;

/** The ⓘ next to a label: the explanation shows on hover and focus, and a screen reader reads it as the description. */
@Component({
  selector: 'app-info-tip',
  imports: [TooltipModule],
  templateUrl: './info-tip.html',
  styleUrl: './info-tip.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InfoTipComponent {
  @Input({ required: true }) label = '';
  @Input({ required: true }) text = '';
  readonly textId = `info-tip-text-${nextInfoTipNumber++}`;
}
