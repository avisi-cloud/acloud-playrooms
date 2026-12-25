import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { PLAYROOM_SIZE_LABELS } from '../../data/playroom-sizes';
import type { PlayroomResources, PlayroomSize } from '../../models/playroom';
import { resourcesOfSize, sizeTileLines } from '../../utils/playroom-size';
import { ChoiceTile, ChoiceTilesComponent } from '../choice-tiles/choice-tiles';

const SIZES_IN_ORDER: PlayroomSize[] = ['defaults', 'small', 'medium', 'max', 'custom'];

/** The sizes as tiles that show their values, so they can be compared without clicking. */
@Component({
  selector: 'app-size-tiles',
  imports: [ChoiceTilesComponent],
  templateUrl: './size-tiles.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SizeTilesComponent {
  /** The chosen size, read from the four values by the page. */
  readonly size = input.required<PlayroomSize>();
  /** The values Your default stands for. */
  readonly yourDefaults = input.required<PlayroomResources>();
  /** The values now in the form, shown on the Custom tile while it is chosen. */
  readonly current = input.required<PlayroomResources>();
  /** The id of the heading that names this group. */
  readonly labelledBy = input.required<string>();
  readonly describedBy = input<string | null>(null);
  readonly sizeChange = output<PlayroomSize>();

  readonly tiles = computed<ChoiceTile[]>(() =>
    SIZES_IN_ORDER.map((size) => ({
      value: size,
      title: PLAYROOM_SIZE_LABELS[size],
      details: this.linesOf(size).map((text) => ({ text })),
    })),
  );

  private linesOf(size: PlayroomSize): string[] {
    if (size === 'custom') {
      return this.size() === 'custom' ? sizeTileLines(size, this.current()) : ['Set your own'];
    }
    return sizeTileLines(size, resourcesOfSize(size, this.yourDefaults()));
  }

  choose(value: string): void {
    this.sizeChange.emit(value as PlayroomSize);
  }
}
