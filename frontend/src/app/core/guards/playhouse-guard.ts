import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { PlayroomStateService } from '../services/playroom-state';
import { TerminalPlayhouseService } from '../services/terminal-playhouse';
import { wailsApi } from '../services/wails-api';

/** Only reads: writing the default playhouse back here would send a pick and its re-read round in circles. */
export const playhouseGuard: CanActivateFn = async () => {
  const state = inject(PlayroomStateService);
  const router = inject(Router);

  await inject(TerminalPlayhouseService).openOnTerminalPlayhouse();
  if (state.playhouse()) return true;

  try {
    const cached = await wailsApi.getCachedPlayhouse();
    if (cached) {
      state.selectPlayhouse(cached);
      return true;
    }
  } catch {
    // fall through to redirect
  }

  return router.createUrlTree(['/playhouse']);
};
