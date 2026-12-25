import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { AcloudSessionService } from '../../../../core/services/acloud-session';
import { ContextLoginDialogService } from '../../../../core/services/context-login-dialog';
import { CliConsoleService } from '../../../../core/services/cli-console';
import { ScopeService } from '../../../../core/services/scope';
import { TerminalPlayhouseService } from '../../../../core/services/terminal-playhouse';
import { ToastService } from '../../../../core/services/toast';
import { wailsApi, type EphemeralShellValue } from '../../../../core/services/wails-api';
import { CredentialStorageComponent } from '../../components/credential-storage/credential-storage';
import { FieldDescriptionDirective } from '../../../../shared/directives/field-description';
import { NeedsAcloudHintComponent } from '../../../../shared/components/needs-acloud-hint/needs-acloud-hint';
import { PageHeadingDirective } from '../../../../shared/directives/page-heading';
import { copyToClipboard } from '../../../../shared/utils/clipboard';

type EphemeralShellScope = 'all-contexts' | 'this-context';
type EphemeralShellChoice = Exclude<EphemeralShellValue, 'unset'>;

@Component({
  selector: 'app-acloud-settings',
  imports: [
    PageHeadingDirective,
    FormsModule,
    ButtonModule,
    SelectModule,
    CredentialStorageComponent,
    ToggleSwitchModule,
    FieldDescriptionDirective,
    NeedsAcloudHintComponent,
  ],
  templateUrl: './acloud.html',
  styleUrls: ['../settings/settings-sections.css', './acloud.css'],
})
export class AcloudSettingsComponent {
  readonly session = inject(AcloudSessionService);
  readonly contextLogin = inject(ContextLoginDialogService);
  private readonly scope = inject(ScopeService);
  private readonly console = inject(CliConsoleService);
  private readonly notify = inject(ToastService);
  readonly terminalPlayhouse = inject(TerminalPlayhouseService);

  readonly version = this.session.version;
  readonly supportsConfigView = computed(
    () => this.session.featureSupport('CredentialStore')?.Available === true,
  );
  readonly configOutput = signal<string | null>(null);
  readonly loadingConfig = signal(false);

  readonly supportsEphemeralShell = computed(() => {
    const release = /^v?(\d+)\.(\d+)(?:\.\d+)?(?:[-+].+)?$/.exec(this.version());
    if (!release) return false;
    const major = Number(release[1]);
    return major > 0 || Number(release[2]) >= 41;
  });

  readonly selectedScope = signal<EphemeralShellScope>('all-contexts');
  readonly selectedValue = signal<EphemeralShellChoice | null>(null);
  readonly saving = signal(false);
  readonly contextName = this.scope.currentContext;

  readonly scopeOptions = computed(() => {
    const name = this.contextName();
    return [
      { label: 'All contexts', value: 'all-contexts' },
      {
        label: name ? `This context (${name})` : 'This context (name unavailable)',
        value: 'this-context',
        disabled: !name,
      },
    ] satisfies { label: string; value: EphemeralShellScope; disabled?: boolean }[];
  });

  readonly valueOptions: { label: string; value: EphemeralShellChoice }[] = [
    { label: 'Keep credentials in memory (default)', value: 'true' },
    { label: 'Write a kubeconfig to ~/.kube', value: 'false' },
  ];

  readonly canChange = computed(
    () =>
      this.supportsEphemeralShell() &&
      !this.saving() &&
      !this.scope.switching() &&
      (this.selectedScope() === 'all-contexts' || !!this.contextName()),
  );

  async viewConfig(): Promise<void> {
    if (!this.supportsConfigView() || this.loadingConfig()) return;
    this.configOutput.set(null);
    this.loadingConfig.set(true);
    try {
      this.configOutput.set(await wailsApi.viewAcloudConfig());
    } catch (error) {
      this.notify.failure('Could not view the acloud config', error);
    } finally {
      this.loadingConfig.set(false);
    }
  }

  async copyConfig(): Promise<void> {
    const output = this.configOutput();
    if (output === null) return;
    await copyToClipboard(output);
    this.notify.toast('Copied the acloud config', 'ok');
  }

  async openConfigInEditor(): Promise<void> {
    try {
      await wailsApi.openAcloudConfigInEditor();
    } catch (error) {
      this.notify.failure('Could not open the acloud config in an editor', error);
    }
  }

  async changeEphemeralShell(value: EphemeralShellValue | null): Promise<void> {
    if (value === null || !this.canChange()) return;
    const contextName = this.selectedScope() === 'this-context' ? this.contextName() : '';
    const summary = value === 'unset' ? 'Ephemeral shell reset' : 'Ephemeral shell updated';
    let operationId = '';
    this.saving.set(true);
    try {
      const command = await this.console.run(summary, (id) => {
        operationId = id;
        return wailsApi.updateEphemeralShell(id, value, contextName);
      });
      this.selectedValue.set(null);
      this.notify.show({ severity: 'success', summary, detail: command, data: { operationId } });
    } catch (error) {
      this.notify.failure('Could not update ephemeral shell', error, operationId);
    } finally {
      this.saving.set(false);
    }
  }
}
