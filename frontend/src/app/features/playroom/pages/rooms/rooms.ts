import { repeatWhileTheWindowIsVisible } from '../../../../shared/utils/repeat-while-visible';
import { PageHeadingDirective } from '../../../../shared/directives/page-heading';
import { TooltipModule } from 'primeng/tooltip';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ShortcutsService } from '../../../../core/services/shortcuts';
import { CommonModule } from '@angular/common';
import {
  Component,
  ChangeDetectorRef,
  ElementRef,
  DestroyRef,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputTextModule } from 'primeng/inputtext';
import { PopoverModule } from 'primeng/popover';
import { AcloudSessionService } from '../../../../core/services/acloud-session';
import { HOLD_OFF } from '../../../../shared/utils/room-hold';
import { ToastService } from '../../../../core/services/toast';
import {
  BulkOperation,
  BulkResult,
  canRunBulkOperation,
  PlayroomLifecycleService,
} from '../../../../core/services/playroom-lifecycle';
import { PageLoadingService } from '../../../../core/services/page-loading';
import { PlayroomStateService } from '../../../../core/services/playroom-state';
import { PlayroomConnectService } from '../../../../core/services/playroom-connect';
import { ConnectWhenReadyService } from '../../../../core/services/connect-when-ready';
import { ShellLayoutService } from '../../../../core/services/shell-layout';
import {
  ElsewhereRead,
  MAX_PLAYHOUSES_READ,
  MyRoomsElsewhereService,
} from '../../../../core/services/my-rooms-elsewhere';
import { TerminalPlayhouseService } from '../../../../core/services/terminal-playhouse';
import { PlayhouseChooserComponent } from '../../../playhouse/components/playhouse-chooser/playhouse-chooser';
import { PlayroomNodeStartService } from '../../../../core/services/playroom-node-start';
import { wailsApi } from '../../../../core/services/wails-api';
import { UiSessionService } from '../../../../core/services/ui-session';
import {
  PlayroomActionsHostComponent,
  PlayroomCardComponent,
  PlayroomColleagueRowComponent,
  PlayroomRowComponent,
} from '../../../../shared/components';
import { CREATE_PLAYROOM_QUERY_PARAM } from '../../../../shared/data';
import { STATUS } from '../../../../shared/data/status';
import {
  sortPlayrooms,
  splitPlayroomsByOwnership,
} from '../../../../shared/utils/playroom-overview';
import { buildSearchableRoomText } from '../../../../shared/utils/playroom-search';
import {
  ConnectTab,
  Playroom,
  PlayroomSort,
  PlayroomView,
  StatusKey,
} from '../../../../shared/models';
import {
  describeError,
  formatRoomAge,
  formatTimeSince,
  statusIconClass,
  statusLabel,
} from '../../../../shared/utils';
import { CreatePlayroomDrawerComponent } from '../../components/create-playroom-drawer/create-playroom-drawer';
import { ConfirmDeleteDialog } from '../../../../shared/components/confirm-delete-dialog/confirm-delete-dialog';

/**
 * Playroom overview: search, the card grid, and the create/connect/update/
 * delete surfaces. Mutations go to PlayroomLifecycleService.
 */
@Component({
  selector: 'app-rooms-page',
  imports: [
    PageHeadingDirective,
    TooltipModule,
    ConfirmDeleteDialog,
    CommonModule,
    FormsModule,
    ButtonModule,
    InputTextModule,
    IconFieldModule,
    InputIconModule,
    PopoverModule,
    PlayroomCardComponent,
    PlayroomRowComponent,
    PlayroomColleagueRowComponent,
    PlayroomActionsHostComponent,
    CreatePlayroomDrawerComponent,
    PlayhouseChooserComponent,
  ],
  templateUrl: './rooms.html',
  styleUrl: './rooms.css',
})
export class RoomsPageComponent implements OnInit, OnDestroy {
  private readonly router = inject(Router);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly route = inject(ActivatedRoute);
  readonly actions = inject(PlayroomLifecycleService);
  private readonly connections = inject(PlayroomConnectService);
  readonly connectWhenReady = inject(ConnectWhenReadyService);
  private readonly notify = inject(ToastService);
  private readonly pageLoading = inject(PageLoadingService);
  readonly state = inject(PlayroomStateService);
  readonly layout = inject(ShellLayoutService);
  showPlayhouseChooser = false;
  readonly nodeStart = inject(PlayroomNodeStartService);
  @ViewChild('roomActions') private roomActions?: PlayroomActionsHostComponent;

  readonly session = inject(UiSessionService);
  private readonly acloud = inject(AcloudSessionService);
  readonly idleStopSupport = computed(() => this.acloud.featureSupport('IdleStop'));
  readonly query = this.session.query;
  readonly statusFilter = this.session.status;
  readonly sort = this.session.sort;
  readonly playroomView = this.session.playroomView;
  readonly sortOptions: { value: PlayroomSort; label: string }[] = [
    { value: 'name', label: 'Name' },
    { value: 'age', label: 'Newest first' },
    { value: 'status', label: 'Status' },
  ];
  readonly layoutOptions: { value: PlayroomView; label: string }[] = [
    { value: 'grid', label: 'Grid' },
    { value: 'list', label: 'List' },
  ];
  readonly colleaguesCollapsed = this.session.colleaguesCollapsed;
  /** Yours and Colleagues once acloud says who you are; one list until then. */
  readonly ownership = computed(() =>
    splitPlayroomsByOwnership(this.filteredRooms(), this.state.user()),
  );
  /** The rooms on screen in order, for a shift-click range. Only your own rooms can be selected. */
  readonly visibleRooms = computed(() => {
    const ownership = this.ownership();
    return ownership.known ? ownership.yours : ownership.rooms;
  });

  @ViewChild('viewButton') private viewButton?: ElementRef<HTMLButtonElement>;

  /** The popover is appended to the body, so Tab would not reach it from the View button. */
  focusViewOptions(): void {
    document.querySelector<HTMLElement>('.view-options input:checked')?.focus();
  }

  /** After Escape or a choice focus would be lost with the popover; a click elsewhere keeps its own focus. */
  returnFocusToView(): void {
    const active = document.activeElement;
    if (!active || active === document.body || active.closest('.p-popover'))
      this.viewButton?.nativeElement.focus();
  }

  toggleColleagues(): void {
    this.session.setColleaguesCollapsed(!this.colleaguesCollapsed());
  }

  readonly failure = signal('');
  @ViewChild('listBody') private listBody?: ElementRef<HTMLElement>;
  private restoredScroll = false;
  readonly selectMode = signal(false);
  readonly selectedNames = signal<string[]>([]);
  readonly bulkRunning = signal(false);
  readonly bulkResults = signal<BulkResult[]>([]);
  readonly bulkDeleteNames = signal<string[]>([]);
  readonly selectedRooms = computed(() =>
    this.state
      .rooms()
      .filter((room) => this.selectedNames().includes(room.name) && this.canSelect(room)),
  );
  readonly bulkSummary = computed(() => {
    const results = this.bulkResults();
    return `${results.filter((result) => result.status === 'succeeded').length} succeeded, ${results.filter((result) => result.status === 'failed').length} failed, ${results.filter((result) => result.status === 'skipped').length} skipped`;
  });
  private selectionAnchor = '';

  canSelect(room: Playroom): boolean {
    return (
      !!this.state.user() &&
      room.owner === this.state.user() &&
      room.playhouse === this.state.playhouse()
    );
  }

  toggleSelectMode(): void {
    if (this.bulkRunning()) return;
    this.selectMode.update((selected) => !selected);
    this.selectedNames.set([]);
    this.selectionAnchor = '';
  }

  selectRoom(event: { name: string; shiftKey: boolean }): void {
    if (this.bulkRunning()) return;
    const room = this.findRoomByName(event.name);
    if (!room || !this.canSelect(room)) return;
    this.selectMode.set(true);
    const visible = this.visibleRooms();
    const anchor = visible.findIndex((candidate) => candidate.name === this.selectionAnchor);
    const target = visible.findIndex((candidate) => candidate.name === event.name);
    if (event.shiftKey && anchor >= 0 && target >= 0) {
      const range = visible
        .slice(Math.min(anchor, target), Math.max(anchor, target) + 1)
        .filter((candidate) => this.canSelect(candidate))
        .map((candidate) => candidate.name);
      this.selectedNames.update((names) => [...new Set([...names, ...range])]);
    } else {
      this.selectedNames.update((names) =>
        names.includes(event.name)
          ? names.filter((name) => name !== event.name)
          : [...names, event.name],
      );
      this.selectionAnchor = event.name;
    }
  }

  selectAllMine(): void {
    if (this.bulkRunning()) return;
    this.selectedNames.set(
      this.filteredRooms()
        .filter((room) => this.canSelect(room))
        .map((room) => room.name),
    );
  }

  bulkNames(operation: BulkOperation): string[] {
    return this.selectedRooms()
      .filter(
        (room) => !this.actions.pendingOperation(room.name) && canRunBulkOperation(room, operation),
      )
      .map((room) => room.name);
  }

  askBulkDelete(): void {
    if (!this.bulkRunning()) this.bulkDeleteNames.set(this.bulkNames('delete'));
  }

  async runBulk(operation: BulkOperation): Promise<void> {
    if (this.bulkRunning()) return;
    const names = operation === 'delete' ? this.bulkDeleteNames() : this.bulkNames(operation);
    if (!names.length) return;
    this.bulkDeleteNames.set([]);
    this.bulkRunning.set(true);
    try {
      await this.actions.runForEach(names, operation, (results) => this.bulkResults.set(results));
    } finally {
      this.bulkRunning.set(false);
    }
  }

  restoreScroll(): void {
    if (!this.loaded() || this.restoredScroll || !this.listBody) return;
    this.listBody.nativeElement.scrollTop = this.session.scrollTop;
    this.restoredScroll = true;
  }

  rememberScroll(event: Event): void {
    this.session.scrollTop = (event.target as HTMLElement).scrollTop;
  }
  readonly refreshing = signal(false);
  /**
   * Whether there is anything to render yet. From shared state, not a field:
   * this component is destroyed on every navigation.
   */
  readonly loaded = computed(() => this.state.roomsLoadedFor() === this.state.playhouse());

  private readonly now = signal(Date.now());
  /** Changes once a minute, so the idle countdown on the cards re-renders only then. */
  readonly minuteClock = computed(() => Math.floor(this.now() / 60_000) * 60_000);
  /** "just now", "8s ago": how old the list on screen is, empty until it has loaded. */
  readonly updatedAgo = computed(() => {
    const refreshedAt = this.state.lastRefreshedAt();
    if (!refreshedAt || !this.loaded()) return '';
    return formatTimeSince(Math.max(0, this.now() - refreshedAt.getTime()) / 1000);
  });

  showCreate = false;
  /** Only the empty playhouse's "Create your first playroom" opens Easy regardless of the remembered mode. */
  createInEasyMode = false;
  private stopAgeTimer: (() => void) | null = null;
  private stopClockTimer: (() => void) | null = null;
  /** Set when a read arrived mid-flight, to repeat once that one lands. */
  private rereadWhenTheCurrentReadLands = false;

  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    effect(() => {
      if (!this.actions.loadError()) {
        this.failure.set('');
      }
    });
    inject(ShortcutsService).registerPageActions(
      {
        refresh: () => void this.refreshRooms(),
        create: () => this.openCreate(),
        overlayOpen: () => this.anyOverlayOpen(),
      },
      inject(DestroyRef),
    );
    let selectionWasObserved = false;
    // Reads the rooms on arrival and on every playhouse change. An effect
    // rather than ngOnInit, which does not fire again on a reused component.
    effect(() => {
      this.state.playhouse();
      this.state.scopeRevision();
      untracked(() => {
        this.selectedNames.set([]);
        this.selectionAnchor = '';
        if (selectionWasObserved) this.closeOverlays();
        selectionWasObserved = true;
        this.bulkDeleteNames.set([]);
        void this.refreshRooms();
      });
    });
  }

  async ngOnInit(): Promise<void> {
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.openCreateWhenTheUrlAsksForIt());
    this.stopAgeTimer = repeatWhileTheWindowIsVisible(() => this.updateAges(), 60000, true);
    this.stopClockTimer = repeatWhileTheWindowIsVisible(() => this.now.set(Date.now()), 1000, true);
    try {
      this.state.setUser(await wailsApi.getCurrentUserEmail());
    } catch {
      /* leave empty */
    }
  }

  ngOnDestroy(): void {
    this.stopAgeTimer?.();
    this.stopClockTimer?.();
  }

  private anyOverlayOpen(): boolean {
    return (
      this.bulkDeleteNames().length > 0 || this.showCreate || (this.roomActions?.isOpen() ?? false)
    );
  }

  /** Whether the empty state is "nothing here" or "nothing matches". */
  hasFilters(): boolean {
    return this.query().trim().length > 0 || !!this.statusFilter();
  }

  clearFilters(): void {
    this.query.set('');
    this.statusFilter.set('');
  }

  readonly searchedRooms = computed(() => {
    const query = this.query().trim().toLowerCase();
    return this.state
      .rooms()
      .filter(
        (room) =>
          room.playhouse === this.state.playhouse() &&
          (!query || buildSearchableRoomText(room).includes(query)),
      );
  });

  readonly statusChips = computed(() => {
    const rooms = this.searchedRooms();
    const statuses = Object.keys(STATUS) as StatusKey[];
    return [
      { status: '' as const, label: 'All', count: rooms.length },
      ...statuses
        .map((status) => ({
          status,
          label: STATUS[status].label,
          count: rooms.filter((room) => room.status === status).length,
        }))
        .filter((chip) => chip.count > 0 || chip.status === this.statusFilter()),
    ];
  });

  readonly filteredRooms = computed<Playroom[]>(() => {
    const status = this.statusFilter();
    return sortPlayrooms(
      this.searchedRooms().filter((room) => !status || room.status === status),
      this.sort(),
      (room) => this.state.isPinned(room.playhouse, room.name),
    );
  });

  private findRoomByName(name: string): Playroom | undefined {
    return this.state
      .rooms()
      .find((room) => room.name === name && room.playhouse === this.state.playhouse());
  }

  openRoom(name: string): void {
    void this.router.navigate(['/rooms', name]);
  }

  // ── Find mine in all playhouses ──────────────────────────────────────────

  readonly elsewhere = inject(MyRoomsElsewhereService);
  private readonly terminalPlayhouse = inject(TerminalPlayhouseService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** The playhouse you are in is the list above, so it is not repeated if you switched to it since. */
  readonly elsewhereReads = computed(() =>
    this.elsewhere.reads().filter((read) => read.playhouse.Slug !== this.state.playhouse()),
  );

  /** One line on how far the search is, or what it found. */
  readonly elsewhereSummary = computed(() => {
    const reads = this.elsewhereReads();
    const finished = reads.filter((read) => read.state === 'read' || read.state === 'failed');
    const failed = reads.filter((read) => read.state === 'failed').length;
    const found = reads.reduce((total, read) => total + read.rooms.length, 0);
    if (this.elsewhere.running())
      return reads.length
        ? `Reading playhouse ${Math.min(finished.length + 1, reads.length)} of ${reads.length}…`
        : 'Looking for your playhouses…';
    const parts = [
      reads.length ? `Read ${finished.length - failed} of ${reads.length} playhouses` : '',
      reads.length && !failed && !found ? 'none of your playrooms are in them' : '',
      failed ? `${failed} could not be read` : '',
      this.elsewhere.notRead()
        ? `only the first ${MAX_PLAYHOUSES_READ} are read, ${this.elsewhere.notRead()} more were skipped`
        : '',
    ].filter(Boolean);
    return reads.length
      ? parts.join('. ') + '.'
      : 'There are no other playhouses in this organisation.';
  });

  findMine(): void {
    void this.elsewhere.find();
  }

  hideElsewhere(): void {
    this.elsewhere.forget();
    queueMicrotask(() => this.host.nativeElement.querySelector<HTMLElement>('.find-mine')?.focus());
  }

  statusOf(room: Playroom): { label: string; icon: string; tone: string } {
    return {
      label: statusLabel(room),
      icon: statusIconClass(room.status),
      tone: STATUS[room.status].tone,
    };
  }

  ageOf(room: Playroom): string {
    return formatRoomAge(room.ageMin);
  }

  trackRead(read: ElsewhereRead): string {
    return read.playhouse.Identity || read.playhouse.Slug;
  }

  /** Switches to the room's playhouse, the way a link from outside does, and shows the room. */
  openElsewhere(room: Playroom): void {
    void this.terminalPlayhouse.choose(room.playhouse);
    void this.router.navigate(['/rooms', room.name]);
  }

  /**
   * Reloads the room list, one read at a time. A `background` poll that arrives
   * mid-read is dropped; a user's read is repeated, as it may be for elsewhere.
   */
  readonly refreshAfterFix = () => this.refreshRooms();

  async refreshRooms(background = false): Promise<void> {
    if (this.refreshing()) {
      if (!background) this.rereadWhenTheCurrentReadLands = true;
      return;
    }
    this.refreshing.set(true);
    const playhouse = this.state.playhouse();
    const revision = this.state.scopeRevision();
    this.failure.set('');
    try {
      const rooms = await this.pageLoading.runAndShowIndicatorIf(!background, () =>
        this.actions.reload(playhouse),
      );
      if (playhouse === this.state.playhouse() && revision === this.state.scopeRevision()) {
        this.state.setRoomsCount(rooms.filter((room) => room.playhouse === playhouse).length);
        setTimeout(() => this.restoreScroll());
      }
    } catch (error) {
      if (playhouse === this.state.playhouse() && revision === this.state.scopeRevision()) {
        this.failure.set(describeError(error));
        if (!background)
          this.notify.failure('Could not load the playrooms', error, '', this.actions.loadFix());
      }
    } finally {
      this.refreshing.set(false);
    }

    if (this.rereadWhenTheCurrentReadLands) {
      this.rereadWhenTheCurrentReadLands = false;
      await this.refreshRooms();
    }
  }

  // ── Create / connect / update ──────────────────────────────────────────────

  openCreate(): void {
    this.createInEasyMode = false;
    this.showCreate = true;
    this.changeDetector.markForCheck();
  }

  openCreateInEasyMode(): void {
    this.openCreate();
    this.createInEasyMode = true;
  }

  /** Cleared once read, so Back or a reload does not open the drawer a second time. */
  private openCreateWhenTheUrlAsksForIt(): void {
    if (!this.route.snapshot.queryParamMap.has(CREATE_PLAYROOM_QUERY_PARAM)) return;
    this.openCreate();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [CREATE_PLAYROOM_QUERY_PARAM]: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** The creating card's switch: waiting opens a terminal once the room is ready, off cancels it. */
  setConnectWhenReady(name: string, on: boolean): void {
    if (on) this.connectWhenReady.wait(name);
    else this.connectWhenReady.cancel(name);
  }

  /** One click: connects with the last choices, and starts a stopped room first. */
  connect(name: string): void {
    const room = this.findRoomByName(name);
    if (room && !this.actions.pendingOperation(name)) void this.connections.connectDirectly(room);
  }

  openConnect(name: string, tab: ConnectTab): void {
    const room = this.findRoomByName(name);
    if (room) this.roomActions?.openConnect(room, tab);
  }

  openCreateSimilar(name: string): void {
    const room = this.findRoomByName(name);
    if (room) this.roomActions?.openCreateSimilar(room);
  }

  openUpdate(name: string): void {
    if (this.actions.pendingOperation(name)) return;
    const room = this.findRoomByName(name);
    if (room) this.roomActions?.openUpdate(room);
  }

  // ── Lifecycle actions ──────────────────────────────────────────────────────

  startRoom(name: string): void {
    const room = this.findRoomByName(name);
    if (room) void this.actions.start(room);
  }

  stopRoom(name: string): void {
    const room = this.findRoomByName(name);
    if (room) void this.actions.stop(room);
  }

  openHold(name: string): void {
    const room = this.findRoomByName(name);
    if (room) this.roomActions?.openHold(room);
  }

  stopKeepingRunning(name: string): void {
    const room = this.findRoomByName(name);
    if (room) void this.actions.hold(room, HOLD_OFF);
  }

  // ── Delete ─────────────────────────────────────────────────────────────────

  askDelete(name: string): void {
    if (this.actions.pendingOperation(name)) return;
    const room = this.findRoomByName(name);
    if (room) this.roomActions?.openDelete(room);
  }

  closeOverlays(): void {
    this.showCreate = false;
    this.roomActions?.close();
  }

  /** Recomputes the ages from `createdAt`, so a long hidden period catches up in one step. */
  private updateAges(): void {
    const now = Date.now();
    let changed = false;
    const rooms = this.state.rooms().map((room) => {
      const created = room.createdAt ? new Date(room.createdAt).getTime() : NaN;
      if (!Number.isFinite(created)) return room;
      const ageMin = Math.max(0, Math.floor((now - created) / 60000));
      if (ageMin === room.ageMin) return room;
      changed = true;
      return { ...room, ageMin };
    });
    if (changed) this.state.setRooms(rooms);
  }
}
