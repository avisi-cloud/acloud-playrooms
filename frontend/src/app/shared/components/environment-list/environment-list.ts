import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import { EnvironmentService } from '../../../core/services/environment';
import { wailsApi } from '../../../core/services/wails-api';
import { PLAYROOM_OPTION_TEXTS } from '../../data';
import { InfoTipComponent } from '../info-tip/info-tip';
import { entriesWithoutBlanks, formValuesOfEntries } from '../token-list-editor/token-list-editor';

export type EnvironmentEntry =
  { kind: 'from-your-mac'; key: string } | { kind: 'with-value'; key: string; value: string };

/** A bare KEY is passed from your Mac; KEY=VALUE sets the value in the form. */
export function environmentEntryOf(entry: string): EnvironmentEntry {
  const separator = entry.indexOf('=');
  if (separator < 0) return { kind: 'from-your-mac', key: entry.trim() };
  return {
    kind: 'with-value',
    key: entry.slice(0, separator).trim(),
    value: entry.slice(separator + 1),
  };
}

type Presence = 'set' | 'not-set';

/** Environment variables of a playroom as one list of rows, with an input as the last row. */
@Component({
  selector: 'app-environment-list',
  imports: [InfoTipComponent],
  templateUrl: './environment-list.html',
  styleUrl: './environment-list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnvironmentListComponent {
  readonly values = model.required<string[]>();
  /** The key the chosen image needs, which gets a tag; undefined when it needs none. */
  readonly imageApiKey = input<string>();
  readonly imageApiKeyTag = input('');
  readonly optionTexts = PLAYROOM_OPTION_TEXTS;
  /** What your Mac says about each bare key; a key whose check failed is absent, never shown as set. */
  readonly presenceOfKey = signal<Record<string, Presence>>({});
  private readonly environment = inject(EnvironmentService);

  constructor() {
    effect((onCleanup) => {
      const keys = entriesWithoutBlanks(this.values())
        .map(environmentEntryOf)
        .filter((entry) => entry.kind === 'from-your-mac')
        .map((entry) => entry.key);
      const readShell = this.environment.readVariablesFromLoginShell();
      if (!keys.length) {
        this.presenceOfKey.set({});
        return;
      }
      let active = true;
      const timer = setTimeout(() => {
        wailsApi
          .getEnvironmentPresence(keys, readShell)
          .then((presence) => {
            if (!active) return;
            this.presenceOfKey.set(
              Object.fromEntries(
                presence.map((item) => [item.Key, item.Set ? 'set' : 'not-set'] as const),
              ),
            );
          })
          .catch((error) => {
            console.warn('Could not check which variables are set on your Mac.', error);
            if (active) this.presenceOfKey.set({});
          });
      }, 250);
      onCleanup(() => {
        active = false;
        clearTimeout(timer);
      });
    });
  }

  rows(): { entry: string; parsed: EnvironmentEntry }[] {
    return entriesWithoutBlanks(this.values()).map((entry) => ({
      entry,
      parsed: environmentEntryOf(entry),
    }));
  }

  addFrom(input: HTMLInputElement): void {
    const added = input.value.trim();
    input.value = '';
    if (!added) return;
    this.values.set(formValuesOfEntries([...entriesWithoutBlanks(this.values()), added]));
  }

  remove(index: number): void {
    this.values.set(
      formValuesOfEntries(entriesWithoutBlanks(this.values()).filter((_, i) => i !== index)),
    );
  }
}
