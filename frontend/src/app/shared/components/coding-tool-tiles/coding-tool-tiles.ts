import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';
import type { ImageEntry } from '../../models';
import { ChoiceTile, ChoiceTilesComponent } from '../choice-tiles/choice-tiles';

const OTHER_IMAGE = '\u0000other-image';
const TILES_BEFORE_OTHER = 3;

/** The coding tool as tiles: the first images of the catalog, then Other image, which shows the whole catalog and the registry field. */
@Component({
  selector: 'app-coding-tool-tiles',
  imports: [ChoiceTilesComponent],
  templateUrl: './coding-tool-tiles.html',
  styleUrl: './coding-tool-tiles.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CodingToolTilesComponent {
  readonly images = input.required<ImageEntry[]>();
  /** The image alias, or a registry path typed under "Other image". */
  readonly image = model.required<string>();
  /** The id of the heading that names this group. */
  readonly labelledBy = input.required<string>();
  /** The id of the registry field, so a page can point a label or an error at it. */
  readonly registryInputId = input('coding-tool-image');
  readonly describedBy = input<string | null>(null);
  /** The image a playroom runs now, when editing one: it gets "In use now" and is always a tile. */
  readonly inUseImage = input<string | null>(null);
  /** Create marks the default; Edit marks what is in use instead. */
  readonly markDefault = input(true);
  readonly otherOpen = signal(false);
  readonly otherPanelId = 'coding-tool-other-panel';

  /** What is in use, then the user's default, so both are always tiles. */
  readonly tileImages = computed(() => {
    const inUse = this.inUseImage();
    const ranked = (entry: ImageEntry): number =>
      entry.Name === inUse ? 0 : this.markDefault() && entry.IsDefault ? 1 : 2;
    return [...this.images()]
      .map((entry, index) => ({ entry, index }))
      .sort((a, b) => ranked(a.entry) - ranked(b.entry) || a.index - b.index)
      .map(({ entry }) => entry)
      .slice(0, TILES_BEFORE_OTHER);
  });

  readonly otherIsChosen = computed(
    () => !this.tileImages().some((entry) => entry.Name === this.image()),
  );

  readonly panelShown = computed(() => this.otherOpen() || this.otherIsChosen());

  readonly tiles = computed<ChoiceTile[]>(() => [
    ...this.tileImages().map((entry) => ({
      value: entry.Name,
      title: entry.Name,
      details: [
        ...(entry.Name === this.inUseImage() ? [{ text: 'In use now' }] : []),
        ...(this.markDefault() && entry.IsDefault ? [{ text: 'Your default' }] : []),
        ...(entry.RequiresPrivileged
          ? [{ text: 'Needs privileged', tone: 'warning' as const }]
          : []),
      ],
    })),
    {
      value: OTHER_IMAGE,
      title: 'Other image…',
      details: [
        {
          text: this.otherIsChosen() && this.image() ? this.image() : 'Registry path',
          truncate: true,
        },
      ],
      controls: this.panelShown() ? this.otherPanelId : undefined,
    },
  ]);

  readonly checked = computed(() => (this.otherIsChosen() ? OTHER_IMAGE : this.image()));

  chooseTile(value: string): void {
    if (value === OTHER_IMAGE) {
      this.otherOpen.set(true);
      return;
    }
    this.otherOpen.set(false);
    this.image.set(value);
  }

  chooseFromCatalog(name: string): void {
    this.image.set(name);
  }

  typeRegistryPath(path: string): void {
    this.image.set(path);
  }
}
