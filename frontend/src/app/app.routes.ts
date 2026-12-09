import { inject } from '@angular/core';
import { RedirectFunction, Router, Routes } from '@angular/router';
import { playhouseGuard } from './core/guards/playhouse-guard';
import { SetupService } from './core/services/setup';

import { HEALTH_CHECK_PATH, SETTINGS_CATEGORIES } from './features/settings/settings-categories';

function redirectToSettings(
  path: keyof typeof SETTINGS_CATEGORIES | typeof HEALTH_CHECK_PATH,
): RedirectFunction {
  return ({ queryParams, fragment }) =>
    inject(Router).createUrlTree(['/settings', ...path.split('/')], {
      queryParams,
      fragment: fragment ?? undefined,
    });
}

export const routes: Routes = [
  // The window opens on '' and nothing navigates there later, so this decides at launch only.
  { path: '', redirectTo: () => inject(SetupService).pathToOpenAtLaunch(), pathMatch: 'full' },
  {
    path: 'setup',
    title: 'Setup',
    loadComponent: () =>
      import('./features/setup/pages/setup/setup').then((module) => module.SetupPageComponent),
  },
  {
    path: 'playhouse',
    title: 'Playhouses',
    loadComponent: () =>
      import('./features/playhouse/pages/playhouse-select/playhouse-select').then(
        (module) => module.PlayhouseSelectPageComponent,
      ),
  },
  {
    path: 'playhouse/:identity',
    title: 'Playhouse details',
    loadComponent: () =>
      import('./features/playhouse/pages/playhouse-detail/playhouse-detail').then(
        (module) => module.PlayhouseDetailPageComponent,
      ),
  },
  {
    path: 'rooms',
    title: 'Playrooms',
    loadComponent: () =>
      import('./features/playroom/pages/rooms/rooms').then((module) => module.RoomsPageComponent),
    canActivate: [playhouseGuard],
  },
  {
    path: 'rooms/:name',
    title: 'Playrooms',
    loadComponent: () =>
      import('./features/playroom/pages/room-detail/room-detail').then(
        (module) => module.RoomDetailPageComponent,
      ),
    canActivate: [playhouseGuard],
  },
  { path: 'defaults', redirectTo: redirectToSettings('playrooms'), pathMatch: 'full' },
  {
    path: 'settings',
    loadComponent: () =>
      import('./features/settings/pages/settings/settings').then(
        (module) => module.SettingsPageComponent,
      ),
    children: [
      { path: '', redirectTo: redirectToSettings('general'), pathMatch: 'full' },
      { path: 'health', redirectTo: redirectToSettings(HEALTH_CHECK_PATH), pathMatch: 'full' },
      {
        path: 'general',
        title: `Settings — ${SETTINGS_CATEGORIES.general}`,
        loadComponent: () =>
          import('./features/settings/pages/general/general').then(
            (module) => module.GeneralSettingsComponent,
          ),
      },
      {
        path: 'notifications',
        title: `Settings — ${SETTINGS_CATEGORIES.notifications}`,
        loadComponent: () =>
          import('./features/settings/pages/notifications/notifications').then(
            (module) => module.NotificationsSettingsComponent,
          ),
      },
      {
        path: 'playrooms',
        title: `Settings — ${SETTINGS_CATEGORIES.playrooms}`,
        loadComponent: () =>
          import('./features/settings/pages/playrooms/playrooms').then(
            (module) => module.PlayroomsSettingsComponent,
          ),
      },
      {
        path: 'tools',
        title: `Settings — ${SETTINGS_CATEGORIES.tools}`,
        loadComponent: () =>
          import('./features/settings/pages/tools/tools').then(
            (module) => module.ToolsSettingsComponent,
          ),
      },
      {
        path: HEALTH_CHECK_PATH,
        title: 'Health check',
        loadComponent: () =>
          import('./features/settings/pages/health-check/health-check').then(
            (module) => module.HealthCheckPageComponent,
          ),
      },
      {
        path: 'acloud',
        title: `Settings — ${SETTINGS_CATEGORIES.acloud}`,
        loadComponent: () =>
          import('./features/settings/pages/acloud/acloud').then(
            (module) => module.AcloudSettingsComponent,
          ),
      },
      {
        path: 'about',
        title: `Settings — ${SETTINGS_CATEGORIES.about}`,
        loadComponent: () =>
          import('./features/settings/pages/about/about').then(
            (module) => module.AboutSettingsComponent,
          ),
      },
    ],
  },
  { path: '**', redirectTo: '/rooms' },
];
