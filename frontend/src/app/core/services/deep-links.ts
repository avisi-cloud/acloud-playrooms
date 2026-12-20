import { DestroyRef, Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import {
  HEALTH_CHECK_PATH,
  SETTINGS_CATEGORIES,
} from '../../features/settings/settings-categories';
import { CONNECT_PLAYROOM_QUERY_PARAM, CREATE_PLAYROOM_QUERY_PARAM } from '../../shared/data';
import { parseDeepLink } from '../../shared/utils/deep-link';
import { PlayroomStateService } from './playroom-state';
import { TerminalPlayhouseService } from './terminal-playhouse';
import { ScopeService } from './scope';
import { ToastService } from './toast';
import { wailsApi } from './wails-api';

const SETTINGS_DEEP_LINKS = new Map(
  [
    'defaults',
    'settings',
    'settings/health',
    `settings/${HEALTH_CHECK_PATH}`,
    ...Object.keys(SETTINGS_CATEGORIES).map((path) => `settings/${path}`),
  ].map((path) => [`acloud-playrooms://${path}`, `/${path}`]),
);

@Injectable({ providedIn: 'root' })
export class DeepLinksService {
  private readonly router = inject(Router);
  private readonly state = inject(PlayroomStateService);
  private readonly terminalPlayhouse = inject(TerminalPlayhouseService);
  private readonly scope = inject(ScopeService);
  private readonly notify = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private started = false;
  private request = 0;

  start(): void {
    if (this.started || this.destroyRef.destroyed) return;
    this.started = true;
    this.destroyRef.onDestroy(wailsApi.onDeepLink((url) => void this.open(url)));
  }

  async open(url: string): Promise<void> {
    const request = ++this.request;
    try {
      const settingsPath = SETTINGS_DEEP_LINKS.get(url);
      if (settingsPath) {
        await this.router.navigateByUrl(settingsPath);
        return;
      }
      const selection = this.state.captureSelection();
      const link = parseDeepLink(url);
      if (this.scope.switching())
        throw new Error(
          'Wait for the context or organisation switch to finish, then open the link again.',
        );
      const [context, organisation, playhouses] = await Promise.all([
        wailsApi.getCurrentContext(),
        wailsApi.getCurrentOrganisation(),
        wailsApi.listPlayhouses(),
      ]);
      if (request !== this.request || this.destroyRef.destroyed) return;
      if (
        !this.state.isCurrentSelection(selection) ||
        this.scope.switching() ||
        context !== this.scope.currentContext() ||
        organisation !== this.scope.currentOrganisation()
      )
        throw new Error('The current selection changed. Open the link again.');
      const target = link.action === 'playhouse' ? link.identity : link.playhouse;
      const available = playhouses.some(
        (playhouse) =>
          (link.action === 'playhouse' ? playhouse.Identity : playhouse.Slug) === target,
      );
      if (!context || !organisation || !available)
        throw new Error(
          `Playhouse "${target}" is not available in the current context and organisation. Choose the scope yourself, then open the link again.`,
        );
      if (link.action === 'playhouse') {
        await this.router.navigate(['/playhouse', link.identity]);
        return;
      }
      void this.terminalPlayhouse.choose(link.playhouse);
      await this.router.navigate(link.action === 'create' ? ['/rooms'] : ['/rooms', link.room], {
        queryParams:
          link.action === 'create'
            ? { [CREATE_PLAYROOM_QUERY_PARAM]: '1' }
            : link.action === 'connect'
              ? { [CONNECT_PLAYROOM_QUERY_PARAM]: '1' }
              : {},
      });
    } catch (error) {
      if (request === this.request) this.notify.failure('Could not open link', error);
    }
  }
}
