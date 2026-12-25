import { PageHeadingDirective } from '../../../../shared/directives/page-heading';
import { TooltipModule } from 'primeng/tooltip';
import { roomDeepLink } from '../../../../shared/utils/deep-link';
import { ShortcutsService } from '../../../../core/services/shortcuts';
import { CommonModule } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  OnDestroy,
  OnInit,
  viewChild,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { MenuItem } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { MenuModule } from 'primeng/menu';
import { PopoverModule } from 'primeng/popover';
import { TagModule } from 'primeng/tag';
import { AcloudSessionService } from '../../../../core/services/acloud-session';
import { ToastService } from '../../../../core/services/toast';
import { PlayroomConnectService } from '../../../../core/services/playroom-connect';
import { PlayroomLifecycleService } from '../../../../core/services/playroom-lifecycle';
import { PageLoadingService } from '../../../../core/services/page-loading';
import { CliConsoleService } from '../../../../core/services/cli-console';
import { wailsApi } from '../../../../core/services/wails-api';
import { PlayroomStateService } from '../../../../core/services/playroom-state';
import { PlayroomNodeStartService } from '../../../../core/services/playroom-node-start';
import {
  ConnectSplitButtonComponent,
  InfoTipComponent,
  PlayroomActionsHostComponent,
  RoomKeepRunningComponent,
} from '../../../../shared/components';
import { PlayroomStatusChipComponent } from '../../../../shared/components/playroom-status-chip/playroom-status-chip';
import {
  CONNECT_PLAYROOM_QUERY_PARAM,
  CREATE_SIMILAR_QUERY_PARAM,
  STATUS,
} from '../../../../shared/data';
import { ConnectTab, Playroom } from '../../../../shared/models';
import { UsageMeterComponent } from '../../../../shared/components/usage-meter/usage-meter';
import { measurePlayroomUsage } from '../../../../shared/utils/playroom-usage';
import { describeIdleStopDetails } from '../../../../shared/utils/idle-stop';
import { repeatWhileTheWindowIsVisible } from '../../../../shared/utils/repeat-while-visible';
import {
  sshAlias,
  sshCommand,
  CONNECT_WITH_OPTIONS_DESCRIPTION,
  forwardedPortUrl,
  hasTailnetHost,
  describeRoomAsText,
  describeOutdated,
  renderCapabilities,
  formatRoomAge,
  copyToClipboard,
  isTransitional,
  statusDescription,
  ownerLabel as formatOwnerLabel,
  describeError,
  failsToPullImage,
  startsAsPartOfConnect,
} from '../../../../shared/utils';
import { describeSshHost } from '../../../../shared/utils/playroom-connection';
import {
  describeHomeFolderSize,
  describeResourceReservations,
  FULLY_FOLDABLE_DETAIL_SECTIONS,
  FoldableDetailField,
  FullyFoldableDetailSection,
  unreportedDetailFields,
} from '../../../../shared/utils/room-detail-fields';

/** Reported room details stay separate from editable form drafts. */
@Component({
  selector: 'app-room-detail-page',
  imports: [
    UsageMeterComponent,
    PageHeadingDirective,
    TooltipModule,
    CommonModule,
    ButtonModule,
    MenuModule,
    ConnectSplitButtonComponent,
    PopoverModule,
    TagModule,
    PlayroomActionsHostComponent,
    InfoTipComponent,
    RoomKeepRunningComponent,
    PlayroomStatusChipComponent,
  ],
  templateUrl: './room-detail.html',
  styleUrl: './room-detail.css',
})
export class RoomDetailPageComponent implements OnDestroy, OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly actions = inject(PlayroomLifecycleService);
  private readonly connections = inject(PlayroomConnectService);
  private readonly notify = inject(ToastService);
  private readonly pageLoading = inject(PageLoadingService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly console = inject(CliConsoleService);
  readonly state = inject(PlayroomStateService);
  private readonly nodeStart = inject(PlayroomNodeStartService);
  private readonly roomActions = viewChild<PlayroomActionsHostComponent>('roomActions');
  readonly t3CodeHelpButton = viewChild<ElementRef<HTMLButtonElement>>('t3CodeHelpButton');
  private readonly connectRequested = signal(false);
  private readonly createSimilarRequested = signal(false);

  async copyLink(): Promise<void> {
    const room = this.room();
    if (!room) return;
    try {
      await copyToClipboard(roomDeepLink(room.playhouse, room.name));
      this.notify.toast(`Copied the link to ${room.name}`, 'ok');
    } catch (error) {
      this.notify.failure('Could not copy link', error);
    }
  }

  private readonly session = inject(AcloudSessionService);
  readonly sshAlias = sshAlias;
  readonly forwardedPortUrl = forwardedPortUrl;
  readonly hasTailnetHost = hasTailnetHost;
  /** Moves on the page's own refresh, so the idle times stay current without another timer. */
  readonly now = signal(Date.now());
  readonly idleStopRows = computed(() => {
    const room = this.room();
    return room ? describeIdleStopDetails(room, this.now()) : [];
  });
  readonly holdSupport = computed(() => this.session.featureSupport('IdleStop'));
  readonly sshCopied = signal(false);
  readonly t3CodeFound = signal(false);
  readonly hostCopied = signal(false);
  readonly copiedPort = signal<number | null>(null);

  async copySshCommand(): Promise<void> {
    const room = this.room();
    if (!room) return;
    await copyToClipboard(sshCommand(room.name));
    this.sshCopied.set(true);
  }

  async copyT3CodeAlias(): Promise<void> {
    const room = this.room();
    if (!room) return;
    try {
      await copyToClipboard(sshAlias(room.name));
      this.notify.toast('Copied the T3 Code SSH alias', 'ok');
    } catch (error) {
      this.notify.failure('Could not copy the T3 Code SSH alias', error);
    }
  }

  async copyDetails(): Promise<void> {
    const room = this.room();
    if (!room) return;
    try {
      const app = await wailsApi.getAppVersion();
      await copyToClipboard(describeRoomAsText(room, { app, acloud: this.session.version() }));
      this.notify.toast(`Copied the details of ${room.name}`, 'ok');
    } catch (error) {
      this.notify.failure('Could not copy room details', error);
    }
  }

  async copyPort(port: number): Promise<void> {
    const room = this.room();
    if (!room) return;
    await copyToClipboard(forwardedPortUrl(room, port) || String(port));
    this.copiedPort.set(port);
  }

  async openPort(event: MouseEvent, port: number): Promise<void> {
    event.preventDefault();
    const room = this.room();
    if (!room) return;
    const url = forwardedPortUrl(room, port);
    if (!url) return;
    try {
      await wailsApi.openUrlInDefaultBrowser(url);
    } catch (error) {
      this.notify.failure('Could not open forwarded port', error);
    }
  }

  readonly roomName = signal('');
  readonly describeOutdated = describeOutdated;
  readonly failsToPullImage = failsToPullImage;
  readonly renderCapabilities = renderCapabilities;
  readonly room = computed<Playroom | null>(
    () =>
      this.state
        .rooms()
        .find(
          (room) => room.name === this.roomName() && room.playhouse === this.state.playhouse(),
        ) ?? null,
  );
  readonly resourceTiles = computed(() => {
    const room = this.room();
    if (!room) return [];
    const usage = measurePlayroomUsage(room);
    const reservations = describeResourceReservations(room);
    const reservationNote = (reservation: { reserved: string | null; limit: string | null }) =>
      `Reserved ${reservation.reserved ?? 'Not reported'} · limit ${reservation.limit ?? 'Not reported'}`;
    const homeFolderSize = describeHomeFolderSize(room);
    return [
      {
        field: 'cpu',
        label: 'CPU',
        measurement: usage.cpu,
        note: reservationNote(reservations.cpu),
      },
      {
        field: 'memory',
        label: 'Memory',
        measurement: usage.memory,
        note: reservationNote(reservations.memory),
      },
      {
        field: 'homeFolderUsage',
        label: 'Home folder',
        measurement: usage.disk,
        // The usage text already carries the size.
        note:
          [
            homeFolderSize && !usage.disk ? `Size ${homeFolderSize}` : null,
            room.diskType === 'persistent' ? 'Kept when you stop' : null,
          ]
            .filter(Boolean)
            .join(' · ') || null,
      },
    ] satisfies {
      field: FoldableDetailField;
      label: string;
      measurement: typeof usage.cpu;
      note: string | null;
    }[];
  });
  readonly connection = computed(() => describeSshHost(this.room()?.host));
  readonly latestActivityId = computed(() => {
    const room = this.room();
    return room
      ? this.console.latestPlayroomOperation({
          name: room.name,
          playhouse: room.playhouse,
          scopeRevision: this.state.scopeRevision(),
        })
      : '';
  });
  private readonly connectionTarget = computed(
    () => ({
      name: this.room()?.name ?? '',
      playhouse: this.room()?.playhouse ?? '',
      scopeRevision: this.state.scopeRevision(),
    }),
    {
      equal: (previous, current) =>
        previous.name === current.name &&
        previous.playhouse === current.playhouse &&
        previous.scopeRevision === current.scopeRevision,
    },
  );
  /** Page state only: opening another room folds its unreported rows again. */
  readonly showUnreported = linkedSignal({
    source: this.connectionTarget,
    computation: () => false,
  });
  readonly unreportedFields = computed(() => {
    const room = this.room();
    return room ? unreportedDetailFields(room) : [];
  });
  private readonly foldedFields = computed(
    () => new Set<FoldableDetailField>(this.showUnreported() ? [] : this.unreportedFields()),
  );
  readonly connectionCommand = signal('');
  readonly connectionCommandFailure = signal('');
  readonly commandCopied = signal(false);
  private readonly commandRetry = signal(0);
  loading = false;
  refreshing = false;
  failure = '';
  private readonly stopPolling: () => void;

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((params) => {
      this.connectRequested.set(params.has(CONNECT_PLAYROOM_QUERY_PARAM));
      this.createSimilarRequested.set(params.has(CREATE_SIMILAR_QUERY_PARAM));
    });
    effect(() => {
      const requested = this.connectRequested();
      const room = this.room();
      const host = this.roomActions();
      const roomsLoaded = this.state.roomsLoadedFor() === this.state.playhouse();
      if (!requested || !host || (!room && !roomsLoaded)) return;
      untracked(() => {
        this.connectRequested.set(false);
        if (room) host.openConnect(room, 'connect');
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { [CONNECT_PLAYROOM_QUERY_PARAM]: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      });
    });
    effect(() => {
      const requested = this.createSimilarRequested();
      const room = this.room();
      const host = this.roomActions();
      const roomsLoaded = this.state.roomsLoadedFor() === this.state.playhouse();
      if (!requested || !host || (!room && !roomsLoaded)) return;
      untracked(() => {
        this.createSimilarRequested.set(false);
        if (room) host.openCreateSimilar(room);
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { [CREATE_SIMILAR_QUERY_PARAM]: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      });
    });
    effect(() => {
      if (!this.actions.loadError()) {
        this.failure = '';
        this.changeDetector.markForCheck();
      }
    });
    inject(ShortcutsService).registerPageActions(
      { refresh: () => void this.refreshRooms() },
      inject(DestroyRef),
    );
    this.route.paramMap
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe((params) => this.roomName.set(params.get('name') ?? ''));
    effect(() => {
      this.state.playhouse();
      this.state.scopeRevision();
      this.roomName();
      untracked(() => void this.refreshRooms());
    });
    effect((onCleanup) => {
      const target = this.connectionTarget();
      this.commandRetry();
      this.connectionCommand.set('');
      this.connectionCommandFailure.set('');
      this.commandCopied.set(false);
      this.sshCopied.set(false);
      this.hostCopied.set(false);
      this.copiedPort.set(null);
      if (!target.name || !target.playhouse) return;
      let active = true;
      onCleanup(() => {
        active = false;
      });
      void wailsApi
        .previewConnectPlayroom({
          Name: target.name,
          Playhouse: target.playhouse,
          ForwardAgent: false,
        })
        .then((commandArguments) => {
          if (!active) return;
          if (!commandArguments.length) throw new Error('The CLI returned no connection command.');
          this.connectionCommand.set(commandArguments.join(' '));
        })
        .catch((error) => {
          if (active) this.connectionCommandFailure.set(describeError(error));
        });
    });
    // No read of its own when shown again: the room list service already reads then.
    this.stopPolling = repeatWhileTheWindowIsVisible(
      () => {
        this.now.set(Date.now());
        void this.refreshRooms(true);
      },
      10000,
      false,
    );
  }

  async ngOnInit(): Promise<void> {
    try {
      const status = await wailsApi.getT3CodePathStatus();
      this.t3CodeFound.set(status.Found);
    } catch {
      this.t3CodeFound.set(false);
    }
  }

  ngOnDestroy(): void {
    this.stopPolling();
  }

  goBack(): void {
    void this.router.navigate(['/rooms']);
  }

  ageLabel(): string {
    const room = this.room();
    return formatRoomAge(room?.ageMin ?? null);
  }

  /** Image, owner and age on one line; what acloud did not report is left out here and folded below. */
  readonly headerFacts = computed(() => {
    const room = this.room();
    if (!room) return [];
    const user = this.state.user();
    const owner =
      room.owner && (user !== '' && room.owner === user ? 'yours' : room.owner.split('@')[0]);
    return [room.image, owner, room.createdAt ? this.ageLabel() : ''].filter(Boolean);
  });

  /** The owner is only a row when it is someone else; yours is in the header. */
  readonly ownerRowValue = computed(() => {
    const owner = this.room()?.owner ?? '';
    return owner && owner !== this.state.user() ? owner : null;
  });

  readonly sshCommandText = computed(() => sshCommand(this.roomName()));

  /** The note about "none" is only useful when one of the reservations or limits says it. */
  readonly showsNoneNote = computed(() =>
    this.resourceTiles().some((tile) => tile.note?.includes('none')),
  );

  /** Whether the row has anything to show: an action, or the command that is running. */
  readonly showsActions = computed(
    () =>
      !!this.actions.pendingOperation(this.roomName()) ||
      ['ready', 'stopped', 'failed'].includes(this.room()?.status ?? ''),
  );

  /** A colleague's stopped room only offers Start; see startsAsPartOfConnect. */
  startsAsPartOfConnect(): boolean {
    const room = this.room();
    return !room || startsAsPartOfConnect(room, this.state.user());
  }

  openHold(): void {
    const room = this.room();
    if (room) this.roomActions()?.openHold(room);
  }

  /** The status's tone, so the transitional banner can be coloured by it. */
  statusTone(): string {
    return STATUS[this.room()?.status ?? 'creating']?.tone ?? 'busy';
  }

  /** Everything besides the status actions; copying stays available while an operation runs. */
  readonly moreMenuItems = computed<MenuItem[]>(() => [
    { label: 'Copy link', icon: 'pi pi-link', command: () => void this.copyLink() },
    { label: 'Copy details', icon: 'pi pi-copy', command: () => void this.copyDetails() },
    { separator: true },
    ...(this.room()?.status === 'stopped'
      ? [
          {
            label: 'Start',
            icon: 'pi pi-power-off',
            disabled: !!this.actions.pendingOperation(this.roomName()),
            command: () => this.startRoom(),
          },
        ]
      : []),
    // A failed room has Create similar as a button, so the menu would only repeat it.
    ...(this.room()?.status === 'failed'
      ? []
      : [
          {
            label: 'Create similar',
            icon: 'pi pi-plus',
            disabled: !!this.actions.pendingOperation(this.roomName()),
            command: () => this.openCreateSimilar(),
          },
        ]),
    {
      label: 'Delete playroom',
      icon: 'pi pi-trash',
      styleClass: 'menu-item-danger',
      disabled: !!this.actions.pendingOperation(this.roomName()),
      command: () => this.askDelete(),
    },
  ]);

  statusDescription(): string {
    const r = this.room();
    return r ? (this.nodeStart.hintFor(r) ?? statusDescription(r)) : '';
  }

  ownerLabel(): string {
    const r = this.room();
    return r ? formatOwnerLabel(r, this.state.user()) : '';
  }

  isTransitional(): boolean {
    const r = this.room();
    return r ? isTransitional(r.status) : false;
  }

  // ── Connect / update ───────────────────────────────────────────────────────

  /** One click: connects with the last choices, and starts a stopped room first. */
  connect(): void {
    const room = this.room();
    if (room && !this.actions.pendingOperation(room.name))
      void this.connections.connectDirectly(room);
  }

  /** What sits behind the arrow next to Connect. */
  readonly connectMenuItems = computed<MenuItem[]>(() => {
    const items: MenuItem[] = [];
    if (this.room()?.status === 'ready') {
      items.push({
        label: this.sshCopied() ? 'Copied' : 'Copy SSH command',
        icon: 'pi pi-copy',
        description: sshCommand(this.roomName()),
        command: () => void this.copySshCommand(),
      });
      const host = this.connection().copyableHost;
      if (host) {
        items.push({
          label: this.hostCopied() ? 'Copied' : 'Copy host',
          icon: 'pi pi-copy',
          description: host,
          command: () => void this.copyHost(),
        });
      }
    }
    items.push({
      label: 'Connect with other options…',
      icon: 'pi pi-sliders-h',
      description: CONNECT_WITH_OPTIONS_DESCRIPTION,
      command: () => this.openConnect('connect'),
    });
    return items;
  });

  openConnect(tab: ConnectTab): void {
    const room = this.room();
    if (room) this.roomActions()?.openConnect(room, tab);
  }

  openCreateSimilar(): void {
    const room = this.room();
    if (room) this.roomActions()?.openCreateSimilar(room);
  }

  openUpdate(): void {
    if (this.actions.pendingOperation(this.roomName())) return;
    const room = this.room();
    if (room) this.roomActions()?.openUpdate(room);
  }

  // ── Lifecycle actions ──────────────────────────────────────────────────────

  startRoom(): void {
    const room = this.room();
    if (room) void this.actions.start(room);
  }

  stopRoom(): void {
    const room = this.room();
    if (room) void this.actions.stop(room);
  }

  // ── Delete ─────────────────────────────────────────────────────────────────

  askDelete(): void {
    if (this.actions.pendingOperation(this.roomName())) return;
    const room = this.room();
    if (room) this.roomActions()?.openDelete(room);
  }

  onDeleted(): void {
    void this.router.navigate(['/rooms']);
  }

  async copyHost(): Promise<void> {
    const room = this.room();
    const host = this.connection().copyableHost;
    if (!room || !host) return;
    await copyToClipboard(host);
    if (this.room()?.name === room.name && this.room()?.host === host) this.hostCopied.set(true);
  }

  retryConnectionCommand(): void {
    this.commandRetry.update((attempt) => attempt + 1);
  }

  async copyConnectionCommand(): Promise<void> {
    const command = this.connectionCommand();
    if (!command) return;
    await copyToClipboard(command);
    if (this.connectionCommand() === command) this.commandCopied.set(true);
  }

  openRoomActivity(): void {
    const operationId = this.latestActivityId();
    if (operationId) this.console.open(operationId);
  }

  isFolded(field: FoldableDetailField): boolean {
    return this.foldedFields().has(field);
  }

  /** A fully folded section keeps its heading and says Not reported once. */
  isSectionFolded(section: FullyFoldableDetailSection): boolean {
    return FULLY_FOLDABLE_DETAIL_SECTIONS[section].every((field) => this.isFolded(field));
  }

  unreportedToggleLabel(): string {
    if (this.showUnreported()) return 'Hide details that are not reported';
    const count = this.unreportedFields().length;
    return `Show ${count} more ${count === 1 ? 'detail' : 'details'}`;
  }

  toggleUnreported(): void {
    this.showUnreported.update((shown) => !shown);
  }

  readonly refreshAfterFix = () => this.refreshRooms();

  async refreshRooms(background = false): Promise<void> {
    if (this.refreshing) return;
    this.refreshing = true;
    this.loading = !this.room();
    const playhouse = this.state.playhouse();
    const revision = this.state.scopeRevision();
    try {
      await this.pageLoading.runAndShowIndicatorIf(!background, () =>
        this.actions.reload(playhouse),
      );
      this.failure = '';
    } catch (error) {
      if (revision === this.state.scopeRevision() && playhouse === this.state.playhouse()) {
        this.failure = describeError(error);
        if (!background)
          this.notify.failure('Could not load the playroom', error, '', this.actions.loadFix());
      }
    } finally {
      this.loading = false;
      this.refreshing = false;
      this.changeDetector.markForCheck();
      if (revision !== this.state.scopeRevision() || playhouse !== this.state.playhouse())
        void this.refreshRooms();
    }
  }
}
