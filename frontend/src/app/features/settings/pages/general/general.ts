import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { PageHeadingDirective } from '../../../../shared/directives/page-heading';
import { FieldDescriptionDirective } from '../../../../shared/directives/field-description';
import { MenuBarService } from '../../../../core/services/menu-bar';
import { FormsModule } from '@angular/forms';
import { SelectModule } from 'primeng/select';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { PlayroomStateService } from '../../../../core/services/playroom-state';
import { ToastService } from '../../../../core/services/toast';
import { wailsApi } from '../../../../core/services/wails-api';
import type { OpenAtLoginState, PreferredAction, ThemePreference } from '../../../../shared/models';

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
export class GeneralSettingsComponent implements OnInit {
  private readonly notify = inject(ToastService);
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
  /** Not reported until macOS answers; the user can also change it in System Settings. */
  readonly openAtLogin = signal<OpenAtLoginState>('not-reported');
  readonly savingOpenAtLogin = signal(false);
  readonly openAtLoginLabels: Record<OpenAtLoginState, string> = {
    on: 'On',
    off: 'Off',
    'requires-approval': 'Requires approval',
    'not-reported': 'Not reported',
  };
  readonly openAtLoginLabel = computed(() => this.openAtLoginLabels[this.openAtLogin()]);

  ngOnInit(): void {
    void this.readOpenAtLogin();
  }

  async setOpenAtLogin(open: boolean): Promise<void> {
    this.openAtLogin.set(open ? 'on' : 'off');
    this.savingOpenAtLogin.set(true);
    try {
      await wailsApi.setOpenAtLogin(open);
    } catch (error) {
      this.notify.failure(`Could not turn ${open ? 'on' : 'off'} Open at login`, error);
    }
    // Read back, because macOS can refuse or keep a different state.
    await this.readOpenAtLogin();
    this.savingOpenAtLogin.set(false);
  }

  private async readOpenAtLogin(): Promise<void> {
    try {
      this.openAtLogin.set(await wailsApi.getOpenAtLogin());
    } catch (error) {
      // The Go side reports an unreadable state as a value; this only covers a failed call.
      this.openAtLogin.set('not-reported');
      console.warn('Could not read Open at login', error);
    }
  }
}
