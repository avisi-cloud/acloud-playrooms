import { TooltipModule } from 'primeng/tooltip';
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  OnDestroy,
  Input,
  Output,
  computed,
  signal,
} from '@angular/core';
import { MenuItem } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { MenuModule } from 'primeng/menu';
import { STATUS } from '../../data';
import { Playroom } from '../../models';
import { measurePlayroomUsage } from '../../utils/playroom-usage';
import { UsageMeterComponent } from '../usage-meter/usage-meter';
import {
  describeOutdated,
  copyToClipboard,
  sshCommand,
  formatRoomAge,
  shortImageName,
  ownerLabel as formatOwnerLabel,
  statusLabel as formatStatusLabel,
  statusIconClass as formatStatusIconClass,
  statusTooltip as formatStatusTooltip,
  statusDescription as formatStatusDescription,
  showsStartupProgress,
} from '../../utils';
import { describeSshHost } from '../../utils/playroom-connection';

/**
 * A single playroom card for the overview grid. Presentational: it emits an
 * event per action, and the list screen owns the behaviour.
 */
@Component({
  selector: 'app-playroom-card',
  imports: [TooltipModule, CommonModule, ButtonModule, MenuModule, UsageMeterComponent],
  templateUrl: './playroom-card.html',
  styleUrl: './playroom-card.css',
  // PlayroomStateService rebuilds room objects rather than mutating them, so the
  // card only needs to re-render when its inputs change.
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlayroomCardComponent implements OnDestroy {
  @Output() doubleClickRoom = new EventEmitter<string>();
  private clickTimer?: ReturnType<typeof setTimeout>;
  readonly sshCopied = signal(false);
  readonly hostCopied = signal(false);

  ngOnDestroy(): void {
    clearTimeout(this.clickTimer);
  }

  @Input() selectMode = false;
  @Input() selected = false;
  @Input() selectionDisabled = false;
  @Output() selectRoom = new EventEmitter<{ name: string; shiftKey: boolean }>();

  onSelect(event: MouseEvent | KeyboardEvent): void {
    if (!this.selectionDisabled && this.currentUser && this.room.owner === this.currentUser)
      this.selectRoom.emit({ name: this.room.name, shiftKey: event.shiftKey });
  }

  onCardClick(event?: MouseEvent): void {
    clearTimeout(this.clickTimer);
    if (this.selectMode || event?.metaKey || event?.ctrlKey || event?.shiftKey) {
      if (event) this.onSelect(event);
      return;
    }
    this.clickTimer = setTimeout(() => this.openRoom.emit(this.room.name), 500);
  }

  onCardDoubleClick(event: MouseEvent): void {
    if (this.selectMode || event.metaKey || event.ctrlKey || event.shiftKey) return;
    if ((event.target as HTMLElement).closest('button, p-button, .card-actions, p-menu')) return;
    clearTimeout(this.clickTimer);
    if (this.room.status === 'ready' && !this.pendingOperation)
      this.doubleClickRoom.emit(this.room.name);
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

  @Input() pinned = false;
  @Input() size: 'compact' | 'large' = 'compact';
  @Output() pinRoom = new EventEmitter<string>();
  @Input() currentUser = '';
  @Input() pendingOperation = '';
  @Input() nodeStartHint: string | null = null;

  @Output() openRoom = new EventEmitter<string>();
  @Output() connectRoom = new EventEmitter<string>();
  @Output() openInEditor = new EventEmitter<string>();
  @Output() startRoom = new EventEmitter<string>();
  @Output() stopRoom = new EventEmitter<string>();
  @Output() createSimilarRoom = new EventEmitter<string>();
  @Output() editRoom = new EventEmitter<string>();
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
    ].flatMap(({ label, measure }) => (measure ? [{ label, ...measure }] : []));
  });

  private readonly roomSignal = signal<Playroom>({} as Playroom);

  get initial(): string {
    return (this.room.name?.[0] || 'P').toUpperCase();
  }

  storageKindName(): string {
    return this.room.ephemeral ? 'Ephemeral storage' : 'Persistent storage';
  }

  storageKindDescription(): string {
    return this.room.ephemeral
      ? 'Ephemeral storage — the disk is discarded when the playroom goes'
      : 'Persistent storage — the disk survives a stop';
  }

  storageKindIcon(): string {
    return this.room.ephemeral ? 'pi pi-stopwatch' : 'pi pi-save';
  }

  ageLabel(): string {
    return formatRoomAge(this.room.ageMin);
  }

  ownerLabel(): string {
    return formatOwnerLabel(this.room, this.currentUser);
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
      title: 'Works after the first Connect or Open.',
      command: () => void this.copySshCommand(),
    });

    if (room.status !== 'failed') {
      items.push({
        label: 'Edit',
        icon: 'pi pi-pencil',
        command: () => this.editRoom.emit(room.name),
      });
    }

    items.push({
      label: 'Create similar',
      icon: 'pi pi-plus',
      command: () => this.createSimilarRoom.emit(room.name),
    });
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
