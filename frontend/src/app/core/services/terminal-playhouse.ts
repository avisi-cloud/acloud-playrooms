import { Injectable, inject, signal } from '@angular/core';
import { readCache, updateCache } from '../../shared/utils/cache';
import { PlayroomStateService } from './playroom-state';
import { wailsApi } from './wails-api';

/** Keeps this app's playhouse and the default playhouse of acloud in the terminal the same. */
@Injectable({ providedIn: 'root' })
export class TerminalPlayhouseService {
  private readonly state = inject(PlayroomStateService);
  private openedOnTerminalPlayhouse = false;

  readonly followTerminal = signal(readCache().followTerminalPlayhouse);

  setFollowTerminal(value: boolean): void {
    this.followTerminal.set(value);
    updateCache({ followTerminalPlayhouse: value });
  }

  /** Once per app start, so a playhouse chosen in the terminal wins over the one remembered here. */
  async openOnTerminalPlayhouse(): Promise<void> {
    if (this.openedOnTerminalPlayhouse) return;
    this.openedOnTerminalPlayhouse = true;
    if (!this.followTerminal()) return;
    try {
      const slug = await wailsApi.getCachedPlayhouse();
      if (slug) this.state.selectPlayhouse(slug);
    } catch (error) {
      console.error('Could not read the default playhouse of acloud', error);
    }
  }

  /** The user picked this playhouse. Skips acloud when it already has it, as setting it clears the cached playroom. */
  async choose(slug: string): Promise<void> {
    this.state.selectPlayhouse(slug);
    if (!slug || !this.followTerminal()) return;
    try {
      if ((await wailsApi.getCachedPlayhouse()) === slug) return;
      await wailsApi.usePlayhouse(slug);
    } catch (error) {
      console.error('Could not set the default playhouse of acloud', error);
    }
  }
}
