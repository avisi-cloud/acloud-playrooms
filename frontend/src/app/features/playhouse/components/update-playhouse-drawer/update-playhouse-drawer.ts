import { OverlayFocusDirective } from '../../../../shared/directives/overlay-focus';
import { FieldDescriptionDirective } from '../../../../shared/directives/field-description';
import { TooltipModule } from 'primeng/tooltip';
import { describeComparison } from '../../../../shared/components/setting-changes/setting-changes';
import { describeLayout } from '../../../../shared/utils/playhouse-layout';
import { describeChanges, PlayhouseUpdateField } from './describe-changes';
import { CommonModule } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MenuItem } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DrawerModule } from 'primeng/drawer';
import { InputTextModule } from 'primeng/inputtext';
import { Menu, MenuModule } from 'primeng/menu';
import { SelectModule } from 'primeng/select';
import {
  CommandPreviewComponent,
  InfoTipComponent,
  StringListEditorComponent,
  SwitchRowComponent,
} from '../../../../shared/components';
import { ToastService } from '../../../../core/services/toast';
import {
  DEFAULT_CONNECTION_PATH_HINT,
  IP_ALLOWLIST_HINT,
  PLAYHOUSE_CONNECTION_PATHS,
  PLAYHOUSE_EXPOSURES,
} from '../../../../shared/data';
import {
  NodePoolDetails,
  PlayhouseEntry,
  PlayhouseUpdateInput,
  wailsApi,
} from '../../../../core/services/wails-api';
import { TypeToFilterSelectDirective } from '../../../../shared/directives';
import {
  DONT_WAIT,
  toUpdateChannelOptions,
  UpdateChannelOption,
  waitChoices,
} from '../../../../shared/utils';
import { missingNodePools, PlayhouseNodePoolKind } from './missing-node-pools';

export interface UpdatePlayhouseForm {
  updateChannel: string;
  exposure: string;
  defaultVia: string;
  resetAllowlist: boolean;
  removeIPs: string[];
  allowIPs: string[];
  allowCurrentIP: boolean;
  tailscaleOAuthClientID: string;
  tailscaleOAuthClientSecret: string;
  maxPlayroomNodes: number;
  maxPrivilegedNodes: number;
  /** Only for a node pool the update has to add; the drawer shows them then. */
  nodeType: string;
  systemNodeType: string;
  playroomNodeType: string;
  privilegedNodeType: string;
  nodeCount: number;
  waitTimeout: string;
}

function filled(values: string[]): string[] {
  return values.map((value) => value.trim()).filter(Boolean);
}

/** Nothing chosen means "leave it as it is", so the form starts empty. */
function blankForm(): UpdatePlayhouseForm {
  return {
    updateChannel: '',
    exposure: '',
    defaultVia: '',
    resetAllowlist: false,
    removeIPs: [''],
    allowIPs: [''],
    allowCurrentIP: false,
    tailscaleOAuthClientID: '',
    tailscaleOAuthClientSecret: '',
    maxPlayroomNodes: 0,
    maxPrivilegedNodes: 0,
    nodeType: '',
    systemNodeType: '',
    playroomNodeType: '',
    privilegedNodeType: '',
    nodeCount: 0,
    waitTimeout: '20m',
  };
}

/** "Edit playhouse": the settings `acloud playhouse update` can change on an existing playhouse. */
@Component({
  selector: 'app-update-playhouse-drawer',
  imports: [
    OverlayFocusDirective,
    FieldDescriptionDirective,
    TooltipModule,
    CommonModule,
    FormsModule,
    DrawerModule,
    ButtonModule,
    InputTextModule,
    MenuModule,
    SelectModule,
    SwitchRowComponent,
    CommandPreviewComponent,
    InfoTipComponent,
    StringListEditorComponent,
    TypeToFilterSelectDirective,
  ],
  templateUrl: './update-playhouse-drawer.html',
  styleUrl: './update-playhouse-drawer.css',
})
export class UpdatePlayhouseDrawerComponent implements OnChanges {
  /** Backend-generated, so the preview is the arguments that will run. */
  readonly previewUpdate = wailsApi.previewUpdatePlayhouse;

  @Input() visible = false;
  @Output() visibleChange = new EventEmitter<boolean>();
  @Input() playhouse: PlayhouseEntry | null = null;

  /** What bringing the layout up to date adds, empty when the layout is not outdated. */
  get layoutBenefit(): string {
    return describeLayout(this.playhouse).benefit;
  }
  @Output() update = new EventEmitter<{ input: Partial<PlayhouseUpdateInput>; slug: string }>();

  form: UpdatePlayhouseForm = blankForm();
  /** Null while unknown: node types are then not offered, since no pool is known to be added. */
  nodePools: NodePoolDetails[] | null = null;
  nodePoolsError = '';
  updateChannelOptions: UpdateChannelOption[] = [];
  updateChannelsLoading = false;
  updateChannelsError = '';
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly toast = inject(ToastService);
  readonly ipAllowlistHint = IP_ALLOWLIST_HINT;
  readonly maxNodesTip = 'Zero keeps the current maximum of that node pool.';

  /** Blank first: an unset exposure leaves the playhouse's own in place. */
  readonly exposureOptions = [
    { id: '', label: 'Leave unchanged', hint: 'Keep the current connectivity' },
    ...PLAYHOUSE_EXPOSURES,
  ];

  /** Blank keeps the current path; "auto" is how update clears it back to each room's own. */
  readonly defaultViaOptions = [
    { id: '', label: 'Leave unchanged', hint: 'Keep the current default path' },
    {
      id: 'auto',
      label: "Each playroom's own",
      hint: 'Clear the default; each playroom is reached as it is exposed',
    },
    ...PLAYHOUSE_CONNECTION_PATHS,
  ];
  readonly defaultConnectionPathHint = DEFAULT_CONNECTION_PATH_HINT;

  // ── Footer ─────────────────────────────────────────────────────────────────

  @ViewChild(CommandPreviewComponent) private commandPreview?: CommandPreviewComponent;
  /** The command is built either way, so Copy command works while it is folded away. */
  commandShown = false;
  moreActionsOpen = false;
  moreActions: MenuItem[] = [];

  async copyCommand(): Promise<void> {
    if (!this.commandPreview?.resolvedCommand()) {
      this.toast.toast('The command is not ready yet.', 'warn');
      return;
    }
    await this.commandPreview.copyCommandToClipboard();
  }

  commandCopied(): void {
    this.toast.toast('Command copied');
  }

  openMoreActions(event: Event, menu: Menu): void {
    this.moreActions = [
      {
        label: 'Bring up to date',
        icon: 'pi pi-refresh',
        title: 'Update with no changes: converge to the playhouse layout this acloud ships',
        command: () => this.submitBringUpToDate(),
      },
      {
        label: 'Clear changes',
        icon: 'pi pi-undo',
        disabled: !this.hasChanges(),
        command: () => this.clearChanges(),
      },
    ];
    menu.toggle(event);
  }

  clearChanges(): void {
    this.form = blankForm();
  }

  /** Wait until it's ready: a timeout, never "don't wait", which update cannot do. */
  waitOptions() {
    return waitChoices(this.form.waitTimeout).filter((choice) => choice.value !== DONT_WAIT);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['visible'] && this.visible) {
      this.form = blankForm();
      this.commandShown = false;
      void this.loadNodePools();
      void this.loadUpdateChannels();
    }
  }

  /** A failed read leaves the select editable, so the channel can still be typed. */
  async loadUpdateChannels(): Promise<void> {
    this.updateChannelsLoading = true;
    this.updateChannelsError = '';
    try {
      this.updateChannelOptions = toUpdateChannelOptions(await wailsApi.listUpdateChannels());
    } catch (err) {
      this.updateChannelsError = err instanceof Error ? err.message : String(err);
      this.updateChannelOptions = [];
    } finally {
      this.updateChannelsLoading = false;
      this.changeDetector.markForCheck();
    }
  }

  /** Read once per opening: the pools hardly change while a form is filled in. */
  async loadNodePools(): Promise<void> {
    const opened = this.playhouse;
    this.nodePools = null;
    this.nodePoolsError = '';
    if (!opened) return;
    try {
      const pools = await wailsApi.listPlayhouseNodePools(opened.Identity);
      if (this.visible && this.playhouse === opened) this.nodePools = pools;
    } catch (err) {
      if (this.visible && this.playhouse === opened)
        this.nodePoolsError = err instanceof Error ? err.message : String(err);
    }
    this.changeDetector.markForCheck();
  }

  /** The pools this update will add, none while the pools are unknown. */
  missingPools(): PlayhouseNodePoolKind[] {
    return this.nodePools ? missingNodePools(this.nodePools) : [];
  }

  /** "privileged", or "system and privileged", for the sentence above the fields. */
  missingPoolNames(): string {
    const names = this.missingPools();
    return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
  }

  addsPool(kind: PlayhouseNodePoolKind): boolean {
    return this.missingPools().includes(kind);
  }

  /** The node type that fits every added pool, which only helps when more than one is added. */
  addsSeveralPools(): boolean {
    return this.missingPools().length > 1;
  }

  /** The slug without the prefix, which is what the command takes as NAME. */
  shortName(): string {
    return (this.playhouse?.Slug ?? '').replace(/^playhouse-/, '');
  }

  /**
   * Switching a playhouse onto Tailscale for the first time needs credentials;
   * they are stored in-cluster, so a playhouse already on Tailscale can be
   * re-converged without them.
   */
  showsTailscaleCredentials(): boolean {
    return this.form.exposure === 'tailscale';
  }

  /** Run without a terminal, update never offers your IP for a switch to NodePort, so the toggle does. */
  onExposureChange(exposure: string): void {
    this.form.exposure = exposure;
    if (exposure === 'nodeport') this.form.allowCurrentIP = true;
  }

  /** Whether anything would actually change. */
  hasChanges(): boolean {
    return this.changes().some((change) => change.changed);
  }

  changes() {
    return describeChanges(this.playhouse, this.form, this.missingPools());
  }

  comparisonFor(field: PlayhouseUpdateField): string {
    return describeComparison(this.changes().find((change) => change.field === field));
  }

  actionSummary(): string {
    return this.changes()
      .filter((change) => change.changed && !change.comparison)
      .map((change) => change.label)
      .join(' · ');
  }

  cardChanged(...fields: PlayhouseUpdateField[]): boolean {
    return this.changes().some((change) => fields.includes(change.field) && change.changed);
  }

  changeCount(): number {
    return this.changes().filter((change) => change.changed).length;
  }

  previewInput(): Partial<PlayhouseUpdateInput> {
    return {
      Name: this.shortName(),
      UpdateChannel: this.form.updateChannel.trim(),
      Exposure: this.form.exposure,
      DefaultVia: this.form.defaultVia,
      ResetAllowlist: this.form.resetAllowlist,
      RemoveIPs: filled(this.form.removeIPs),
      AllowIPs: filled(this.form.allowIPs),
      AllowCurrentIP: this.form.allowCurrentIP,
      TailscaleOAuthClientID: this.showsTailscaleCredentials()
        ? this.form.tailscaleOAuthClientID
        : '',
      TailscaleOAuthClientSecret: this.showsTailscaleCredentials()
        ? this.form.tailscaleOAuthClientSecret
        : '',
      MaxPlayroomNodes: this.form.maxPlayroomNodes,
      MaxPrivilegedNodes: this.form.maxPrivilegedNodes,
      NodeType: this.addsSeveralPools() ? this.form.nodeType.trim() : '',
      SystemNodeType: this.addsPool('system') ? this.form.systemNodeType.trim() : '',
      PlayroomNodeType: this.addsPool('playrooms') ? this.form.playroomNodeType.trim() : '',
      PrivilegedNodeType: this.addsPool('privileged') ? this.form.privilegedNodeType.trim() : '',
      NodeCount: this.addsPool('system') ? this.form.nodeCount : 0,
      WaitTimeout: this.form.waitTimeout,
    };
  }

  /** An update with no settings converges the playhouse to the layout this acloud ships. */
  submitBringUpToDate(): void {
    this.form = blankForm();
    this.emit();
  }

  submit(): void {
    this.emit();
  }

  private emit(): void {
    const slug = this.playhouse?.Slug ?? '';
    if (!slug) return;
    this.update.emit({ input: this.previewInput(), slug });
    this.close();
  }

  close(): void {
    this.visible = false;
    this.visibleChange.emit(false);
  }
}
