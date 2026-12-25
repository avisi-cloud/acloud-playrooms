import { DestroyRef, Injectable, inject, signal } from '@angular/core';

/** Below this window width the sidebar is a strip of icons. Keep in step with `app-sidebar.css`. */
export const COMPACT_SHELL_MAX_WIDTH = 1099.98;

/** Whether the shell is in its narrow layout; the width alone decides, there is no setting. */
@Injectable({ providedIn: 'root' })
export class ShellLayoutService {
  private readonly query = window.matchMedia(`(max-width: ${COMPACT_SHELL_MAX_WIDTH}px)`);
  readonly compact = signal(this.query.matches);

  constructor() {
    const update = (event: MediaQueryListEvent): void => this.compact.set(event.matches);
    this.query.addEventListener('change', update);
    inject(DestroyRef).onDestroy(() => this.query.removeEventListener('change', update));
  }
}
