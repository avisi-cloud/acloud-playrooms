import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { AcloudSessionService } from '../../../../core/services/acloud-session';
import { SettingsFileService } from '../../../../core/services/settings-file';
import { OverlayFocusDirective } from '../../../../shared/directives';
import { SETTINGS_CATEGORIES } from '../../settings-categories';

@Component({
  selector: 'app-settings-page',
  imports: [
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    ButtonModule,
    DialogModule,
    OverlayFocusDirective,
  ],
  templateUrl: './settings.html',
  styleUrl: './settings.css',
})
export class SettingsPageComponent {
  private readonly session = inject(AcloudSessionService);
  readonly categories = Object.entries(SETTINGS_CATEGORIES).map(([path, label]) => ({
    path,
    label,
  }));
  readonly settingsFile = inject(SettingsFileService);
  readonly applyLabel = computed(() => {
    const count = this.settingsFile.pendingImport()?.changes.length ?? 0;
    return count === 1 ? 'Apply 1 change' : `Apply ${count} changes`;
  });

  async applyImport(): Promise<void> {
    const toolPathsChanged = this.settingsFile
      .pendingImport()
      ?.changes.some(({ section }) => section === 'Tool paths');
    await this.settingsFile.applyPendingImport();
    if (toolPathsChanged) await this.session.loadInstallationFacts();
  }
}
