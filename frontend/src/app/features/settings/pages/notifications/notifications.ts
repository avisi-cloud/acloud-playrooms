import { Component, inject } from '@angular/core';
import { PageHeadingDirective } from '../../../../shared/directives/page-heading';
import { IdleStopWarningService } from '../../../../core/services/idle-stop-warning';
import { EveningStopService } from '../../../../core/services/evening-stop';
import { InputTextModule } from 'primeng/inputtext';
import { DesktopNotificationsService } from '../../../../core/services/desktop-notifications';
import { DockBadge } from '../../../../shared/models';
import { FormsModule } from '@angular/forms';
import { SelectModule } from 'primeng/select';
import { ToggleSwitchModule } from 'primeng/toggleswitch';

@Component({
  selector: 'app-notifications-settings',
  imports: [PageHeadingDirective, FormsModule, InputTextModule, SelectModule, ToggleSwitchModule],
  templateUrl: './notifications.html',
  styleUrl: '../settings/settings-sections.css',
})
export class NotificationsSettingsComponent {
  readonly desktop = inject(DesktopNotificationsService);
  readonly idleStopWarning = inject(IdleStopWarningService);
  readonly schedule = inject(EveningStopService);
  readonly scheduleDays = [
    { label: 'Weekdays', value: 'weekdays' },
    { label: 'Every day', value: 'every-day' },
  ];
  readonly dockBadgeOptions: { label: string; value: DockBadge }[] = [
    { label: 'Failed rooms', value: 'failed' },
    { label: 'Running rooms', value: 'running' },
    { label: 'Off', value: 'off' },
  ];
}
