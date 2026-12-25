import { OverlayFocusDirective } from '../../../../shared/directives/overlay-focus';
import { FieldDescriptionDirective } from '../../../../shared/directives/field-description';
import { CommonModule } from '@angular/common';
import {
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
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import {
  DEFAULT_CONNECTION_PATH_HINT,
  IP_ALLOWLIST_HINT,
  PLAYHOUSE_CONNECTION_PATHS,
  PLAYHOUSE_EXPOSURES,
} from '../../../../shared/data';
import {
  CommandPreviewComponent,
  InfoTipComponent,
  StepTab,
  StepTabsComponent,
  StringListEditorComponent,
  SwitchRowComponent,
} from '../../../../shared/components';
import { ToastService } from '../../../../core/services/toast';
import { ScopeService } from '../../../../core/services/scope';
import { TypeToFilterSelectDirective } from '../../../../shared/directives';
import {
  ClusterVersionEntry,
  PlayhouseCreateInput,
  wailsApi,
} from '../../../../core/services/wails-api';
import {
  DONT_WAIT,
  toUpdateChannelOptions,
  UpdateChannelOption,
  waitChoices,
} from '../../../../shared/utils';
import { CloudAccountEntry, EnvironmentEntry } from '../../../../shared/models';

type CreateStepKey = 'connection' | 'placement' | 'capacity' | 'review';
export type CreatePlayhouseMode = 'easy' | 'advanced';
/** Follow an update channel, or stay on one Kubernetes version; the two exclude each other. */
export type VersionMode = 'channel' | 'pinned';

/** What stops Create, and the step that fixes it. */
export interface CreateBlocker {
  step: CreateStepKey;
  stepLabel: string;
  message: string;
}

interface CreatePlayhouseForm {
  name: string;
  cloudAccount: string;
  region: string;
  environment: string;
  version: string;
  updateChannel: string;
  maintenanceScheduleIdentity: string;
  nodeType: string;
  systemNodeType: string;
  playroomNodeType: string;
  privilegedNodeType: string;
  nodeCount: number;
  maxPlayroomNodes: number;
  maxPrivilegedNodes: number;
  exposure: string;
  /** `--default-via`; blank is acloud's own default, each room's exposure. */
  defaultVia: string;
  /** `--allow-ip` entries for the IP allowlist. */
  allowIPs: string[];
  allowCurrentIP: boolean;
  tailscaleOAuthClientID: string;
  tailscaleOAuthClientSecret: string;
  waitTimeout: string;
  noDefault: boolean;
  versionMode: VersionMode;
}

function blankForm(): CreatePlayhouseForm {
  return {
    name: '',
    cloudAccount: '',
    region: '',
    environment: '',
    version: '',
    updateChannel: 'regular',
    maintenanceScheduleIdentity: '',
    nodeType: '',
    systemNodeType: '',
    playroomNodeType: '',
    privilegedNodeType: '',
    nodeCount: 1,
    maxPlayroomNodes: 3,
    maxPrivilegedNodes: 0,
    // Blank is not a valid --exposure, so the form carries the CLI's own
    // default rather than pretending "unset" means something here.
    exposure: 'tailscale',
    defaultVia: '',
    allowIPs: [''],
    allowCurrentIP: false,
    tailscaleOAuthClientID: '',
    tailscaleOAuthClientSecret: '',
    waitTimeout: '20m',
    noDefault: false,
    versionMode: 'channel',
  };
}

export function normalizePlayhouseSlug(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!slug) return '';
  return slug.startsWith('playhouse-') ? slug : `playhouse-${slug}`;
}

/** The settings each step holds that can differ from the defaults, for the dots and Easy's last line. */
const DEFAULT_NODE_COUNT = 1;
const DEFAULT_WAIT_TIMEOUT = '20m';

/**
 * "Create playhouse" drawer: Easy asks for what a playhouse needs, Advanced has the
 * rest in four tabs. Both edit one form. The page owns the long-running provisioning
 * that follows.
 */
@Component({
  selector: 'app-create-playhouse-drawer',
  imports: [
    OverlayFocusDirective,
    FieldDescriptionDirective,
    CommonModule,
    FormsModule,
    DrawerModule,
    ButtonModule,
    InputTextModule,
    MenuModule,
    SelectModule,
    CommandPreviewComponent,
    InfoTipComponent,
    StepTabsComponent,
    StringListEditorComponent,
    SwitchRowComponent,
    TypeToFilterSelectDirective,
  ],
  templateUrl: './create-playhouse-drawer.html',
  styleUrl: './create-playhouse-drawer.css',
})
export class CreatePlayhouseDrawerComponent implements OnChanges {
  /** Backend-generated, so the preview is the arguments that will run. */
  readonly previewCreate = wailsApi.previewCreatePlayhouse;
  private readonly toast = inject(ToastService);
  readonly scope = inject(ScopeService);

  readonly stepKeys: CreateStepKey[] = ['connection', 'placement', 'capacity', 'review'];
  readonly stepLabels: Record<CreateStepKey, string> = {
    connection: 'Connection',
    placement: 'Placement',
    capacity: 'Capacity',
    review: 'Review',
  };

  @Input() visible = false;
  @Output() visibleChange = new EventEmitter<boolean>();
  @Output() create = new EventEmitter<{ input: Partial<PlayhouseCreateInput>; slug: string }>();

  form: CreatePlayhouseForm = blankForm();
  mode: CreatePlayhouseMode = 'easy';
  step = 0;
  touched = false;

  readonly exposureOptions = [...PLAYHOUSE_EXPOSURES];
  readonly defaultViaOptions = [
    { id: '', label: "Each playroom's own", hint: 'However each playroom is exposed' },
    ...PLAYHOUSE_CONNECTION_PATHS,
  ];
  readonly defaultConnectionPathHint = DEFAULT_CONNECTION_PATH_HINT;
  readonly ipAllowlistHint = IP_ALLOWLIST_HINT;
  readonly versionModes: { id: VersionMode; label: string }[] = [
    { id: 'channel', label: 'Follow a channel' },
    { id: 'pinned', label: 'Stay on one version' },
  ];

  readonly nameTip =
    'Required. Letters, digits and dashes. The playhouse- prefix is added for you. A name that already exists is refused.';
  readonly cloudAccountTip = 'Pick from the list, or type a cloud account identity or name.';
  readonly environmentTip = 'Left empty, acloud picks it when your organisation has one.';
  readonly regionTip = 'Left empty, acloud picks it when there is only one.';
  readonly maintenanceTip = 'Left empty, the playhouse gets a schedule of its own.';
  readonly updateChannelTip = 'The Kubernetes release track this playhouse follows.';
  readonly pinnedVersionTip =
    'Keeps the playhouse on this Kubernetes version. It is not moved to newer ones by a channel.';
  readonly versionModeTip =
    'Follow a channel to get new Kubernetes versions as they are released, or stay on one version until you change it.';
  readonly tailscaleIdTip = 'From your Tailscale admin.';
  readonly tailscaleSecretTip = 'Kept out of the app’s cache, and hidden in the command.';
  readonly systemNodesTip = 'Machines for the playhouse itself. The default is one.';
  readonly maxPlayroomNodesTip =
    'Playroom capacity scales up to this many machines. The default is three.';
  readonly maxPrivilegedNodesTip =
    'Ceiling of the pool for privileged playrooms. Zero leaves the default in place.';
  readonly nodeTypeTip = 'Left empty, the provider default is used.';
  readonly waitTip = 'How long to wait for the playhouse to be ready.';
  readonly switchToItTip = 'Makes this the playhouse you work in once it is created.';
  readonly allowCurrentIPTip =
    'Without your IP, NodePort playrooms cannot be reached from your Mac.';

  cloudAccounts: CloudAccountEntry[] = [];
  cloudAccountsLoading = false;
  cloudAccountsError = '';

  environments: EnvironmentEntry[] = [];
  environmentsLoading = false;
  environmentsError = '';

  updateChannelOptions: UpdateChannelOption[] = [];
  updateChannelsLoading = false;
  updateChannelsError = '';

  clusterVersions: ClusterVersionEntry[] = [];
  clusterVersionsLoading = false;
  clusterVersionsError = '';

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
        label: 'Start over',
        icon: 'pi pi-undo',
        command: () => this.startOver(),
      },
    ];
    menu.toggle(event);
  }

  /** Back to the defaults, in the mode and on the step that are open. */
  startOver(): void {
    this.form = blankForm();
    this.touched = false;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['visible'] && this.visible) {
      this.form = blankForm();
      this.mode = 'easy';
      this.step = 0;
      this.touched = false;
      this.commandShown = false;
      void this.loadCloudAccounts();
      void this.loadEnvironments();
      void this.loadUpdateChannels();
      void this.loadClusterVersions();
    }
  }

  /** A failed read leaves the selects editable, so the value can still be typed. */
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
    }
  }

  async loadClusterVersions(): Promise<void> {
    this.clusterVersionsLoading = true;
    this.clusterVersionsError = '';
    try {
      this.clusterVersions = await wailsApi.listClusterVersions();
    } catch (err) {
      this.clusterVersionsError = err instanceof Error ? err.message : String(err);
      this.clusterVersions = [];
    } finally {
      this.clusterVersionsLoading = false;
    }
  }

  /** The channel and the version exclude each other; each keeps what was typed while the other is chosen. */
  chooseVersionMode(mode: VersionMode): void {
    this.form.versionMode = mode;
  }

  onVersionChange(version: string | null): void {
    this.form.version = version ?? '';
  }

  /**
   * Loads cloud accounts for the placement selector. Small and org-scoped, so it
   * is fetched once each time the drawer opens.
   */
  async loadCloudAccounts(): Promise<void> {
    this.cloudAccountsLoading = true;
    this.cloudAccountsError = '';
    try {
      this.cloudAccounts = await wailsApi.listCloudAccounts();
    } catch (err) {
      this.cloudAccountsError = err instanceof Error ? err.message : String(err);
      this.cloudAccounts = [];
    } finally {
      this.cloudAccountsLoading = false;
    }
  }

  /** Human label for a cloud account identity: "DisplayName (Provider)". */
  cloudAccountLabel(identity: string): string {
    const account = this.cloudAccounts.find((cloudAccount) => cloudAccount.Identity === identity);
    if (!account) return identity;
    return account.Provider ? `${account.DisplayName} (${account.Provider})` : account.DisplayName;
  }

  /**
   * Loads environments for the placement selector. Small and org-scoped, so it
   * is fetched once each time the drawer opens.
   */
  async loadEnvironments(): Promise<void> {
    this.environmentsLoading = true;
    this.environmentsError = '';
    try {
      this.environments = await wailsApi.listEnvironments();
    } catch (err) {
      this.environmentsError = err instanceof Error ? err.message : String(err);
      this.environments = [];
    } finally {
      this.environmentsLoading = false;
    }
  }

  /** Human label for an environment slug: "Name" (falls back to the slug). */
  environmentLabel(slug: string): string {
    const env = this.environments.find((environmentEntry) => environmentEntry.Slug === slug);
    return env?.Name || slug;
  }

  onVisibleChange(value: boolean): void {
    this.visible = value;
    this.visibleChange.emit(value);
  }

  close(): void {
    this.onVisibleChange(false);
  }

  // ── Easy and Advanced ──────────────────────────────────────────────────────

  switchToAdvancedMode(): void {
    if (this.mode === 'advanced') return;
    this.mode = 'advanced';
    this.step = 0;
  }

  switchToEasyMode(): void {
    this.mode = 'easy';
  }

  /** Easy hides the other settings, so this opens Advanced on Review, which lists them. */
  showSettingsOutsideEasy(): void {
    this.switchToAdvancedMode();
    this.goToStep('review');
  }

  // ── Step navigation ────────────────────────────────────────────────────────

  stepKey(): CreateStepKey {
    return this.stepKeys[this.step] ?? 'connection';
  }

  /** Tabs never block: Create works on every one of them once what it needs is filled in. */
  goStep(index: number): void {
    this.step = Math.max(0, Math.min(index, this.stepKeys.length - 1));
    this.touched = false;
  }

  goToStep(key: CreateStepKey): void {
    this.goStep(this.stepKeys.indexOf(key));
  }

  next(): void {
    this.goStep(this.step + 1);
  }

  previous(): void {
    this.goStep(this.step - 1);
  }

  nextStepLabel(): string {
    return this.stepLabels[this.stepKeys[this.step + 1]] ?? '';
  }

  /** The tabs, each with a dot while something on it differs from the defaults. */
  stepTabs(): StepTab[] {
    const changed = new Set(this.changedSettings().map((setting) => setting.step));
    return this.stepKeys.map((key) => ({
      key,
      label: this.stepLabels[key],
      changed: changed.has(key),
    }));
  }

  /** What Advanced sets that is not the default, one entry per setting, for the dots and Easy's last line. */
  changedSettings(): { step: CreateStepKey; label: string }[] {
    const f = this.form;
    const changes: [CreateStepKey, string, boolean][] = [
      ['connection', 'Default connection path', f.defaultVia !== ''],
      ['connection', 'IP allowlist', this.filledAllowIPs().length > 0],
      ['placement', 'Environment', (f.environment ?? '').trim() !== ''],
      ['placement', 'Region', f.region.trim() !== ''],
      ['placement', 'Kubernetes version', f.versionMode === 'pinned' && f.version.trim() !== ''],
      [
        'placement',
        'Update channel',
        f.versionMode === 'channel' && f.updateChannel !== blankForm().updateChannel,
      ],
      ['placement', 'Maintenance schedule', f.maintenanceScheduleIdentity.trim() !== ''],
      ['capacity', 'System machines', Number(f.nodeCount) !== DEFAULT_NODE_COUNT],
      [
        'capacity',
        'Machine types',
        [f.nodeType, f.systemNodeType, f.playroomNodeType, f.privilegedNodeType].some((type) =>
          type.trim(),
        ),
      ],
      ['capacity', 'Privileged machines', Number(f.maxPrivilegedNodes) !== 0],
      ['review', 'Wait', f.waitTimeout !== DEFAULT_WAIT_TIMEOUT],
    ];
    return changes.filter(([, , differs]) => differs).map(([step, label]) => ({ step, label }));
  }

  canCreate(): boolean {
    return this.createBlockers().length === 0;
  }

  /** In step order, so the review lists them the way the tabs come. */
  createBlockers(): CreateBlocker[] {
    const candidates: [CreateStepKey, string][] = [
      ['connection', this.tailscaleError()],
      ['placement', this.nameError()],
      ['placement', this.cloudAccountError()],
      ['capacity', this.capacityError()],
      ['capacity', this.capacityPrivilegedError()],
    ];
    return candidates
      .filter(([, message]) => message)
      .map(([step, message]) => ({
        step,
        stepLabel: this.stepLabels[step],
        message,
      }));
  }

  // ── Validation ─────────────────────────────────────────────────────────────

  cloudAccountError(): string {
    // The editable p-select can null the model when its input is cleared, so
    // coerce before trimming.
    if (!(this.form.cloudAccount ?? '').trim()) return 'A cloud account is required.';
    return '';
  }

  nameError(): string {
    const name = this.form.name.trim();
    if (!name) return 'Playhouse name is required.';
    if (!/[a-zA-Z0-9]/.test(name)) return 'Use at least one letter or number.';
    return '';
  }

  /**
   * Tailscale credentials are only needed for `--exposure tailscale`; demanding
   * them regardless puts the other exposures out of reach.
   */
  tailscaleError(): string {
    if (!this.needsTailscale()) return '';
    if (!this.form.tailscaleOAuthClientID.trim())
      return 'Tailscale OAuth client ID is required for the tailscale exposure.';
    if (!this.form.tailscaleOAuthClientSecret.trim())
      return 'Tailscale OAuth client secret is required for the tailscale exposure.';
    return '';
  }

  needsTailscale(): boolean {
    return this.form.exposure === 'tailscale';
  }

  /** --yes skips acloud's offer of your IP for a NodePort playhouse, so the toggle makes it instead. */
  onExposureChange(exposure: string): void {
    this.form.exposure = exposure;
    if (exposure === 'nodeport') this.form.allowCurrentIP = true;
  }

  /** NodePort reaches playrooms over the internet, and the allowlist decides from where. */
  nodePortWarning(): string {
    if (this.form.exposure !== 'nodeport') return '';
    if (this.form.allowCurrentIP || this.filledAllowIPs().length) return '';
    return 'Without your IP address on the allowlist, you cannot reach these playrooms from your Mac.';
  }

  filledAllowIPs(): string[] {
    return this.form.allowIPs.map((value) => value.trim()).filter(Boolean);
  }

  allowlistSummary(): string {
    const entries = [...this.filledAllowIPs()];
    if (this.form.allowCurrentIP) entries.push('your current IP');
    return entries.length ? entries.join(', ') : 'empty';
  }

  /** From the same list the Edit playhouse drawer shows, so both describe an exposure alike. */
  selectedExposureHint(): string {
    return this.exposureOptions.find((exposure) => exposure.id === this.form.exposure)?.hint ?? '';
  }

  /** What exposure is for, then what the chosen one means. */
  exposureTip(): string {
    return `How playrooms in this playhouse are reached; the default for each new playroom. ${this.selectedExposureHint()}.`;
  }

  selectedExposureLabel(): string {
    return this.exposureOptions.find((exposure) => exposure.id === this.form.exposure)?.label ?? '';
  }

  selectedDefaultViaLabel(): string {
    return this.defaultViaOptions.find((path) => path.id === this.form.defaultVia)?.label ?? '';
  }

  capacityPrivilegedError(): string {
    if (Number(this.form.maxPrivilegedNodes) < 0) return 'Privileged machines cannot be negative.';
    return '';
  }

  capacityError(): string {
    if (!Number.isFinite(Number(this.form.nodeCount)) || Number(this.form.nodeCount) < 1)
      return 'The playhouse needs at least 1 system machine.';
    if (
      !Number.isFinite(Number(this.form.maxPlayroomNodes)) ||
      Number(this.form.maxPlayroomNodes) < 1
    )
      return 'Playrooms need at least 1 machine.';
    return '';
  }

  stepMaxPlayroomNodes(direction: 1 | -1): void {
    const current = Number(this.form.maxPlayroomNodes);
    this.form.maxPlayroomNodes = Math.max(1, (Number.isFinite(current) ? current : 1) + direction);
  }

  /** "Wait until it's ready": a timeout, never "don't wait", which create cannot do. */
  waitOptions() {
    return waitChoices(this.form.waitTimeout).filter((choice) => choice.value !== DONT_WAIT);
  }

  displaySlug(): string {
    return normalizePlayhouseSlug(this.form.name) || 'playhouse-<name>';
  }

  selectedCloudAccountLabel(): string {
    const identity = (this.form.cloudAccount ?? '').trim();
    return identity ? this.cloudAccountLabel(identity) : 'not set';
  }

  /** What the version setting comes to, in words: the channel followed, or the version kept. */
  versionSummary(): string {
    const f = this.form;
    return f.versionMode === 'pinned' && f.version.trim()
      ? f.version.trim()
      : `${f.updateChannel || 'regular'} channel`;
  }

  submit(): void {
    this.touched = true;
    if (!this.canCreate()) return;
    this.create.emit({ input: this.toInput(), slug: normalizePlayhouseSlug(this.form.name) });
    this.close();
  }

  /**
   * The single description of this form as a backend input. Both the preview
   * and the create call use it, so they cannot describe different commands.
   */
  toInput(): Partial<PlayhouseCreateInput> {
    const f = this.form;
    const pinned = f.versionMode === 'pinned' && f.version.trim() !== '';
    return {
      Name: f.name,
      // The editable p-selects can null their model when cleared; coerce to ''.
      CloudAccount: f.cloudAccount ?? '',
      Region: f.region,
      Environment: f.environment ?? '',
      Version: pinned ? f.version : '',
      UpdateChannel: pinned ? '' : f.updateChannel,
      MaintenanceScheduleIdentity: f.maintenanceScheduleIdentity,
      NodeType: f.nodeType,
      SystemNodeType: f.systemNodeType,
      PlayroomNodeType: f.playroomNodeType,
      PrivilegedNodeType: f.privilegedNodeType,
      NodeCount: f.nodeCount,
      MaxPlayroomNodes: f.maxPlayroomNodes,
      MaxPrivilegedNodes: f.maxPrivilegedNodes,
      Exposure: f.exposure,
      DefaultVia: f.defaultVia,
      AllowIPs: this.filledAllowIPs(),
      AllowCurrentIP: f.allowCurrentIP,
      TailscaleOAuthClientID: f.tailscaleOAuthClientID,
      TailscaleOAuthClientSecret: f.tailscaleOAuthClientSecret,
      WaitTimeout: f.waitTimeout,
      NoDefault: f.noDefault,
    };
  }
}
