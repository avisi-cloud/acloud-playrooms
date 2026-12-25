import { TooltipModule } from 'primeng/tooltip';
import { UpdateNoticesComponent } from './shared/components/update-notices/update-notices';
import { IdleStopNoticesComponent } from './shared/components/idle-stop-notices/idle-stop-notices';
import { DeepLinksService } from './core/services/deep-links';
import { CommandPaletteComponent } from './shared/components/command-palette/command-palette';
import { ConnectWhenReadyWatcher } from './core/services/connect-when-ready-watcher';
import { DesktopNotificationsService } from './core/services/desktop-notifications';
import { MenuBarService } from './core/services/menu-bar';
import { DialogModule } from 'primeng/dialog';
import { ShortcutsService } from './core/services/shortcuts';
import { CommonModule } from '@angular/common';
import {
  Component,
  DestroyRef,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MenuItem, MessageService } from 'primeng/api';
import { MenuModule } from 'primeng/menu';
import { ToastModule } from 'primeng/toast';
import { DrawerModule } from 'primeng/drawer';
import { ButtonModule } from 'primeng/button';
import { OverlayFocusDirective } from './shared/directives';
import { ToastExpiryDirective } from './shared/directives/toast-expiry';
import { RELEASE_STAGE, SETUP_STEP_QUERY_PARAM } from './shared/data';
import { CliConsoleComponent } from './shared/components/cli-console/cli-console';
import { CredentialStoreHelpComponent } from './shared/components/credential-store-help/credential-store-help';
import { ContextLoginComponent } from './features/settings/components/context-login/context-login';
import { ContextLoginDialogService } from './core/services/context-login-dialog';
import { CredentialStoreHelpService } from './core/services/credential-store-help';
import type { LoginOptions } from './core/services/wails-api';
import { PlayroomStateService } from './core/services/playroom-state';
import { CliConsoleService } from './core/services/cli-console';
import { ToastService } from './core/services/toast';
import { PageLoadingService } from './core/services/page-loading';
import { AcloudSessionService } from './core/services/acloud-session';
import { ScopeService } from './core/services/scope';
import { ShellLayoutService } from './core/services/shell-layout';
import { SetupService } from './core/services/setup';
import { WindowChromeService } from './core/services/window-chrome';
import { PlayhouseChooserComponent } from './features/playhouse/components/playhouse-chooser/playhouse-chooser';
import { runtimeMode } from './core/development/runtime-mode';
import { TagModule } from 'primeng/tag';
import { wailsApi } from './core/services/wails-api';

/**
 * One full breath of the brand mark: the period of both animations in
 * `app.css`, which must stay in step with this number.
 */
export const BREATH_MS = 5600;

/** What the sidebar's "Working in" block can show; each state has its own action. */
export type CurrentScopeState = 'signed-out' | 'no-playhouse' | 'playhouse-selected';

/**
 * The application shell: the sidebar, the routed panel, and the coordination
 * between them. It holds no domain state of its own.
 */
@Component({
  selector: 'app-root',
  host: {
    '(document:visibilitychange)': 'updateMascotMotionForDocumentVisibility()',
  },
  // The sidebar has its own dark theme boundary, including when the workspace is light.
  imports: [
    TooltipModule,
    IdleStopNoticesComponent,
    UpdateNoticesComponent,
    CommandPaletteComponent,
    DialogModule,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    CommonModule,
    ToastModule,
    DrawerModule,
    ButtonModule,
    TagModule,
    OverlayFocusDirective,
    ToastExpiryDirective,
    MenuModule,
    CliConsoleComponent,
    PlayhouseChooserComponent,
    CredentialStoreHelpComponent,
    ContextLoginComponent,
  ],
  templateUrl: './app.html',
  // Component styles, split up rather than one 780-line stylesheet.
  styleUrls: ['./app.css', './app-sidebar.css', './app-toast.css', './app-main-panel.css'],
})
export class App implements OnInit {
  private readonly deepLinks = inject(DeepLinksService);
  private readonly desktopNotifications = inject(DesktopNotificationsService);
  private readonly connectWhenReadyWatcher = inject(ConnectWhenReadyWatcher);
  private readonly menuBar = inject(MenuBarService);
  readonly shortcuts = inject(ShortcutsService);
  private readonly contextLogin = inject(ContextLoginDialogService);
  readonly credentialStoreHelp = inject(CredentialStoreHelpService);
  readonly state = inject(PlayroomStateService);
  readonly console = inject(CliConsoleService);
  readonly pageLoading = inject(PageLoadingService);
  readonly session = inject(AcloudSessionService);
  readonly scope = inject(ScopeService);
  readonly layout = inject(ShellLayoutService);
  readonly releaseStage = RELEASE_STAGE;
  readonly dummyMode = runtimeMode.dummy;
  showPlayhouseChooser = false;
  readonly mascotMotionPaused = signal(document.hidden);
  readonly mascotCelebrating = signal(false);
  private readonly setup = inject(SetupService);
  private readonly windowChrome = inject(WindowChromeService);
  private readonly router = inject(Router);
  readonly notify = inject(ToastService);

  private readonly _shellBusy = signal<boolean>(false);
  private busyStartedAt = 0;
  private busyRelease: ReturnType<typeof setTimeout> | null = null;

  /**
   * What makes the brand mark breathe: a screen waiting for its first data, or
   * any command the user started. Held to the end of the breath — see BREATH_MS.
   */
  readonly shellBusy = this._shellBusy.asReadonly();

  updateMascotMotionForDocumentVisibility(): void {
    this.mascotMotionPaused.set(document.hidden);
  }

  readonly currentScopeState = computed<CurrentScopeState>(() => {
    if (!this.state.loggedIn()) return 'signed-out';
    return this.state.playhouse() ? 'playhouse-selected' : 'no-playhouse';
  });

  /** One line, so it needs no global tooltip style for line breaks. */
  readonly currentScopeTooltip = computed(
    () =>
      `${this.state.playhouse() || 'None chosen yet'} (${this.scope.currentContext() || 'Not reported'} · ${this.scope.currentOrganisation() || 'Not reported'})`,
  );

  /** In the icon strip the button has no text, so signed out it still says so on hover. */
  readonly scopeButtonTooltip = computed(() =>
    this.currentScopeState() === 'signed-out' ? 'Not signed in' : this.currentScopeTooltip(),
  );

  readonly currentScopeAction = computed(() => {
    const state = this.currentScopeState();
    if (state === 'signed-out') return 'Set up Acloud';
    return state === 'no-playhouse' ? 'Choose a playhouse' : 'Switch playhouse';
  });

  /** Signed out, there is nothing to switch yet, so the block leads to the setup step that fixes it. */
  openCurrentScope(): void {
    if (this.currentScopeState() !== 'signed-out') {
      this.showPlayhouseChooser = true;
      return;
    }
    void this.router.navigate(['/setup'], {
      queryParams: {
        [SETUP_STEP_QUERY_PARAM]: this.session.acloudIsMissing() ? 'acloud' : 'login',
      },
    });
  }

  readonly accountEmail = computed(() => (this.state.loggedIn() ? this.state.user() : ''));

  readonly accountInitials = computed(() => {
    const [localPart] = this.accountEmail().split('@', 1);
    return localPart
      .split(/[.-]/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => Array.from(part)[0].toUpperCase())
      .join('');
  });

  readonly accountName = computed(() => {
    if (!this.state.loggedIn()) return 'Not signed in';
    const name = this.session.userName();
    return this.accountEmail() || (name ? `Signed in (${name})` : 'Signed in');
  });

  readonly accountLabel = computed(() => {
    if (!this.state.loggedIn()) return 'Not signed in, log in';
    const email = this.accountEmail();
    return email ? `Account: ${email}, options` : `${this.accountName()}, account options`;
  });

  readonly authMenuItems = computed<MenuItem[]>(() => [
    this.state.loggedIn()
      ? { label: 'Log out', icon: 'pi pi-sign-out', command: () => void this.signOut() }
      : { label: 'Log in', icon: 'pi pi-sign-in', command: () => void this.signIn() },
    ...(this.state.loggedIn()
      ? [
          {
            label: 'Sign in again',
            icon: 'pi pi-refresh',
            command: () => void this.signIn({ Force: true }),
          },
          {
            label: 'Set personal access token for this context',
            icon: 'pi pi-key',
            disabled: !this.scope.currentContext() || this.scope.switching(),
            command: () =>
              this.contextLogin.request.set({
                kind: 'token',
                context: this.scope.currentContext(),
              }),
          },
        ]
      : []),
    ...(!this.state.loggedIn() && this.session.featureSupport('CredentialStore')?.Available
      ? [
          {
            label: 'Credential storage',
            icon: 'pi pi-lock',
            command: () => this.credentialStoreHelp.show(),
          },
        ]
      : []),
    { separator: true },
    { label: 'Settings', icon: 'pi pi-cog', routerLink: '/settings' },
    {
      label: 'Keyboard shortcuts',
      icon: 'pi pi-bolt',
      command: () => this.shortcuts.overviewOpen.set(true),
    },
    {
      label: 'Report a problem or idea',
      icon: 'pi pi-comment',
      command: () => void this.openFeedbackPageInDefaultBrowser(),
    },
    { label: 'About', icon: 'pi pi-info-circle', routerLink: '/settings/about' },
  ]);

  constructor() {
    inject(MessageService)
      .messageObserver.pipe(takeUntilDestroyed())
      .subscribe((message) => {
        const messages = Array.isArray(message) ? message : [message];
        if (
          !document.hidden &&
          this.state.ameRobot() &&
          messages.some((entry) => entry.severity === 'success' && entry.data?.operationId)
        )
          this.mascotCelebrating.set(true);
      });
    inject(DestroyRef).onDestroy(() => {
      if (this.busyRelease) clearTimeout(this.busyRelease);
    });
    effect(() => {
      if (!this.state.ameRobot()) this.mascotCelebrating.set(false);
    });
    effect(() => {
      const busy = this.pageLoading.active() || this.console.isRunning();
      untracked(() => this.keepMarkBreathingUntilCycleEnds(busy));
    });
  }

  async ngOnInit(): Promise<void> {
    this.windowChrome.matchWindowChromeToPlatformAndTheme();
    await Promise.all([
      this.session.loadInstallationFacts(),
      this.session.refreshSignedInUser(),
      this.scope.loadContextAndOrganisation(),
    ]);
    // Only here, at launch: a sign-out later in the session keeps its own behaviour.
    const brokenStep = this.setup.requiredStepThatBrokeSinceSetup();
    if (brokenStep)
      await this.router.navigate(['/setup'], {
        queryParams: { [SETUP_STEP_QUERY_PARAM]: brokenStep },
      });
    this.deepLinks.start();
  }

  /**
   * Lets the mark finish the breath it is in before it stops, so it never cuts
   * off mid-swell however briefly the work ran.
   */
  private keepMarkBreathingUntilCycleEnds(busy: boolean): void {
    if (this.busyRelease) {
      clearTimeout(this.busyRelease);
      this.busyRelease = null;
    }
    if (busy) {
      if (!this._shellBusy()) this.busyStartedAt = Date.now();
      this._shellBusy.set(true);
      return;
    }
    const elapsed = Date.now() - this.busyStartedAt;
    // At least one whole cycle: rounding up from zero is zero.
    const cycles = Math.max(1, Math.ceil(elapsed / BREATH_MS));
    const untilBoundary = cycles * BREATH_MS - elapsed;
    if (untilBoundary <= 0) {
      this._shellBusy.set(false);
      return;
    }
    this.busyRelease = setTimeout(() => this._shellBusy.set(false), untilBoundary);
  }

  get currentRoute(): string {
    return this.router.url;
  }

  async openFeedbackPageInDefaultBrowser(): Promise<void> {
    try {
      await wailsApi.openUrlInDefaultBrowser(this.releaseStage.feedbackUrl);
    } catch (error) {
      this.notify.failure('Could not open GitHub', error);
    }
  }

  // ── Activity log ─────────────────────────────────────────────────────────

  /** Opens the activity log, at a specific command when the toast names one. */
  openToastActivity(operationId?: string): void {
    if (operationId) this.console.open(operationId);
  }

  activityLabel(): string {
    const running = this.console.running().length;
    if (running > 0) return `Activity: ${running} running`;
    if (this.console.isEmpty()) return 'Activity: nothing yet';
    return this.console.lastFailed() ? 'Activity: last command failed' : 'Activity: idle';
  }

  activityTooltip(): string {
    const current = this.console.cancellable();
    return current ? `${this.activityLabel()} (${current.title})` : this.activityLabel();
  }

  notificationsLabel(): string {
    const count = this.notify.history().length;
    return count > 0 ? `Notifications: ${count}` : 'Notifications: none';
  }

  readonly localToolsWarning = computed(() => {
    const tools = this.session
      .toolStatuses()
      .filter((tool) => tool.Command !== 'acloud' || !this.session.acloudIsMissing());
    const missing = tools.filter((tool) => tool.State === 'missing').length;
    if (missing > 0) return missing === 1 ? '1 tool missing' : `${missing} tools missing`;
    return tools.some((tool) => tool.State === 'unknown') ? 'Tool status unknown' : null;
  });

  // ── Signing in and out ───────────────────────────────────────────────────

  /**
   * Waits for the terminal login before reporting the result.
   */
  async signIn(options: Partial<LoginOptions> = {}): Promise<void> {
    try {
      const signedIn = await this.session.signInThroughTerminal(
        () =>
          this.notify.show({
            severity: 'info',
            summary: 'Complete the login in your terminal',
            detail: 'This window updates once the credentials are stored.',
          }),
        options,
      );
      if (signedIn) {
        await this.scope.loadContextAndOrganisation();
        this.notify.show({
          severity: 'success',
          summary: 'Signed in',
          detail: this.state.user() || 'Login complete',
        });
        return;
      }
      this.notify.show({
        severity: 'warn',
        summary: 'Still not signed in',
        detail: 'No credentials were stored. Finish the login in your terminal, then try again.',
        data: {
          operationId: '',
          action: {
            label: 'No credential store?',
            busy: signal(false),
            run: async () => this.credentialStoreHelp.show(),
          },
        },
      });
    } catch (error) {
      this.notify.failure('Login failed', error);
    }
  }

  /** Closes the explanation first, so the sign-in's own messages are not behind it. */
  signInWithPlainTextStorage(): Promise<void> {
    this.credentialStoreHelp.close();
    return this.signIn({ InsecureStorage: true });
  }

  /**
   * Signs out and returns to playhouse selection, clearing the screen the same
   * way a scope switch does.
   */
  async signOut(): Promise<void> {
    this.session.markSigningInOrOut(true);
    try {
      await this.session.signOut();
      this.scope.forgetEverythingBelongingToPreviousScope();
      this.notify.show({
        severity: 'success',
        summary: 'Signed out',
        detail: 'Credentials cleared',
      });
      void this.router.navigate(['/playhouse']);
    } catch {
      this.notify.show({
        severity: 'error',
        summary: 'Logout failed',
        detail: 'Could not clear credentials',
      });
    } finally {
      this.session.markSigningInOrOut(false);
    }
  }
}
