import { Component, computed, inject } from '@angular/core';
import { PageHeadingDirective } from '../../../../shared/directives/page-heading';
import { AcloudSessionService } from '../../../../core/services/acloud-session';
import { IdleStopWarningService } from '../../../../core/services/idle-stop-warning';
import { DesktopNotificationsService } from '../../../../core/services/desktop-notifications';
import { DockBadge } from '../../../../shared/models';
import { FormsModule } from '@angular/forms';
import { SelectModule } from 'primeng/select';
import { ToggleSwitchModule } from 'primeng/toggleswitch';

@Component({
  selector: 'app-notifications-settings',
  imports: [PageHeadingDirective, FormsModule, SelectModule, ToggleSwitchModule],
  templateUrl: './notifications.html',
  styleUrl: '../settings/settings-sections.css',
})
export class NotificationsSettingsComponent {
  readonly desktop = inject(DesktopNotificationsService);
  readonly idleStopWarning = inject(IdleStopWarningService);
  private readonly session = inject(AcloudSessionService);
  /** An acloud older than 0.42.0-beta.3 has no idle stop: rooms just keep running. */
  readonly idleStopMissing = computed(
    () => this.session.featureSupport('IdleStop')?.Available === false,
  );
  readonly dockBadgeOptions: { label: string; value: DockBadge }[] = [
    { label: 'Failed rooms', value: 'failed' },
    { label: 'Running rooms', value: 'running' },
    { label: 'Off', value: 'off' },
  ];
}
