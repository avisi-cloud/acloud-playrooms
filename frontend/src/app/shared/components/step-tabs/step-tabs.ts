import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';

export interface StepTab {
  key: string;
  label: string;
  /** A dot after the label says the step holds values that differ from your defaults. */
  changed?: boolean;
}

/** Horizontal step tabs under a drawer header; the parent decides whether a tab may be left. */
@Component({
  selector: 'app-step-tabs',
  templateUrl: './step-tabs.html',
  styleUrl: './step-tabs.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StepTabsComponent {
  /** What the tabs are, said to a screen reader: the tabs name sections, not a path to walk. */
  @Input({ required: true }) label = '';
  @Input({ required: true }) steps: StepTab[] = [];
  @Input() activeIndex = 0;
  @Output() stepSelect = new EventEmitter<number>();
}
