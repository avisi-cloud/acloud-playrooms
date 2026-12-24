import { PlayroomDefaultsService } from '../../../core/services/playroom-defaults';
import { IDLE_TIMEOUT_OFF, IDLE_TIMEOUT_SUPPORT_UNKNOWN } from '../../data/playroom-options';
import {
  changedIdleTimeout,
  idleTimeoutLabel,
  idleTimeoutProblem,
  reportedIdleTimeout,
} from '../../utils/idle-timeout';
import { IdleStopFieldComponent } from '../idle-stop-field/idle-stop-field';
import { AcloudSessionService } from '../../../core/services/acloud-session';
import { EnvironmentService } from '../../../core/services/environment';
import { ScopeService } from '../../../core/services/scope';
import { InputTextModule } from 'primeng/inputtext';
import { EnvironmentEditorComponent } from '../environment-editor/environment-editor';
import { HttpProxyCAComponent } from '../http-proxy/http-proxy-ca';
import { HttpProxyFilesComponent } from '../http-proxy/http-proxy-files';
import { NeedsAcloudHintComponent } from '../needs-acloud-hint/needs-acloud-hint';
import type { HttpProxyImageAction, HttpProxyReplacementAction } from '../../models/playroom';
import {
  changesHttpProxy,
  changesHttpProxyCA,
  httpProxyCAProblem,
  httpProxyEnvironmentProblem,
  httpProxyFilesProblem,
  httpProxyLayoutProblem,
  httpProxyRequiresNamespaceOff,
  workspaceNamespaceUpdate,
} from '../../utils/http-proxy';
import { findPlayhouse } from '../../utils/playhouse-reference';
import { describeComparison } from '../setting-changes/setting-changes';
import { describeChanges, describeHttpProxyImpact, PlayroomUpdateField } from './describe-changes';
import {
  UPDATE_STEP_KEYS,
  UPDATE_STEP_LABELS,
  UpdateStepKey,
  UpdateStepWithSettings,
  stepOfUpdateField,
  updateStepsWithFields,
} from './update-steps';
import {
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
  inject,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DrawerModule } from 'primeng/drawer';
import { MenuItem } from 'primeng/api';
import { Menu, MenuModule } from 'primeng/menu';
import {
  PlayroomLifecycleService,
  updateInputFor,
} from '../../../core/services/playroom-lifecycle';
import { ImageCatalogService } from '../../../core/services/image-catalog';
import { PlayroomStateService } from '../../../core/services/playroom-state';
import { UiSessionService } from '../../../core/services/ui-session';
import { ToastService } from '../../../core/services/toast';
import { PlayroomUpdateInput, wailsApi } from '../../../core/services/wails-api';
import { CAPABILITIES, PLAYROOM_OPTION_TEXTS } from '../../data';
import {
  Capabilities,
  ImageEntry,
  Playroom,
  PlayroomResources,
  PlayroomSize,
  UpdateForm,
} from '../../models';
import {
  blankCreateForm,
  blankUpdateForm,
  findImageEntry,
  resourcesOfSize,
  sizeMatchingResources,
  storageDoesNotGrow,
} from '../../utils';
import { TokenListEditorComponent } from '../token-list-editor/token-list-editor';
import { CommandPreviewComponent } from '../command-preview/command-preview';
import { StringListEditorComponent } from '../string-list-editor/string-list-editor';
import { CodingToolTilesComponent } from '../coding-tool-tiles/coding-tool-tiles';
import { SizeTilesComponent } from '../size-tiles/size-tiles';
import { InfoTipComponent } from '../info-tip/info-tip';
import { ResourceSliderComponent } from '../resource-slider/resource-slider';
import { StepTab, StepTabsComponent } from '../step-tabs/step-tabs';
import { SwitchRowComponent } from '../switch-row/switch-row';
import { OverlayFocusDirective } from '../../directives';
import { portFixOf, portProblemOf } from '../../utils/port-forward';
import { describeWaitTimeout, steppedWaitTimeout } from '../../utils/wait-timeout';

/** Stands in for [room] until one is given, so the form always has every field. */
const EMPTY_ROOM: Playroom = {
  name: '',
  owner: '',
  status: 'unknown',
  rawStatus: '',
  ageMin: null,
  disk: '',
  diskType: '',
  host: '',
  image: '',
  cpuReq: '',
  cpuLim: '',
  memReq: '',
  memLim: '',
  ports: '',
  system: '',
  capabilityProfile: '',
  capabilityAdditions: [],
  outdated: false,
  idleStop: null,
  playhouse: '',
  ephemeral: false,
  env: [],
  git: [],
  copy: [],
};

/**
 * The "Edit playroom" drawer, seeded from [room] each time it opens. The save
 * goes to PlayroomLifecycleService.
 */
@Component({
  selector: 'app-playroom-update-drawer',
  imports: [
    FormsModule,
    InputTextModule,
    EnvironmentEditorComponent,
    HttpProxyCAComponent,
    HttpProxyFilesComponent,
    NeedsAcloudHintComponent,
    DrawerModule,
    ButtonModule,
    MenuModule,
    CommandPreviewComponent,
    StringListEditorComponent,
    TokenListEditorComponent,
    CodingToolTilesComponent,
    SizeTilesComponent,
    InfoTipComponent,
    IdleStopFieldComponent,
    ResourceSliderComponent,
    StepTabsComponent,
    SwitchRowComponent,
    OverlayFocusDirective,
  ],
  templateUrl: './playroom-update-drawer.html',
  styleUrl: './playroom-update-drawer.css',
})
export class PlayroomUpdateDrawerComponent implements OnChanges, OnDestroy {
  private readonly actions = inject(PlayroomLifecycleService);
  private readonly defaults = inject(PlayroomDefaultsService);
  private readonly imageCatalog = inject(ImageCatalogService);
  private readonly session = inject(UiSessionService);
  private readonly state = inject(PlayroomStateService);
  private readonly toast = inject(ToastService);
  private readonly acloud = inject(AcloudSessionService);
  private readonly scope = inject(ScopeService);
  private readonly environment = inject(EnvironmentService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  submitFailure = '';
  repairingHttpProxy = false;
  checkingProxyEnvironment = false;
  private environmentCheckRevision = 0;
  private missingProxyEnvironment: { fingerprint: string; keys: string[] } | null = null;

  readonly proxyImageActions: { id: HttpProxyImageAction; label: string }[] = [
    { id: 'keep', label: 'Keep as is' },
    { id: 'set', label: 'Set or change' },
    { id: 'remove', label: 'Remove proxy' },
  ];
  readonly proxyReplacementActions: { id: HttpProxyReplacementAction; label: string }[] = [
    { id: 'keep', label: 'Keep as is' },
    { id: 'replace', label: 'Replace' },
    { id: 'clear', label: 'Remove all' },
  ];

  get submitting(): boolean {
    return !!this.actions.pendingOperation(this.form.name);
  }

  /** Backend-generated, so the preview is the arguments that will run. */
  readonly previewUpdate = wailsApi.previewUpdatePlayroom;

  images: ImageEntry[] = [];
  readonly optionTexts = PLAYROOM_OPTION_TEXTS;

  @Input() visible = false;
  @Output() visibleChange = new EventEmitter<boolean>();
  @Input() room: Playroom | null = null;

  readonly stepKeys = UPDATE_STEP_KEYS;
  step = 0;
  readonly portProblemOf = portProblemOf;
  readonly portFixOf = portFixOf;
  readonly describeWaitTimeout = describeWaitTimeout;

  form: UpdateForm = blankUpdateForm(EMPTY_ROOM);
  /** Set on blur, so a half-typed size such as "3" on the way to "30Gi" is not called too small. */
  storageTouched = false;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['visible'] && this.visible && this.room) {
      this.form =
        this.session.recall<UpdateForm>('update:' + this.room.name) ?? blankUpdateForm(this.room);
      this.storageTouched = false;
      this.submitFailure = '';
      this.step = 0;
      this.repairingHttpProxy = this.actions.httpProxyConfigMissing(this.room.name);
      if (this.repairingHttpProxy) this.editStep('safety');
      this.resetEnvironmentCheck();
      this.commandShown = false;
      void this.loadImages();
      this.customSizeOpen = false;
      // The size tiles say what Your default stands for, so the defaults are read on every open.
      void this.defaults.loadConfiguredDefaultsOnce().catch(() => undefined);
    }
  }

  /**
   * Loads the selectable playroom images from the backend, keeping the room's
   * current one even when it is not a published flavor.
   */
  async loadImages(): Promise<void> {
    try {
      this.images = await this.imageCatalog.loadImageCatalogOnce();
    } catch {
      this.images = [];
    }
  }

  /** Custom stays chosen while its sliders are used; otherwise the size is read from the four values. */
  customSizeOpen = false;

  /** The values Your default stands for: the same seed Create starts from. */
  yourDefaultResources(): PlayroomResources {
    return blankCreateForm(this.form.playhouse, this.defaults);
  }

  sizeChoice(): PlayroomSize {
    return this.customSizeOpen
      ? 'custom'
      : sizeMatchingResources(this.form, this.yourDefaultResources());
  }

  chooseSize(size: PlayroomSize): void {
    this.customSizeOpen = size === 'custom';
    if (size !== 'custom')
      Object.assign(this.form, resourcesOfSize(size, this.yourDefaultResources()));
  }

  changeResource(field: 'cpuReq' | 'cpuLim' | 'memReq' | 'memLim', value: string): void {
    this.form[field] = value;
    this.customSizeOpen = false;
  }

  readonly capabilitiesOptions: { id: Capabilities; label: string; hint: string }[] = [
    { id: '', label: 'Keep current', hint: "Leaves the room's profile as it is" },
    ...CAPABILITIES,
  ];

  selectedImage(): ImageEntry | undefined {
    return findImageEntry(this.images, this.form.image);
  }

  /** What the image becomes while it changes, then what the chosen image is. */
  imageHint(): string {
    const imageChange = this.changes().find((change) => change.field === 'image');
    return [
      imageChange?.changed ? describeComparison(imageChange) : '',
      this.selectedImage()?.Description,
    ]
      .filter(Boolean)
      .join(' · ');
  }

  httpProxyChanged(): boolean {
    return changesHttpProxy(this.form);
  }

  httpProxyFeatureSupport() {
    return this.acloud.featureSupport('HTTPProxy');
  }

  httpProxyLayoutProblem(): string {
    return httpProxyLayoutProblem(findPlayhouse(this.form.playhouse, this.scope.playhouses()));
  }

  namespaceLockedOff(): boolean {
    return httpProxyRequiresNamespaceOff(this.form);
  }

  changesNamespace(): boolean {
    return workspaceNamespaceUpdate(this.form) !== undefined;
  }

  httpProxyProblem(): string {
    if (!this.httpProxyChanged() && !this.repairingHttpProxy) return '';
    const feature = this.httpProxyFeatureSupport();
    if (!feature?.Available)
      return feature?.Hint || 'HTTP proxy support is not reported by acloud.';
    if (this.form.httpProxyImageAction === 'remove') return '';
    const layout = this.httpProxyLayoutProblem();
    if (layout && this.form.httpProxyImageAction === 'set') return layout;
    if (
      this.form.httpProxyImageAction === 'set' &&
      (!this.form.httpProxyImage.trim() || this.form.httpProxyImage.trim().toLowerCase() === 'none')
    )
      return 'Enter a proxy image, or choose Remove proxy.';
    if (
      this.repairingHttpProxy &&
      (this.form.httpProxyEnvAction === 'keep' || this.form.httpProxyFilesAction === 'keep')
    )
      return 'Choose Replace or Remove all for both proxy environment variables and files.';
    if (this.form.httpProxyEnvAction === 'replace') {
      if (!this.form.httpProxyEnv.some((entry) => entry.trim()))
        return 'Enter proxy environment variables or choose Remove all.';
      const problem = httpProxyEnvironmentProblem(this.form.httpProxyEnv, true);
      if (problem) return problem;
    }
    if (this.form.httpProxyFilesAction === 'replace') {
      if (!this.form.httpProxyFiles.some((file) => file.trim()))
        return 'Choose proxy files or choose Remove all.';
      const problem = httpProxyFilesProblem(this.form.httpProxyFiles);
      if (problem) return problem;
    }
    return httpProxyCAProblem(
      this.form.httpProxyCAMode,
      this.form.httpProxyGenerateCADir,
      this.form.httpProxyCAFile,
    );
  }

  discardProxyChanges(): void {
    this.form.httpProxyImageAction = 'keep';
    this.form.httpProxyEnvAction = 'keep';
    this.form.httpProxyFilesAction = 'keep';
    this.form.httpProxyCAMode = 'keep';
    this.form.httpProxyImage = '';
    this.form.httpProxyEnv = [''];
    this.form.httpProxyFiles = [];
    this.form.httpProxyCAFile = '';
    this.form.httpProxyGenerateCADir = '';
  }

  changesHttpProxySpec(): boolean {
    return this.form.httpProxyImageAction !== 'keep' || changesHttpProxyCA(this.form);
  }

  httpProxyImpact(): string {
    return describeHttpProxyImpact(this.form);
  }

  /** `--workspace-namespace=false` deletes the namespace and everything in it. */
  removesWorkspaceNamespace(): boolean {
    return workspaceNamespaceUpdate(this.form) === false;
  }

  /** Removing the namespace deletes what is in it, so the button says so. */
  saveButtonLabel(): string {
    return this.removesWorkspaceNamespace() ? 'Save and delete namespace' : 'Save changes';
  }

  saveButtonSeverity(): 'danger' | null {
    return this.removesWorkspaceNamespace() ? 'danger' : null;
  }

  /** acloud refuses a size that does not grow the volume, so refuse it here first. */
  storageError(): string {
    const currentSize = this.room?.disk ?? '';
    if (this.storageTouched && storageDoesNotGrow(currentSize, this.form.storage)) {
      return `Storage can only grow: pick more than ${currentSize}.`;
    }
    return '';
  }

  idleTimeout(): string | undefined {
    return this.form.idleTimeout ?? reportedIdleTimeout(this.room ?? EMPTY_ROOM);
  }

  idleTimeoutDisabledHint(): string {
    const support = this.acloud.featureSupport('IdleStop');
    return support?.Available ? '' : support?.Hint || IDLE_TIMEOUT_SUPPORT_UNKNOWN;
  }

  private idleTimeoutMigration(): 'missing' | 'possibly-missing' | null {
    if (!this.room || this.room.ephemeral) return null;
    const idle = this.room.idleStop;
    if (idle?.timeout) return null;
    if (idle?.state === 'no-reporter') return 'missing';
    return idle?.state === 'off' && this.room.outdated ? 'possibly-missing' : null;
  }

  idleTimeoutMigrationNotice(): string {
    const migration = this.idleTimeoutMigration();
    if (!migration || this.idleTimeoutDisabledHint() || idleTimeoutProblem(this.form.idleTimeout))
      return '';
    const timeout = this.form.idleTimeout?.trim() || this.defaults.configuredText('idle-timeout');
    if (timeout === IDLE_TIMEOUT_OFF) {
      return 'Idle stop stays off. The playroom may restart during the update.';
    }
    const delay = timeout ? `after ${idleTimeoutLabel(timeout)}` : 'using your default';
    const impact =
      this.room?.status === 'stopped'
        ? `idle stop (${delay}) takes effect when the room next starts.`
        : `this update turns on idle stop (${delay}) and restarts the room once.`;
    const sentence =
      migration === 'missing'
        ? impact[0].toUpperCase() + impact.slice(1)
        : `If this room has never had an idle timeout, ${impact}`;
    return `${sentence} Choose Never to keep it running.`;
  }

  idleTimeoutAppliesWithoutRestart(): boolean {
    const changes = this.changes().filter((change) => change.changed);
    return (
      changes.length === 1 &&
      changes[0].field === 'idleTimeout' &&
      !idleTimeoutProblem(this.form.idleTimeout) &&
      !!reportedIdleTimeout(this.room ?? EMPTY_ROOM) &&
      !this.needsNewSpec()
    );
  }

  private formForUpdate(): UpdateForm {
    return {
      ...this.form,
      idleTimeout:
        this.room && !this.idleTimeoutDisabledHint()
          ? changedIdleTimeout(this.room, this.form.idleTimeout)
          : undefined,
    };
  }

  /** Whatever is stopping Save changes, said next to the disabled button. */
  blockingError(): string {
    if (this.removesWorkspaceNamespace() && !this.form.acknowledgeWorkspaceNamespaceRemoval) {
      return 'Confirm that the namespace and everything in it may be deleted.';
    }
    const idleProblem =
      this.room && !this.room.ephemeral && !this.idleTimeoutDisabledHint()
        ? idleTimeoutProblem(this.form.idleTimeout)
        : '';
    return this.storageError() || this.httpProxyProblem() || idleProblem;
  }

  changes() {
    return describeChanges(this.room ?? EMPTY_ROOM, this.formForUpdate());
  }

  comparisonFor(field: PlayroomUpdateField): string {
    return describeComparison(this.changes().find((change) => change.field === field));
  }

  // ── Steps ──────────────────────────────────────────────────────────────────

  stepKey(): UpdateStepKey {
    return this.stepKeys[this.step] ?? 'resources';
  }

  /** The tabs, each with a dot while a setting in it differs from the room. */
  stepTabs(): StepTab[] {
    const changedSteps = this.stepsWithChanges();
    return this.stepKeys.map((key) => ({
      key,
      label: UPDATE_STEP_LABELS[key],
      changed: changedSteps.includes(key as UpdateStepWithSettings),
    }));
  }

  stepsWithChanges(): UpdateStepWithSettings[] {
    return updateStepsWithFields(
      this.changes()
        .filter((change) => change.changed)
        .map((change) => change.field),
    );
  }

  goStep(index: number): void {
    this.step = Math.max(0, Math.min(index, this.stepKeys.length - 1));
  }

  editStep(key: UpdateStepKey): void {
    this.goStep(this.stepKeys.indexOf(key));
  }

  next(): void {
    this.goStep(this.step + 1);
  }

  previous(): void {
    this.goStep(this.step - 1);
  }

  /** The next step's name, so the footer says where Next goes. */
  nextStepLabel(): string {
    return UPDATE_STEP_LABELS[this.stepKeys[this.step + 1]] ?? '';
  }

  /** Review lists one row per changed setting, with what it was and what it becomes. */
  reviewRows(): {
    field: PlayroomUpdateField;
    step: UpdateStepWithSettings;
    label: string;
    summary: string;
  }[] {
    return this.changes()
      .filter((change) => change.changed)
      .map((change) => ({
        field: change.field,
        step: stepOfUpdateField(change.field),
        label: change.label,
        summary:
          (change.comparison && change.current !== null
            ? describeComparison(change)
            : change.proposed) ?? '',
      }));
  }

  /** A value that is not whole minutes stays as typed, so nothing is guessed. */
  stepWaitTimeout(direction: 1 | -1): void {
    const stepped = steppedWaitTimeout(this.form.waitTimeout, direction);
    if (stepped) this.form.waitTimeout = stepped;
  }

  /** The disk shows the room's size until a new one is picked; picking the same size keeps it. */
  storageShown(): string {
    return this.form.storage || (this.room?.disk ?? '');
  }

  changeStorage(size: string): void {
    this.form.storage = size === (this.room?.disk ?? '') ? '' : size;
    this.storageTouched = true;
  }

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
        label: 'Discard draft',
        icon: 'pi pi-trash',
        styleClass: 'menu-item-danger',
        disabled: this.submitting,
        command: () => this.discardDraft(),
      },
    ];
    menu.toggle(event);
  }

  needsNewSpec(): boolean {
    return !!this.room?.outdated || this.changes().some((change) => change.needsNewSpec);
  }

  changeCount(): number {
    return this.changes().filter((change) => change.changed).length;
  }

  previewInput(): Partial<PlayroomUpdateInput> {
    return updateInputFor(this.formForUpdate());
  }
  onVisibleChange(value: boolean): void {
    if (!value) {
      this.rememberDraft();
      this.resetEnvironmentCheck();
    }
    this.visible = value;
    this.visibleChange.emit(value);
  }

  close(): void {
    this.onVisibleChange(false);
  }

  private rememberDraft(): void {
    if (this.form.playhouse === this.state.playhouse())
      this.session.remember('update:' + this.form.name, this.form);
  }

  ngOnDestroy(): void {
    if (this.visible) this.rememberDraft();
    this.resetEnvironmentCheck();
  }

  discardDraft(): void {
    if (!this.room || this.submitting) return;
    this.session.forget('update:' + this.room.name);
    this.form = blankUpdateForm(this.room);
    this.resetEnvironmentCheck();
    this.storageTouched = false;
    this.submitFailure = '';
  }

  private resetEnvironmentCheck(): void {
    this.environmentCheckRevision++;
    this.checkingProxyEnvironment = false;
    this.missingProxyEnvironment = null;
  }

  private environmentCheckFingerprint(): string {
    return JSON.stringify([this.previewInput(), this.environment.readVariablesFromLoginShell()]);
  }

  missingProxyEnvironmentKeys(): string[] | undefined {
    if (this.missingProxyEnvironment?.fingerprint === this.environmentCheckFingerprint())
      return this.missingProxyEnvironment.keys;
    return undefined;
  }

  save(): void {
    if (this.submitting || this.checkingProxyEnvironment || this.missingProxyEnvironmentKeys())
      return;
    this.storageTouched = true;
    if (this.blockingError()) return;
    const entries = this.previewInput().HTTPProxyEnv ?? [];
    if (entries.some((entry) => !entry.includes('='))) {
      void this.checkProxyEnvironment(entries);
      return;
    }
    this.submitUpdate();
  }

  private async checkProxyEnvironment(entries: string[]): Promise<void> {
    this.resetEnvironmentCheck();
    this.submitFailure = '';
    this.checkingProxyEnvironment = true;
    const fingerprint = this.environmentCheckFingerprint();
    const revision = this.environmentCheckRevision;
    try {
      const presence = await wailsApi.getEnvironmentPresence(
        entries,
        this.environment.readVariablesFromLoginShell(),
      );
      if (
        revision !== this.environmentCheckRevision ||
        !this.visible ||
        fingerprint !== this.environmentCheckFingerprint() ||
        this.blockingError()
      )
        return;
      const keys = [...new Set(presence.filter(({ Set: set }) => !set).map((entry) => entry.Key))];
      if (keys.length) this.missingProxyEnvironment = { fingerprint, keys };
      else this.submitUpdate();
    } catch {
      if (revision === this.environmentCheckRevision && this.visible)
        this.submitFailure =
          'Could not check the proxy environment variables. Check your login shell setting and try again.';
    } finally {
      if (revision === this.environmentCheckRevision) {
        this.checkingProxyEnvironment = false;
        this.changeDetector.markForCheck();
      }
    }
  }

  confirmMissingProxyEnvironment(): void {
    const keys = this.missingProxyEnvironmentKeys();
    if (keys && this.visible && !this.blockingError() && !this.submitting) this.submitUpdate(keys);
  }

  private submitUpdate(missingEnvironment: string[] = []): void {
    this.submitFailure = '';
    this.rememberDraft();
    if (!this.actions.startUpdate(this.formForUpdate(), false, missingEnvironment)) {
      this.submitFailure = 'This room is already being changed, or the selected playhouse changed.';
      return;
    }
    this.resetEnvironmentCheck();
    this.visible = false;
    this.visibleChange.emit(false);
  }
}
