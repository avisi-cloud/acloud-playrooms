import { PageHeadingDirective } from '../../../../shared/directives/page-heading';
import { TooltipModule } from 'primeng/tooltip';
import { DestroyRef } from '@angular/core';
import { ShortcutsService } from '../../../../core/services/shortcuts';
import { CommonModule } from '@angular/common';
import {
  Component,
  OnDestroy,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { MenuItem } from 'primeng/api';
import { InputTextModule } from 'primeng/inputtext';
import { Menu, MenuModule } from 'primeng/menu';
import { TagModule } from 'primeng/tag';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { CommandFixService, FailureAction } from '../../../../core/services/command-fix';
import { PageLoadingService } from '../../../../core/services/page-loading';
import { PlayhouseJobsService } from '../../../../core/services/playhouse-jobs';
import { PlayroomStateService } from '../../../../core/services/playroom-state';
import { TerminalPlayhouseService } from '../../../../core/services/terminal-playhouse';
import { ScopeService } from '../../../../core/services/scope';
import {
  PlayhouseCreateInput,
  PlayhouseDeleteInput,
  PlayhouseUpdateInput,
  wailsApi,
} from '../../../../core/services/wails-api';
import { ConfirmDeleteDialog } from '../../../../shared/components';
import {
  DEFAULTS,
  PLAYROOM_OPTION_TEXTS,
  UPDATE_PLAYHOUSE_QUERY_PARAM,
} from '../../../../shared/data';
import { PlayhouseEntry } from '../../../../shared/models';
import {
  describeLayout,
  describeLayoutNote,
  explainFailure,
  FailureExplanation,
  formatTimeSince,
} from '../../../../shared/utils';
import {
  describeRequestedTotals,
  RequestedTotalsDescription,
} from '../../../../shared/utils/requested-resources';
import { repeatWhileTheWindowIsVisible } from '../../../../shared/utils/repeat-while-visible';
import {
  describePlayhouseScope,
  isChosenPlayhouse,
  playhouseReference,
} from '../../../../shared/utils/playhouse-reference';
import { CreatePlayhouseDrawerComponent } from '../../components/create-playhouse-drawer/create-playhouse-drawer';
import {
  PlayhouseChooserComponent,
  PlayhouseChooserField,
} from '../../components/playhouse-chooser/playhouse-chooser';
import { PlayhouseFactsService } from '../../components/playhouse-chooser/playhouse-facts';
import { UpdatePlayhouseDrawerComponent } from '../../components/update-playhouse-drawer/update-playhouse-drawer';

/** How often to re-read the list while a create or delete is in flight and the window is visible. */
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
    MenuModule,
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
  private readonly route = inject(ActivatedRoute);
  private readonly queryParams = toSignal(this.route.queryParamMap);
  readonly state = inject(PlayroomStateService);
  private readonly terminalPlayhouse = inject(TerminalPlayhouseService);
  readonly scope = inject(ScopeService);
  readonly jobs = inject(PlayhouseJobsService);
  readonly facts = inject(PlayhouseFactsService);
  private readonly pageLoading = inject(PageLoadingService);
  private readonly injector = inject(Injector);

  /** Backend-generated, so the dialog shows the arguments that will actually run. */
  readonly previewDelete = wailsApi.previewDeletePlayhouse;
  readonly optionTexts = PLAYROOM_OPTION_TEXTS;
  readonly describeLayout = describeLayout;
  readonly layoutRowNote = (playhouse: PlayhouseEntry) =>
    this.jobs.isConverging(playhouse.Slug) ||
    this.jobs.canResume(playhouse.Slug) ||
    this.isDeleting(playhouse.Slug)
      ? null
      : describeLayoutNote(playhouse);

  /** When the list was last read, for the "Updated …" line; empty until the first read. */
  private readonly refreshedAt = signal<number | null>(null);
  private readonly now = signal(Date.now());
  readonly updatedAgo = computed(() => {
    const at = this.refreshedAt();
    return at === null ? '' : formatTimeSince(Math.max(0, this.now() - at) / 1000);
  });
  private stopClockTimer: (() => void) | null = null;

  private readonly rowMenu = viewChild<Menu>('rowMenu');
  private readonly menuTarget = signal<PlayhouseEntry | null>(null);
  readonly menuTargetProtected = computed(() => {
    const target = this.menuTarget();
    return !!target && this.facts.isDeleteProtected(target);
  });
  /** The ⋯ menu of the row last opened. Delete stays listed when protected, greyed out with the reason below. */
  readonly menuItems = computed<MenuItem[]>(() => {
    const target = this.menuTarget();
    if (!target) return [];
    const items: MenuItem[] = [];
    if (target.Identity) {
      items.push({
        label: 'View details',
        icon: 'pi pi-info-circle',
        command: () => void this.router.navigate(['/playhouse', target.Identity]),
      });
    }
    items.push({
      label: 'Delete playhouse',
      icon: 'pi pi-trash',
      styleClass: 'menu-danger',
      disabled: this.menuTargetProtected(),
      command: () => this.askDelete(target),
    });
    return items;
  });

  playhouses = signal<PlayhouseEntry[]>([]);
  readonly loaded = signal(false);
  /** Why the list could not be read, in the two parts a toast shows it in. */
  failure = signal<FailureExplanation | null>(null);

  /** Only user-requested reads animate the Refresh button. */
  loading = signal(true);
  refreshing = signal(false);

  /** Tracked creations not in the list yet, so the UI can show a placeholder. */
  readonly provisioningSlugs = computed<string[]>(() => {
    const known = new Set(this.playhouses().map((playhouse) => playhouse.Slug));
    return this.jobs.provisioning().filter((slug) => !known.has(slug));
  });

  showCreate = false;
  /** Opened by the Switch organisation and Switch context buttons; the chooser is where both are switched. */
  showPlayhouseChooser = false;
  playhouseChooserField: PlayhouseChooserField = 'context';

  openChooser(field: PlayhouseChooserField): void {
    this.playhouseChooserField = field;
    this.showPlayhouseChooser = true;
  }

  showDelete = false;
  readonly deleteTarget = signal<PlayhouseEntry | null>(null);
  showUpdate = false;
  updateTarget: PlayhouseEntry | null = null;
  deleteForce = false;
  deleteNoWait = false;
  deleteTimeout = DEFAULTS.waitTimeout;
  readonly deleteProtectionHint = 'Delete protection is on for this playhouse';

  private stopBackgroundPollTimer: (() => void) | null = null;
  private rereadRequested = false;
  private readInFlight = false;
  private destroyed = false;

  constructor() {
    inject(ShortcutsService).registerPageActions(
      { refresh: () => void this.refreshPlayhouses() },
      inject(DestroyRef),
    );
    this.stopClockTimer = repeatWhileTheWindowIsVisible(() => this.now.set(Date.now()), 5000, true);
    // Loads on open and on every scope switch. An effect rather than ngOnInit,
    // which a switch made on this screen would never fire again.
    effect(() => {
      this.state.scopeRevision();
      untracked(() => {
        this.playhouses.set([]);
        this.loaded.set(false);
        this.loading.set(true);
        this.failure.set(null);
        this.failureFix.set(undefined);
        this.showCreate = false;
        this.showUpdate = false;
        this.showDelete = false;
        void this.refreshPlayhouses();
      });
    });

    // A hint elsewhere in the app links here to update one playhouse.
    effect(() => {
      const identity = this.queryParams()?.get(UPDATE_PLAYHOUSE_QUERY_PARAM);
      if (!identity || !this.loaded()) return;
      untracked(() => this.openUpdateAskedForByTheUrl(identity));
    });

    effect(() => {
      const target = this.deleteTarget();
      if (target && this.facts.isDeleteProtected(target)) this.showDelete = false;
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
    this.stopClockTimer?.();
  }

  /**
   * Reloads the list, dropping re-entrant calls. `background` marks the reads
   * nobody asked for, which stay out of the shell indicator.
   */
  async refreshPlayhouses(background = false): Promise<void> {
    if (this.readInFlight) {
      if (!background) this.rereadRequested = true;
      return;
    }
    const revision = this.state.scopeRevision();
    const refreshFacts = !background && !this.loading();
    this.readInFlight = true;
    this.refreshing.set(!background);
    try {
      const playhouses = await this.pageLoading.runAndShowIndicatorIf(!background, () =>
        wailsApi.listPlayhouses(),
      );
      if (revision === this.state.scopeRevision() && !this.destroyed) {
        this.playhouses.set(playhouses);
        this.refreshedAt.set(Date.now());
        this.now.set(Date.now());
        this.loaded.set(true);
        this.failure.set(null);
        this.failureFix.set(undefined);
        afterNextRender(
          () =>
            void this.facts.loadPlayhouseFacts(
              playhouses,
              () =>
                !this.destroyed &&
                revision === this.state.scopeRevision() &&
                playhouses === this.playhouses(),
              refreshFacts,
            ),
          { injector: this.injector },
        );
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
      this.readInFlight = false;
      this.refreshing.set(false);
      this.loading.set(false);
    }
    if (this.rereadRequested && !this.destroyed) {
      this.rereadRequested = false;
      await this.refreshPlayhouses();
    }
  }

  selectPlayhouse(playhouse: PlayhouseEntry): void {
    void this.terminalPlayhouse.choose(playhouseReference(playhouse, this.playhouses()));
    void this.router.navigate(['/rooms']);
  }

  /** What the rooms of the playhouse in use request; null until those rooms are read, never zero. */
  requestedTotals(playhouse: PlayhouseEntry): RequestedTotalsDescription | null {
    if (!this.isSelected(playhouse) || this.state.roomsLoadedFor() !== this.state.playhouse())
      return null;
    return describeRequestedTotals(
      this.state.rooms().filter((room) => room.playhouse === this.state.playhouse()),
      this.state.user(),
    );
  }

  isSelected(playhouse: PlayhouseEntry): boolean {
    return isChosenPlayhouse(playhouse, this.state.playhouse(), this.playhouses());
  }

  describeScope = describePlayhouseScope;

  /** "In use now · development · Demo AWS account · eu-west-1": where it runs, in one line. */
  rowSubline(playhouse: PlayhouseEntry): string {
    return [
      this.isSelected(playhouse) ? 'In use now' : '',
      describePlayhouseScope(playhouse),
      playhouse.Region,
    ]
      .filter(Boolean)
      .join(' · ');
  }

  openMenu(playhouse: PlayhouseEntry, event: Event): void {
    event.stopPropagation();
    this.menuTarget.set(playhouse);
    this.rowMenu()?.toggle(event);
  }

  isDeleting(slug: string): boolean {
    return this.jobs.isDeleting(slug);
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

  /** Cleared once read, so Back or a reload does not open the drawer a second time. */
  private openUpdateAskedForByTheUrl(identity: string): void {
    const playhouse = this.playhouses().find((entry) => entry.Identity === identity);
    if (playhouse && !this.jobs.isConverging(playhouse.Slug) && !this.isDeleting(playhouse.Slug)) {
      this.updateTarget = playhouse;
      this.showUpdate = true;
    }
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [UPDATE_PLAYHOUSE_QUERY_PARAM]: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  onUpdate(event: { input: Partial<PlayhouseUpdateInput>; slug: string }): void {
    this.jobs.update(event.slug, event.input);
  }

  resumeSetup(slug: string, event: MouseEvent): void {
    event.stopPropagation();
    this.jobs.resume(slug);
  }

  // ── Delete ─────────────────────────────────────────────────────────────────

  askDelete(playhouse: PlayhouseEntry, event?: Event): void {
    event?.stopPropagation();
    if (this.facts.isDeleteProtected(playhouse)) return;
    this.deleteTarget.set(playhouse);
    this.deleteForce = false;
    this.deleteNoWait = false;
    this.deleteTimeout = DEFAULTS.waitTimeout;
    this.showDelete = true;
  }

  /** One description of the delete, used by both the preview and the call. */
  deleteInput(): Partial<PlayhouseDeleteInput> {
    return {
      Name: this.deleteTarget()?.Slug ?? '',
      Force: this.deleteForce,
      NoWait: this.deleteNoWait,
      WaitTimeout: this.deleteTimeout,
    };
  }

  confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target || this.facts.isDeleteProtected(target)) return;
    const slug = target.Slug;
    const input = this.deleteInput();

    // Done from the user's side once initiated: close the dialog, mark the row
    // "deleting", and let it finish in the background.
    this.showDelete = false;
    if (this.isSelected(target)) this.state.selectPlayhouse('');
    this.jobs.delete(slug, input);
  }

  // ── Background polling ──────────────────────────────────────────────────────

  private startBackgroundPoll(): void {
    if (this.stopBackgroundPollTimer) return;
    this.stopBackgroundPollTimer = repeatWhileTheWindowIsVisible(
      () => void this.refreshPlayhouses(true),
      BACKGROUND_POLL_MS,
      true,
    );
  }

  private stopBackgroundPoll(): void {
    this.stopBackgroundPollTimer?.();
    this.stopBackgroundPollTimer = null;
  }
}
