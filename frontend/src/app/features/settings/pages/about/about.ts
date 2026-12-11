import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { PageHeadingDirective } from '../../../../shared/directives/page-heading';
import { EveningStopService } from '../../../../core/services/evening-stop';
import { UpdatesService } from '../../../../core/services/updates';
import { SettingsFileService } from '../../../../core/services/settings-file';
import { AcloudSessionService } from '../../../../core/services/acloud-session';
import { ToastService } from '../../../../core/services/toast';
import { wailsApi } from '../../../../core/services/wails-api';
import { RELEASE_STAGE } from '../../../../shared/data';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { ToggleSwitchModule } from 'primeng/toggleswitch';

@Component({
  selector: 'app-about-settings',
  imports: [PageHeadingDirective, FormsModule, ToggleSwitchModule, ButtonModule],
  templateUrl: './about.html',
  styleUrls: ['../settings/settings-sections.css', './about.css'],
})
export class AboutSettingsComponent implements OnInit {
  private readonly schedule = inject(EveningStopService);
  private readonly notify = inject(ToastService);
  readonly session = inject(AcloudSessionService);
  readonly updates = inject(UpdatesService);
  readonly settingsFile = inject(SettingsFileService);
  readonly appVersion = signal('');
  readonly releaseStage = RELEASE_STAGE;
  readonly settingsFileBusy = computed(
    () => this.settingsFile.busy() || (!this.schedule.settings() && !this.schedule.error()),
  );

  ngOnInit(): void {
    void wailsApi.getAppVersion().then(
      (version) => this.appVersion.set(version),
      (error: unknown) => console.warn('Could not read app version', error),
    );
  }

  async openFeedbackPage(event: MouseEvent): Promise<void> {
    event.preventDefault();
    try {
      await wailsApi.openUrlInDefaultBrowser(this.releaseStage.feedbackUrl);
    } catch (error) {
      this.notify.failure('Could not open GitHub', error);
    }
  }
}
