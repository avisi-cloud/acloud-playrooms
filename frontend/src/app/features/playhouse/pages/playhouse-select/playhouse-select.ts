import { PageHeadingDirective } from '../../../../shared/directives/page-heading';
import { TooltipModule } from 'primeng/tooltip';
import { DestroyRef } from '@angular/core';
import { ShortcutsService } from '../../../../core/services/shortcuts';
import { CommonModule } from '@angular/common';
import {
  Component,
  OnDestroy,
  type WritableSignal,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { TagModule } from 'primeng/tag';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { CommandFixService, FailureAction } from '../../../../core/services/command-fix';
import { PageLoadingService } from '../../../../core/services/page-loading';
import { PlayhouseJobsService } from '../../../../core/services/playhouse-jobs';
import { PlayroomStateService } from '../../../../core/services/playroom-state';
import { ScopeService } from '../../../../core/services/scope';
import {
  PlayhouseCreateInput,
  PlayhouseDeleteInput,
  PlayhouseUpdateInput,
  wailsApi,
} from '../../../../core/services/wails-api';
import { ConfirmDeleteDialog } from '../../../../shared/components';
import { DEFAULTS, PLAYROOM_OPTION_TEXTS } from '../../../../shared/data';
import { PlayhouseEntry } from '../../../../shared/models';
import { describeLayout, explainFailure, FailureExplanation } from '../../../../shared/utils';
import {
  describePlayhouseStatus,
  type PlayhouseStatus,
} from '../../../../shared/utils/playhouse-status';
import { CreatePlayhouseDrawerComponent } from '../../components/create-playhouse-drawer/create-playhouse-drawer';
import { PlayhouseChooserComponent } from '../../components/playhouse-chooser/playhouse-chooser';
import { UpdatePlayhouseDrawerComponent } from '../../components/update-playhouse-drawer/update-playhouse-drawer';

/** How often to re-read the list while a create or delete is in flight. */
const BACKGROUND_POLL_MS = 15000;

/**
 * Playhouse manager: lists playhouses, selects the active one, and renders the
 * create and delete jobs that PlayhouseJobsService keeps running.
 */
@Component({
  selector: 'app-playhouse-select-page',
  imports: [
    PageHeadingDirective,
    RouterLink,
    TooltipModule,
    CommonModule,
    FormsModule,
    ButtonModule,
    InputTextModule,
    TagModule,
    ToggleSwitchModule,
    ConfirmDeleteDialog,
    CreatePlayhouseDrawerComponent,
    UpdatePlayhouseDrawerComponent,
    PlayhouseChooserComponent,
  ],
  templateUrl: './playhouse-select.html',
  styleUrl: './playhouse-select.css',
})
export class PlayhouseSelectPageComponent implements OnDestroy {
  readonly failureFix = signal<FailureAction | undefined>(undefined);
  private readonly fixes = inject(CommandFixService);
  private readonly router = inject(Router);
  readonly state = inject(PlayroomStateService);
  readonly scope = inject(ScopeService);
  readonly jobs = inject(PlayhouseJobsService);
  private readonly pageLoading = inject(PageLoadingService);

  /** Backend-generated, so the dialog shows the arguments that will actually run. */
  readonly previewDelete = wailsApi.previewDeletePlayhouse;
  readonly optionTexts = PLAYROOM_OPTION_TEXTS;
  readonly describeLayout = describeLayout;

  playhouses = signal<PlayhouseEntry[]>([]);
  private readonly playhouseStatuses = signal(new Map<string, PlayhouseStatus>());
  /** Why the list could not be read, in the two parts a toast shows it in. */
  failure = signal<FailureExplanation | null>(null);

  /**
   * `loading` is the first read, which owns the whole screen; `refreshing` is
   * every read after it, which must not.
   */
  loading = signal(true);
  refreshing = signal(false);

  /** Tracked creations not in the list yet, so the UI can show a placeholder. */
  readonly provisioningSlugs = computed<string[]>(() => {
    const known = new Set(this.playhouses().map((playhouse) => playhouse.Slug));
    return this.jobs.provisioning().filter((slug) => !known.has(slug));
  });

  showCreate = false;
  /** Opened by "Switch organisation" in the empty state; the chooser is where organisations are switched. */
  showPlayhouseChooser = false;

  showDelete = false;
  deleteTarget: PlayhouseEntry | null = null;
  showUpdate = false;
  updateTarget: PlayhouseEntry | null = null;
  deleteForce = false;
  deleteNoWait = false;
  deleteTimeout = DEFAULTS.waitTimeout;
  readonly deleteProtectionHint = 'Delete protection is on for this playhouse';
  private readonly deleteProtection = signal(new Map<string, WritableSignal<boolean | null>>());

  private backgroundPoll: ReturnType<typeof setInterval> | null = null;
  private rereadRequested = false;
  private destroyed = false;

  constructor() {
    inject(ShortcutsService).registerPageActions(
      { refresh: () => void this.refreshPlayhouses() },
      inject(DestroyRef),
    );
    // Loads on open and on every scope switch. An effect rather than ngOnInit,
    // which a switch made on this screen would never fire again.
    effect(() => {
      this.state.scopeRevision();
      untracked(() => {
        this.playhouses.set([]);
        this.playhouseStatuses.set(new Map());
        this.showCreate = false;
        this.showUpdate = false;
        this.showDelete = false;
        this.deleteProtection.set(new Map());
        void this.refreshPlayhouses();
      });
    });

    // A finished create or delete means the platform's view has changed.
    effect(() => {
      this.jobs.completed();
      untracked(() => void this.refreshPlayhouses(true));
    });

    // Poll only while something is in flight, wherever it was started from.
    effect(() => {
      if (this.jobs.busy()) untracked(() => this.startBackgroundPoll());
      else untracked(() => this.stopBackgroundPoll());
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.stopBackgroundPoll();
  }

  /**
   * Reloads the list, dropping re-entrant calls. `background` marks the reads
   * nobody asked for, which stay out of the shell indicator.
   */
  async refreshPlayhouses(background = false): Promise<void> {
    if (this.refreshing()) {
      if (!background) this.rereadRequested = true;
      return;
    }
    const revision = this.state.scopeRevision();
    this.refreshing.set(true);
    this.failure.set(null);
    this.failureFix.set(undefined);
    try {
      const playhouses = await this.pageLoading.runAndShowIndicatorIf(!background, () =>
        wailsApi.listPlayhouses(),
      );
      if (revision === this.state.scopeRevision() && !this.destroyed) {
        this.playhouses.set(playhouses);
        this.loadDeleteProtection(playhouses, revision, !background);
        void this.readPlayhouseStatuses(playhouses, revision);
      }
    } catch (e) {
      // Normalised: this used to be the raw value, and a failed backend call
      // printed an entire HTML error document into the centred error state.
      if (revision === this.state.scopeRevision() && !this.destroyed) {
        this.failure.set(explainFailure(e));
        if (this.state.playhouse())
          this.failureFix.set(
            this.fixes.action(e, {
              signIn: async () => {
                await wailsApi.listPlayrooms({
                  Playhouse: this.state.playhouse(),
                  ForceInstall: true,
                });
                await this.refreshPlayhouses();
              },
            }),
          );
      }
    } finally {
      this.refreshing.set(false);
      this.loading.set(false);
    }
    if (this.rereadRequested && !this.destroyed) {
      this.rereadRequested = false;
      await this.refreshPlayhouses();
    }
  }

  selectPlayhouse(slug: string): void {
    this.state.selectPlayhouse(slug);
    void this.router.navigate(['/rooms']);
  }

  selectedPlayhouse(): PlayhouseEntry | null {
    const selected = this.state.playhouse();
    if (!selected) return null;
    return this.playhouses().find((playhouse) => playhouse.Slug === selected) ?? null;
  }

  isDeleting(slug: string): boolean {
    return this.jobs.isDeleting(slug);
  }

  playhouseStatus(playhouse: PlayhouseEntry): PlayhouseStatus {
    return (
      this.playhouseStatuses().get(playhouse.Identity) ??
      describePlayhouseStatus({ status: playhouse.Status })
    );
  }

  private async readPlayhouseStatuses(
    playhouses: PlayhouseEntry[],
    revision: number,
  ): Promise<void> {
    const clusters = await Promise.allSettled(
      playhouses
        .filter((playhouse) => playhouse.Identity)
        .map((playhouse) => wailsApi.getPlayhouseCluster(playhouse.Identity)),
    );
    if (
      this.destroyed ||
      revision !== this.state.scopeRevision() ||
      playhouses !== this.playhouses()
    ) {
      return;
    }

    const statuses = new Map<string, PlayhouseStatus>();
    for (const cluster of clusters) {
      if (cluster.status === 'fulfilled') {
        statuses.set(cluster.value.identity, describePlayhouseStatus(cluster.value));
      }
    }
    this.playhouseStatuses.set(statuses);
  }

  statusSeverity(status: string): 'success' | 'warn' | 'danger' | 'secondary' {
    const s = status.toLowerCase();
    if (s === 'active' || s === 'ready' || s === 'running') return 'success';
    if (s === 'pending' || s === 'provisioning' || s === 'creating' || s === 'deleting')
      return 'warn';
    if (s === 'failed' || s === 'error' || s === 'deleted') return 'danger';
    return 'secondary';
  }

  // ── Create ─────────────────────────────────────────────────────────────────

  openCreate(): void {
    this.showCreate = true;
  }

  onCreate(event: { input: Partial<PlayhouseCreateInput>; slug: string }): void {
    this.jobs.create(event.slug, event.input);
  }

  // ── Edit ───────────────────────────────────────────────────────────────────

  askUpdate(playhouse: PlayhouseEntry, event: MouseEvent): void {
    // The row itself selects the playhouse, so the action must not also switch
    // the user's scope on the way to the drawer.
    event.stopPropagation();
    this.updateTarget = playhouse;
    this.showUpdate = true;
  }

  onUpdate(event: { input: Partial<PlayhouseUpdateInput>; slug: string }): void {
    this.jobs.update(event.slug, event.input);
  }

  resumeSetup(slug: string, event: MouseEvent): void {
    event.stopPropagation();
    this.jobs.resume(slug);
  }

  // ── Delete ─────────────────────────────────────────────────────────────────

  isDeleteProtected(playhouse: PlayhouseEntry): boolean {
    return this.deleteProtection().get(playhouse.Identity)?.() === true;
  }

  private loadDeleteProtection(
    playhouses: PlayhouseEntry[],
    revision: number,
    refresh: boolean,
  ): void {
    const cached = this.deleteProtection();
    const requests = refresh ? new Map<string, WritableSignal<boolean | null>>() : new Map(cached);
    for (const { Identity: identity } of playhouses) {
      if (!identity || requests.has(identity)) continue;
      const protection = signal(cached.get(identity)?.() ?? null);
      requests.set(identity, protection);
      void this.readDeleteProtection(identity, revision, protection);
    }
    this.deleteProtection.set(requests);
  }

  private async readDeleteProtection(
    identity: string,
    revision: number,
    protection: WritableSignal<boolean | null>,
  ): Promise<void> {
    let value: boolean | null = null;
    try {
      const cluster = await Promise.resolve().then(() => wailsApi.getPlayhouseCluster(identity));
      value = cluster.deleteProtection ?? null;
    } catch {
      // When protection is unknown, the CLI still checks it on delete.
    }
    if (
      this.destroyed ||
      revision !== this.state.scopeRevision() ||
      this.deleteProtection().get(identity) !== protection
    ) {
      return;
    }
    protection.set(value);
    if (value === true && this.deleteTarget?.Identity === identity) this.showDelete = false;
  }

  askDelete(playhouse: PlayhouseEntry, event: MouseEvent): void {
    event.stopPropagation();
    if (this.isDeleteProtected(playhouse)) return;
    this.deleteTarget = playhouse;
    this.deleteForce = false;
    this.deleteNoWait = false;
    this.deleteTimeout = DEFAULTS.waitTimeout;
    this.showDelete = true;
  }

  /** One description of the delete, used by both the preview and the call. */
  deleteInput(): Partial<PlayhouseDeleteInput> {
    return {
      Name: this.deleteTarget?.Slug ?? '',
      Force: this.deleteForce,
      NoWait: this.deleteNoWait,
      WaitTimeout: this.deleteTimeout,
    };
  }

  confirmDelete(): void {
    const target = this.deleteTarget;
    if (!target || this.isDeleteProtected(target)) return;
    const slug = target.Slug;
    const input = this.deleteInput();

    // Done from the user's side once initiated: close the dialog, mark the row
    // "deleting", and let it finish in the background.
    this.showDelete = false;
    if (this.state.playhouse() === slug) this.state.selectPlayhouse('');
    this.jobs.delete(slug, input);
  }

  // ── Background polling ──────────────────────────────────────────────────────

  private startBackgroundPoll(): void {
    if (this.backgroundPoll) return;
    this.backgroundPoll = setInterval(() => {
      void this.refreshPlayhouses(true);
    }, BACKGROUND_POLL_MS);
  }

  private stopBackgroundPoll(): void {
    if (!this.backgroundPoll) return;
    clearInterval(this.backgroundPoll);
    this.backgroundPoll = null;
  }
}
