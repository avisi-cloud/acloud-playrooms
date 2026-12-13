import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import type { ImageEntry } from '../../models';

/** The coding tool of a playroom as a small chip: the image alias, and the choices of the catalog in a panel under it. */
@Component({
  selector: 'app-coding-tool-chip',
  templateUrl: './coding-tool-chip.html',
  styleUrl: './coding-tool-chip.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CodingToolChipComponent {
  readonly images = input.required<ImageEntry[]>();
  /** The image alias, or a registry path typed under "Other image". */
  readonly image = model.required<string>();
  readonly open = signal(false);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Escape closes the choices first; only a second Escape reaches the drawer behind them. */
  closeChoicesOnEscape(event: Event): void {
    if (!this.open()) return;
    event.stopPropagation();
    this.open.set(false);
  }

  chooseImage(name: string): void {
    this.image.set(name);
    this.open.set(false);
  }

  typeOtherImage(path: string): void {
    this.image.set(path);
  }

  @HostListener('document:click', ['$event'])
  closeChoicesOnOutsideClick(event: MouseEvent): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node))
      this.open.set(false);
  }
}
