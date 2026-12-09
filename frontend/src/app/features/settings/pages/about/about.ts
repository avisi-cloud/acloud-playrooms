import { Component, computed, inject } from '@angular/core';
import { PageHeadingDirective } from '../../../../shared/directives/page-heading';
import { EveningStopService } from '../../../../core/services/evening-stop';
import { UpdatesService } from '../../../../core/services/updates';
import { SettingsFileService } from '../../../../core/services/settings-file';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { ToggleSwitchModule } from 'primeng/toggleswitch';

@Component({
  selector: 'app-about-settings',
  imports: [PageHeadingDirective, FormsModule, ToggleSwitchModule, ButtonModule],
  templateUrl: './about.html',
  styleUrls: ['../settings/settings-sections.css', './about.css'],
})
export class AboutSettingsComponent {
  private readonly schedule = inject(EveningStopService);
  readonly updates = inject(UpdatesService);
  readonly settingsFile = inject(SettingsFileService);
  readonly settingsFileBusy = computed(
    () => this.settingsFile.busy() || (!this.schedule.settings() && !this.schedule.error()),
  );
}
