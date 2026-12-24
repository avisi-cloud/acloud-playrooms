import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  input,
  output,
  viewChildren,
} from '@angular/core';

export interface ChoiceTileDetail {
  text: string;
  /** A warning is shown in the warning colour, so it reads as a warning without the colour alone. */
  tone?: 'warning';
  /** One line cut with an ellipsis, for text of any length such as a registry path. */
  truncate?: boolean;
}

export interface ChoiceTile {
  value: string;
  title: string;
  details: ChoiceTileDetail[];
  /** The id of a panel this tile opens, when choosing it shows more choices. */
  controls?: string;
}

/** A row of tiles that behaves as one radio group: one tab stop, arrow keys move and choose. */
@Component({
  selector: 'app-choice-tiles',
  templateUrl: './choice-tiles.html',
  styleUrl: './choice-tiles.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[style.--tile-count]': 'tiles().length' },
})
export class ChoiceTilesComponent {
  readonly tiles = input.required<ChoiceTile[]>();
  /** The value of the chosen tile, or null when no tile matches the current value. */
  readonly checked = input.required<string | null>();
  readonly labelledBy = input.required<string>();
  readonly describedBy = input<string | null>(null);
  readonly choose = output<string>();

  private readonly buttons = viewChildren<ElementRef<HTMLButtonElement>>('tileButton');

  /** Only one tile is a tab stop: the chosen one, or the first when none is chosen. */
  readonly tabStopValue = computed(() => {
    const tiles = this.tiles();
    const checked = this.checked();
    return tiles.some((tile) => tile.value === checked) ? checked : (tiles[0]?.value ?? null);
  });

  moveWithArrowKeys(event: KeyboardEvent, index: number): void {
    const count = this.tiles().length;
    const target = this.targetIndexOfKey(event.key, index, count);
    if (target === null) return;
    event.preventDefault();
    this.buttons()[target]?.nativeElement.focus();
    this.choose.emit(this.tiles()[target].value);
  }

  private targetIndexOfKey(key: string, index: number, count: number): number | null {
    switch (key) {
      case 'ArrowRight':
      case 'ArrowDown':
        return (index + 1) % count;
      case 'ArrowLeft':
      case 'ArrowUp':
        return (index - 1 + count) % count;
      case 'Home':
        return 0;
      case 'End':
        return count - 1;
      default:
        return null;
    }
  }
}
