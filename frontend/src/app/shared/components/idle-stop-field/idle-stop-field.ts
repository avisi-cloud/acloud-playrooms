import { Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { IDLE_TIMEOUT_PRESETS, PLAYROOM_OPTION_TEXTS } from '../../data/playroom-options';
import type { PlayhouseEntry } from '../../models/playhouse';
import { idleTimeoutProblem, sameIdleTimeout } from '../../utils/idle-timeout';
import { IdleStopLayoutHintComponent } from '../idle-stop-layout-hint/idle-stop-layout-hint';
import { InfoTipComponent } from '../info-tip/info-tip';

const CUSTOM_IDLE_TIMEOUT = 'custom';
type IdleTimeoutChoice =
  (typeof IDLE_TIMEOUT_PRESETS)[number]['value'] | typeof CUSTOM_IDLE_TIMEOUT;

@Component({
  selector: 'app-idle-stop-field',
  imports: [
    FormsModule,
    InputTextModule,
    SelectModule,
    InfoTipComponent,
    IdleStopLayoutHintComponent,
  ],
  templateUrl: './idle-stop-field.html',
  styleUrl: './idle-stop-field.css',
})
export class IdleStopFieldComponent {
  readonly inputId = input.required<string>();
  /** The playhouse the room runs on; its layout decides whether to explain the update. */
  readonly playhouse = input<PlayhouseEntry>();
  readonly timeout = input<string>();
  readonly disabledHint = input('');
  readonly showLabel = input(true);
  /** Shown while nothing is chosen: acloud then uses the configured default, or its own 1 hour. */
  readonly placeholder = input('Default (1 hour)');
  readonly timeoutChange = output<string>();

  readonly optionText = PLAYROOM_OPTION_TEXTS['idle-timeout'];
  readonly customChoice = CUSTOM_IDLE_TIMEOUT;
  readonly options = [...IDLE_TIMEOUT_PRESETS, { label: 'Custom', value: CUSTOM_IDLE_TIMEOUT }];
  private readonly customDraft = signal<string | undefined>(undefined);

  readonly selection = computed(() => {
    const timeout = this.timeout();
    if (timeout === undefined) return undefined;
    if (timeout === this.customDraft()) return CUSTOM_IDLE_TIMEOUT;
    return (
      IDLE_TIMEOUT_PRESETS.find((preset) => sameIdleTimeout(timeout, preset.value))?.value ??
      CUSTOM_IDLE_TIMEOUT
    );
  });
  readonly problem = computed(() =>
    this.disabledHint() ? '' : idleTimeoutProblem(this.timeout()),
  );

  choose(choice: IdleTimeoutChoice): void {
    if (choice === CUSTOM_IDLE_TIMEOUT) {
      this.setCustomTimeout('');
    } else {
      this.customDraft.set(undefined);
      this.timeoutChange.emit(choice);
    }
  }

  setCustomTimeout(timeout: string): void {
    this.customDraft.set(timeout);
    this.timeoutChange.emit(timeout);
  }
}
