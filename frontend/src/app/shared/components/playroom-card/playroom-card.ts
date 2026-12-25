import { TooltipModule } from 'primeng/tooltip';
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
  computed,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MenuItem } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { MenuModule } from 'primeng/menu';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { STATUS } from '../../data';
import { Playroom } from '../../models';
import {
  ALMOST_FULL_FRACTION,
  formatQuantity,
  measurePlayroomUsage,
} from '../../utils/playroom-usage';
import { ConnectSplitButtonComponent } from '../connect-split-button/connect-split-button';
import { DescribedMenuItemComponent } from '../described-menu-item/described-menu-item';
import { PlayroomStatusChipComponent } from '../playroom-status-chip/playroom-status-chip';
import { UsageMeterComponent, UsageTone } from '../usage-meter/usage-meter';
import {
  describeOutdated,
  copyToClipboard,
  sshCommand,
  formatRoomAge,
  shortImageName,
  statusLabel as formatStatusLabel,
  statusIconClass as formatStatusIconClass,
  statusTooltip as formatStatusTooltip,
  statusDescription as formatStatusDescription,
  showsStartupProgress,
  ownerLabel as formatOwnerLabel,
  startsAsPartOfConnect,
  CONNECT_WITH_OPTIONS_DESCRIPTION,
  failsToPullImage,
} from '../../utils';
import { describeIdleStopOnCard } from '../../utils/idle-stop';
import { HoldSupport, describeHoldMenu } from '../../utils/room-hold';
import { describeSshHost } from '../../utils/playroom-connection';

/** Disk sizes read like the rest of the page (GiB); an unreadable value stays as reported. */
function diskText(disk: string): string | null {
  return disk ? (formatQuantity(disk, 'GiB') ?? disk) : null;
}

interface UsageItem {
  label: string;
  text: string;
  usedFraction: number | null;
  tone: UsageTone;
}

/**
 * A single playroom card for the overview grid. Presentational: it emits an
 * event per action, and the list screen owns the behaviour.
 */
@Component({
  selector: 'app-playroom-card',
  imports: [
    TooltipModule,
    CommonModule,
    FormsModule,
    ButtonModule,
    ToggleSwitchModule,
    MenuModule,
    ConnectSplitButtonComponent,
    DescribedMenuItemComponent,
    UsageMeterComponent,
    PlayroomStatusChipComponent,
  ],
  templateUrl: './playroom-card.html',
  styleUrl: './playroom-card.css',
  // PlayroomStateService rebuilds room objects rather than mutating them, so the
  // card only needs to re-render when its inputs change.
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlayroomCardComponent {
  readonly sshCopied = signal(false);
  readonly hostCopied = signal(false);

  @Input() selectMode = false;
  @Input() selected = false;
  @Input() selectionDisabled = false;
  @Output() selectRoom = new EventEmitter<{ name: string; shiftKey: boolean }>();

  onSelect(event: MouseEvent | KeyboardEvent): void {
    if (!this.selectionDisabled && this.currentUser && this.room.owner === this.currentUser)
      this.selectRoom.emit({ name: this.room.name, shiftKey: event.shiftKey });
  }

  onCardClick(event?: MouseEvent): void {
    if (this.selectMode || event?.metaKey || event?.ctrlKey || event?.shiftKey) {
      if (event) this.onSelect(event);
      return;
    }
    this.openRoom.emit(this.room.name);
  }

  async copySshCommand(): Promise<void> {
    await copyToClipboard(sshCommand(this.room.name));
    this.sshCopied.set(true);
  }

  @Input({ required: true })
  set room(value: Playroom) {
    if (value.name !== this.room.name || value.host !== this.room.host) this.hostCopied.set(false);
    this.roomSignal.set(value);
  }
  get room(): Playroom {
    return this.roomSignal();
  }

  /** The page's clock in milliseconds: the idle line counts down from it, so no card runs a timer. */
  @Input()
  set now(value: number) {
    this.nowSignal.set(value);
  }
  /** What the running acloud says about playroom hold; null until that is known. */
  @Input()
  set holdSupport(value: HoldSupport | null) {
    this.holdSupportSignal.set(value);
  }
  @Input() pinned = false;
  @Output() pinRoom = new EventEmitter<string>();
  @Input()
  set currentUser(value: string) {
    this.currentUserSignal.set(value);
  }
  get currentUser(): string {
    return this.currentUserSignal();
  }
  private readonly currentUserSignal = signal('');
  @Input() pendingOperation = '';
  /** Whether a terminal opens by itself when this room that is being created is ready. */
  @Input() connectWhenReady = false;
  @Output() connectWhenReadyChange = new EventEmitter<boolean>();
  @Input() nodeStartHint: string | null = null;

  @Output() openRoom = new EventEmitter<string>();
  @Output() connectRoom = new EventEmitter<string>();
  @Output() connectWithOptions = new EventEmitter<string>();
  @Output() openInEditor = new EventEmitter<string>();
  @Output() startRoom = new EventEmitter<string>();
  @Output() stopRoom = new EventEmitter<string>();
  @Output() createSimilarRoom = new EventEmitter<string>();
  @Output() editRoom = new EventEmitter<string>();
  @Output() keepRoomRunning = new EventEmitter<string>();
  @Output() stopKeepingRoomRunning = new EventEmitter<string>();
  @Output() deleteRoom = new EventEmitter<string>();

  readonly statusMap = STATUS;
  readonly showsStartupProgress = computed(() => showsStartupProgress(this.roomSignal().status));
  readonly statusDescription = computed(() => formatStatusDescription(this.roomSignal()));
  readonly outdatedBadge = computed(() => describeOutdated(this.roomSignal()));
  readonly usage = computed(() => measurePlayroomUsage(this.roomSignal()));
  readonly shortImage = computed(() => shortImageName(this.roomSignal().image ?? ''));
  // Only a shortened image needs the full reference in a tooltip.
  readonly imageShortened = computed(() => this.shortImage() !== (this.roomSignal().image ?? ''));
  readonly connection = computed(() => describeSshHost(this.roomSignal().host));

  async copyHost(): Promise<void> {
    const { name, host } = this.room;
    const copyableHost = this.connection().copyableHost;
    if (!copyableHost) return;
    await copyToClipboard(copyableHost);
    if (this.room.name === name && this.room.host === host) this.hostCopied.set(true);
  }

  readonly reportedUsage = computed(() => {
    const { cpu, memory, disk } = this.usage();
    return [
      { label: 'CPU used', measure: cpu },
      { label: 'Memory used', measure: memory },
      { label: 'Disk used', measure: disk },
    ].flatMap(({ label, measure }) =>
      measure
        ? [
            {
              label,
              ...measure,
              tone: (measure.usedFraction ?? 0) >= ALMOST_FULL_FRACTION ? 'warning' : 'normal',
            } satisfies UsageItem,
          ]
        : [],
    );
  });

  /** Disk size moves to the sub line when there is no usage to show it beside. */
  readonly subDisk = computed(() => {
    const room = this.roomSignal();
    return room.status === 'ready' && !this.reportedUsage().length ? diskText(room.disk) : null;
  });

  readonly keptFilesNote = computed(() => {
    const room = this.roomSignal();
    if (room.status !== 'stopped' || room.diskType !== 'persistent') return null;
    const disk = diskText(room.disk);
    return disk ? `Your files are kept (${disk}).` : 'Your files are kept.';
  });

  readonly imagePullFailure = computed(() => failsToPullImage(this.roomSignal()));

  /** Whether Connect has an arrow with the rest; the list row keeps those in its ⋯ menu. */
  protected readonly connectArrow: boolean = true;

  /** Whether Connect starts this stopped room first; a colleague's room only offers Start. */
  readonly startsAndConnects = computed(() =>
    startsAsPartOfConnect(this.roomSignal(), this.currentUserSignal()),
  );

  /** What sits behind the arrow next to Connect, from the same pieces as the ⋯ menu. */
  readonly connectMenuItems = computed<MenuItem[]>(() => {
    const room = this.roomSignal();
    const items: MenuItem[] = [];
    if (room.status === 'ready') {
      items.push({
        label: this.sshCopied() ? 'Copied' : 'Copy SSH command',
        icon: 'pi pi-copy',
        description: sshCommand(room.name),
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
      command: () => this.connectWithOptions.emit(room.name),
    });
    return items;
  });

  /** Whether Create similar is a button on a failed room, so its menu entry would only repeat it. */
  protected readonly createSimilarButtonOnFailedRoom: boolean = true;

  /** Resize only on your own room, from the same 80% limit the meters use. */
  readonly showsResize = computed(() => {
    const room = this.roomSignal();
    return (
      room.status === 'ready' &&
      !!this.currentUserSignal() &&
      room.owner === this.currentUserSignal() &&
      this.reportedUsage().some((metric) => metric.tone === 'warning')
    );
  });

  /** What the room reports about a failure; null when it reports nothing. */
  readonly failureNote = computed(() => {
    const room = this.roomSignal();
    return room.status === 'failed' ? formatStatusTooltip(room) || null : null;
  });

  private readonly roomSignal = signal<Playroom>({} as Playroom);
  private readonly nowSignal = signal(Date.now());
  private readonly holdSupportSignal = signal<HoldSupport | null>(null);
  /** Why the room will or will not stop for being idle; null when acloud says nothing. */
  readonly idleStopLine = computed(() =>
    describeIdleStopOnCard(this.roomSignal(), this.nowSignal()),
  );

  get initial(): string {
    return (this.room.name?.[0] || 'P').toUpperCase();
  }

  ageText(): string | null {
    return this.room.ageMin === null ? null : this.ageLabel();
  }

  ageLabel(): string {
    return formatRoomAge(this.room.ageMin);
  }

  /** Used by the list row, which spells out the owner even for yourself. */
  ownerLabel(): string {
    return formatOwnerLabel(this.room, this.currentUser);
  }

  /** The owner is only named when it is someone else. */
  ownerName(): string | null {
    const { owner } = this.room;
    return owner && owner !== this.currentUser ? owner.split('@')[0] : null;
  }

  statusLabel(): string {
    return formatStatusLabel(this.room);
  }

  statusIconClass(): string {
    return formatStatusIconClass(this.room.status);
  }

  statusTooltip(): string {
    return formatStatusTooltip(this.room);
  }

  /** Enter and Space open the card; Space must not also scroll the grid. */
  onCardKeydown(event: KeyboardEvent): void {
    // A child button owns its own Enter/Space activation.
    if (event.target !== event.currentTarget) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (this.selectMode || event.metaKey || event.ctrlKey || event.shiftKey) this.onSelect(event);
    else this.openRoom.emit(this.room.name);
  }

  /** Set by a view that has no Stop or Open in editor button of its own. */
  protected readonly runActionsInMenu: boolean = false;

  /** Details and secondary actions are available from the overflow menu. */
  readonly menuItems = computed<MenuItem[]>(() => {
    const room = this.roomSignal();
    const items: MenuItem[] = [
      {
        label: 'Open details',
        icon: 'pi pi-arrow-right',
        command: () => this.openRoom.emit(room.name),
      },
    ];

    items.push({
      label: this.sshCopied() ? 'Copied' : 'Copy SSH command',
      icon: 'pi pi-copy',
      description: sshCommand(room.name),
      title: 'Works after the first Connect or Open.',
      command: () => void this.copySshCommand(),
    });

    if (room.status === 'stopped') {
      items.push({
        label: 'Start',
        icon: 'pi pi-power-off',
        command: () => this.startRoom.emit(room.name),
      });
    }
    if (!this.connectArrow && (room.status === 'ready' || room.status === 'stopped')) {
      items.push({
        label: 'Connect with other options…',
        icon: 'pi pi-sliders-h',
        description: CONNECT_WITH_OPTIONS_DESCRIPTION,
        command: () => this.connectWithOptions.emit(room.name),
      });
    }
    if (this.runActionsInMenu && room.status === 'ready') {
      items.push(
        {
          label: 'Open in editor',
          icon: 'pi pi-code',
          command: () => this.openInEditor.emit(room.name),
        },
        {
          label: 'Stop',
          icon: 'pi pi-stop-circle',
          command: () => this.stopRoom.emit(room.name),
        },
      );
    }

    if (room.status !== 'failed') {
      items.push({
        label: 'Edit',
        icon: 'pi pi-pencil',
        command: () => this.editRoom.emit(room.name),
      });
    }

    for (const entry of describeHoldMenu(room, this.holdSupportSignal(), this.nowSignal())) {
      items.push({
        label: entry.label,
        icon: entry.action === 'choose' ? 'pi pi-clock' : 'pi pi-history',
        disabled: entry.disabled,
        title: entry.hint,
        command: () =>
          (entry.action === 'choose' ? this.keepRoomRunning : this.stopKeepingRoomRunning).emit(
            room.name,
          ),
      });
    }
    if (!(room.status === 'failed' && this.createSimilarButtonOnFailedRoom)) {
      items.push({
        label: 'Create similar',
        icon: 'pi pi-plus',
        command: () => this.createSimilarRoom.emit(room.name),
      });
    }
    items.push({ separator: true });
    items.push({
      label: 'Delete',
      icon: 'pi pi-trash',
      styleClass: 'menu-item-danger',
      command: () => this.deleteRoom.emit(room.name),
    });
    return items;
  });
}
