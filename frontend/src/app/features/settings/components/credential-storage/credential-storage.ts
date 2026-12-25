import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { AcloudSessionService } from '../../../../core/services/acloud-session';
import { CliConsoleService } from '../../../../core/services/cli-console';
import { ScopeService } from '../../../../core/services/scope';
import { ToastService } from '../../../../core/services/toast';
import {
  wailsApi,
  type CredentialStorageKind,
  type CredentialStorageOverview,
} from '../../../../core/services/wails-api';
import { OverlayFocusDirective } from '../../../../shared/directives';
import { describeError } from '../../../../shared/utils';

const storageLabels: Record<CredentialStorageKind, string> = {
  '': 'Not reported',
  'credential-store': 'Credential store',
  'plain-text': 'Plain text',
  'plain-text-by-choice': 'Plain text by choice',
  'signed-out': 'Signed out',
  unknown: 'Not reported',
};

@Component({
  selector: 'app-credential-storage',
  imports: [ButtonModule, DialogModule, OverlayFocusDirective],
  templateUrl: './credential-storage.html',
  styleUrls: ['../../pages/settings/settings-sections.css', './credential-storage.css'],
})
export class CredentialStorageComponent {
  private readonly scope = inject(ScopeService);
  private readonly session = inject(AcloudSessionService);
  private readonly console = inject(CliConsoleService);
  private readonly notify = inject(ToastService);

  readonly overview = signal<CredentialStorageOverview | null>(null);
  readonly loading = signal(false);
  readonly warningLines = signal<string[]>([]);
  readonly failure = signal('');
  readonly moving = signal(false);
  readonly confirming = signal(false);
  readonly storageLabels = storageLabels;
  readonly canMove = computed(
    () =>
      this.overview() !== null &&
      !this.failure() &&
      !this.loading() &&
      !this.moving() &&
      !this.scope.switching() &&
      !this.session.signingInOrOut(),
  );
  private readSequence = 0;

  constructor() {
    effect(() => {
      this.scope.contexts();
      untracked(() => void this.reload());
    });
  }

  async reload(): Promise<void> {
    const sequence = ++this.readSequence;
    this.loading.set(true);
    this.failure.set('');
    try {
      const overview = await wailsApi.getCredentialStorage();
      if (sequence === this.readSequence) this.overview.set(overview);
    } catch (error) {
      if (sequence === this.readSequence) this.failure.set(describeError(error));
    } finally {
      if (sequence === this.readSequence) this.loading.set(false);
    }
  }

  async moveCredentials(): Promise<void> {
    if (!this.confirming() || !this.canMove()) return;
    this.confirming.set(false);
    this.moving.set(true);
    this.warningLines.set([]);
    let operationId = '';
    try {
      const warnings = await this.console.run(
        'Moving credentials to the credential store',
        (id) => {
          operationId = id;
          return wailsApi.moveCredentialsToSystemStore(id);
        },
      );
      this.warningLines.set(warnings);
      this.notify.toast('Credential storage updated', 'ok', operationId);
    } catch (error) {
      this.notify.failure('Could not move all credentials', error, operationId);
    } finally {
      await this.reload();
      this.moving.set(false);
    }
  }
}
