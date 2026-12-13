import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { InfoTipComponent } from '../info-tip/info-tip';

/** The entries of a form list without its blank rows; the form keeps one blank row when nothing is left. */
export function entriesWithoutBlanks(values: string[]): string[] {
  return values.map((value) => value.trim()).filter(Boolean);
}

export function formValuesOfEntries(entries: string[]): string[] {
  return entries.length ? entries : [''];
}

/** A list of short values as chips with one input after them: Enter or a comma adds, a chip's × removes. */
@Component({
  selector: 'app-token-list-editor',
  imports: [FormsModule, InfoTipComponent],
  templateUrl: './token-list-editor.html',
  styleUrl: './token-list-editor.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TokenListEditorComponent {
  readonly values = model.required<string[]>();
  readonly label = input.required<string>();
  /** The explanation behind the ⓘ beside the label. */
  readonly hint = input('');
  readonly inputId = input.required<string>();
  readonly placeholder = input('');
  /** What one entry is called, for the remove buttons: "Remove port 3000". */
  readonly itemLabel = input('value');
  /** Says what is wrong with an entry; undefined when it is fine. */
  readonly problemOf = input<(entry: string) => string | undefined>(() => undefined);
  /** An entry's one-click correction, when there is one. */
  readonly fixOf = input<(entry: string) => { label: string; entry: string } | undefined>(
    () => undefined,
  );

  readonly entries = computed(() => entriesWithoutBlanks(this.values()));
  readonly problems = computed(() =>
    this.entries().flatMap((entry) => {
      const message = this.problemOf()(entry);
      return message ? [{ entry, message, fix: this.fixOf()(entry) }] : [];
    }),
  );

  isProblem(entry: string): boolean {
    return this.problems().some((problem) => problem.entry === entry);
  }

  addEntriesFrom(input: HTMLInputElement): void {
    const added = input.value
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    input.value = '';
    if (!added.length) return;
    this.values.set(formValuesOfEntries([...this.entries(), ...added]));
  }

  removeEntry(entry: string): void {
    const index = this.entries().indexOf(entry);
    this.values.set(formValuesOfEntries(this.entries().filter((_, current) => current !== index)));
  }

  replaceEntry(entry: string, replacement: string): void {
    this.values.set(
      formValuesOfEntries(
        this.entries().map((current) => (current === entry ? replacement : current)),
      ),
    );
  }

  /** Backspace in the empty input takes the last chip back into it, so a typo is one key away. */
  takeLastEntryBack(input: HTMLInputElement): void {
    if (input.value || !this.entries().length) return;
    const last = this.entries().at(-1)!;
    this.removeEntry(last);
    input.value = last;
  }
}
