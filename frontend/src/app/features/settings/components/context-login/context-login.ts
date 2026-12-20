import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { AcloudSessionService } from '../../../../core/services/acloud-session';
import { CliConsoleService } from '../../../../core/services/cli-console';
import {
  ContextLoginDialogService,
  type ContextLoginRequest,
} from '../../../../core/services/context-login-dialog';
import { ScopeService } from '../../../../core/services/scope';
import { ToastService } from '../../../../core/services/toast';
import {
  wailsApi,
  type ContextOptions,
  type LoginOptions,
} from '../../../../core/services/wails-api';
import { OverlayFocusDirective } from '../../../../shared/directives';
import { describeError } from '../../../../shared/utils';

type SignInMethod = 'browser' | 'token';

@Component({
  selector: 'app-context-login',
  imports: [FormsModule, ButtonModule, DialogModule, InputTextModule, OverlayFocusDirective],
  templateUrl: './context-login.html',
  styleUrl: './context-login.css',
})
export class ContextLoginComponent {
  private readonly dialog = inject(ContextLoginDialogService);
  private readonly session = inject(AcloudSessionService);
  private readonly scope = inject(ScopeService);
  private readonly console = inject(CliConsoleService);
  private readonly notify = inject(ToastService);
  private readonly router = inject(Router);

  readonly request = this.dialog.request.asReadonly();
  readonly title = computed(() =>
    this.request()?.kind === 'token' ? 'Set personal access token' : 'Add context',
  );
  readonly canChoosePlainText = computed(
    () => this.session.featureSupport('CredentialStore')?.Available === true,
  );
  readonly submitting = signal(false);
  readonly status = signal('');
  readonly failure = signal('');
  context: ContextOptions = {
    Name: '',
    Organisation: '',
    APIURL: '',
    IssuerURL: '',
    ClientID: '',
    HTTPProxy: '',
  };
  method: SignInMethod = 'browser';
  token = '';
  insecureStorage = false;

  usesToken(request: ContextLoginRequest): boolean {
    return request.kind === 'token' || this.method === 'token';
  }

  close(): void {
    if (this.submitting()) return;
    this.dialog.request.set(null);
    this.context = {
      Name: '',
      Organisation: '',
      APIURL: '',
      IssuerURL: '',
      ClientID: '',
      HTTPProxy: '',
    };
    this.method = 'browser';
    this.token = '';
    this.insecureStorage = false;
    this.status.set('');
    this.failure.set('');
  }

  async submit(request: ContextLoginRequest): Promise<void> {
    if (this.submitting() || this.scope.switching() || this.session.signingInOrOut()) return;
    const token = this.usesToken(request) ? this.token.trim() : '';
    if (this.usesToken(request) && !token) return;
    const name = this.context.Name.trim();
    const organisation = this.context.Organisation.trim();
    if (request.kind === 'add' && (!name || !organisation)) return;

    const options: Partial<LoginOptions> = {
      InsecureStorage: this.canChoosePlainText() && this.insecureStorage,
      ...(request.kind === 'add'
        ? { NewContext: { ...this.context, Name: name, Organisation: organisation } }
        : { ExistingContext: request.context }),
    };
    this.failure.set('');
    this.submitting.set(true);
    let operationId = '';
    let succeeded = false;
    try {
      if (token) {
        this.session.markSigningInOrOut(true);
        this.status.set('Saving personal access token…');
        await this.console.run('Setting personal access token', (id) => {
          operationId = id;
          return wailsApi.loginWithToken(id, options, token);
        });
      } else {
        const signedIn = await this.session.signInThroughTerminal(
          () => this.status.set('Complete the login in your terminal.'),
          options,
        );
        if (!signedIn) throw new Error('acloud did not report saved credentials.');
        this.session.markSigningInOrOut(true);
      }

      succeeded = true;
      if (request.kind === 'add') this.scope.forgetEverythingBelongingToPreviousScope();
      await this.scope.loadContextAndOrganisation();
      if (request.kind === 'add' && this.scope.currentContext() !== name) {
        const result = await this.scope.switchToContext(name);
        if (!result?.succeeded) {
          this.notify.failure(
            `Added context "${name}" but could not switch to it`,
            result?.errorMessage,
          );
          return;
        }
      }
      await this.session.refreshSignedInUser();
      this.notify.toast(
        request.kind === 'add' ? `Added context "${name}"` : 'Personal access token set',
        'ok',
        operationId,
      );
      if (request.kind === 'add' && !this.router.url.startsWith('/settings')) {
        await this.router.navigate(['/playhouse']);
      }
    } catch (error) {
      this.failure.set(describeError(error));
    } finally {
      this.submitting.set(false);
      this.session.markSigningInOrOut(false);
      this.status.set('');
      if (succeeded) this.close();
    }
  }
}
