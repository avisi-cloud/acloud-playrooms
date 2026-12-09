import { Component, inject } from '@angular/core';
import { PageHeadingDirective } from '../../../../shared/directives/page-heading';
import { FieldDescriptionDirective } from '../../../../shared/directives/field-description';
import { MenuBarService } from '../../../../core/services/menu-bar';
import { FormsModule } from '@angular/forms';
import { SelectModule } from 'primeng/select';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { PlayroomStateService } from '../../../../core/services/playroom-state';
import type { PreferredAction, ThemePreference } from '../../../../shared/models';

@Component({
  selector: 'app-general-settings',
  imports: [
    PageHeadingDirective,
    FieldDescriptionDirective,
    FormsModule,
    SelectModule,
    ToggleSwitchModule,
  ],
  templateUrl: './general.html',
  styleUrls: ['../settings/settings-sections.css', './general.css'],
})
export class GeneralSettingsComponent {
  readonly menuBar = inject(MenuBarService);
  readonly preferredActionOptions: { label: string; value: PreferredAction }[] = [
    { label: 'Connect', value: 'connect' },
    { label: 'Open in editor', value: 'open' },
    { label: 'Nothing', value: 'nothing' },
  ];
  readonly state = inject(PlayroomStateService);
  readonly themeOptions: { label: string; value: ThemePreference; icon: string }[] = [
    { label: 'Light', value: 'light', icon: 'pi-sun' },
    { label: 'Dark', value: 'dark', icon: 'pi-moon' },
    { label: 'System', value: 'system', icon: 'pi-desktop' },
  ];
}
