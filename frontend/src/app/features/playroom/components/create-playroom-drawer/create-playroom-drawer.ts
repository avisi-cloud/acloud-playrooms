import { IdleStopFieldComponent } from '../../../../shared/components/idle-stop-field/idle-stop-field';
import { IDLE_TIMEOUT_SUPPORT_UNKNOWN } from '../../../../shared/data/playroom-options';
import { idleTimeoutProblem } from '../../../../shared/utils/idle-timeout';
import { ConnectWhenReadyService } from '../../../../core/services/connect-when-ready';
import { AcloudSessionService } from '../../../../core/services/acloud-session';
import { ScopeService } from '../../../../core/services/scope';
import { EnvironmentEditorComponent } from '../../../../shared/components/environment-editor/environment-editor';
import { HttpProxyCAComponent } from '../../../../shared/components/http-proxy/http-proxy-ca';
import type { HttpProxyCAAction } from '../../../../shared/models/playroom';
import { HttpProxyFilesComponent } from '../../../../shared/components/http-proxy/http-proxy-files';
import { NeedsAcloudHintComponent } from '../../../../shared/components/needs-acloud-hint/needs-acloud-hint';
import {
  createHttpProxyCAMode,
  createHttpProxyEnabled,
  httpProxyCAProblem,
  httpProxyEnvironmentProblem,
  httpProxyFilesProblem,
  httpProxyLayoutProblem,
  HTTP_PROXY_PRIVILEGED_WARNING,
} from '../../../../shared/utils/http-proxy';
import {
  GUARANTEED_STOPS,
  ResourceSliderComponent,
  resourceValueLabel,
} from '../../../../shared/components/resource-slider/resource-slider';
import { parseResourceQuantity } from '../../../../shared/utils/requested-resources';
import { PlayroomTemplatesService } from '../../../../core/services/playroom-templates';
import type { PlayroomTemplate } from '../../../../shared/models/playroom-template';
import {
  createFormFromTemplate,
  templateFromCreateForm,
} from '../../../../shared/utils/playroom-template';
import { DialogModule } from 'primeng/dialog';
import { MenuModule } from 'primeng/menu';
import type { MenuItem } from 'primeng/api';
import type { Menu } from 'primeng/menu';
import { EnvironmentService } from '../../../../core/services/environment';
import { EnvironmentListComponent } from '../../../../shared/components/environment-list/environment-list';
import { TokenListEditorComponent } from '../../../../shared/components/token-list-editor/token-list-editor';
import {
  GitRepositoryEditorComponent,
  RepositorySourceTag,
  repositorySourceTag,
} from '../../../../shared/components/git-repository-editor/git-repository-editor';
import { CommonModule } from '@angular/common';
import {
  Component,
  ChangeDetectorRef,
  EventEmitter,
  Input,
  DoCheck,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
  inject,
} from '@angular/core';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { SelectModule } from 'primeng/select';
import { ButtonModule } from 'primeng/button';
import { DrawerModule } from 'primeng/drawer';
import { InputTextModule } from 'primeng/inputtext';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import {
  createInputFor,
  PlayroomLifecycleService,
} from '../../../../core/services/playroom-lifecycle';
import { PlayroomDefaultsService } from '../../../../core/services/playroom-defaults';
import { PlayroomStateService } from '../../../../core/services/playroom-state';
import { ImageCatalogService } from '../../../../core/services/image-catalog';
import { UiSessionService } from '../../../../core/services/ui-session';
import { ToastService } from '../../../../core/services/toast';
import {
  GitTokenPresence,
  NodePoolDetails,
  PlayroomCreateInput,
  wailsApi,
} from '../../../../core/services/wails-api';
import {
  CREATE_STEP_LABELS,
  CreateStepKey,
  CreateStepWithSettings,
  describeStepChanges,
  describeStepsUsingDefaults,
  inputFieldsDifferentFromDefaults,
  stepsWithFields,
} from './create-steps';
import { DONT_WAIT, waitChoices } from '../../../../shared/utils/wait-timeout';
import type { PlayhouseEntry } from '../../../../shared/models/playhouse';
import { findPlayhouse } from '../../../../shared/utils/playhouse-reference';
import { CommandPreviewComponent } from '../../../../shared/components/command-preview/command-preview';
import { CodingToolTilesComponent } from '../../../../shared/components/coding-tool-tiles/coding-tool-tiles';
import { SizeTilesComponent } from '../../../../shared/components/size-tiles/size-tiles';
import { InfoTipComponent } from '../../../../shared/components/info-tip/info-tip';
import { SwitchRowComponent } from '../../../../shared/components/switch-row/switch-row';
import { StringListEditorComponent } from '../../../../shared/components/string-list-editor/string-list-editor';
import { StepTab, StepTabsComponent } from '../../../../shared/components/step-tabs/step-tabs';
import { OverlayFocusDirective } from '../../../../shared/directives';
import {
  apiKeyOfImage,
  CAPABILITIES,
  EXPOSURES,
  ImageApiKey,
  PLAYROOM_OPTION_TEXTS,
  PLAYROOM_SIZE_LABELS,
} from '../../../../shared/data';
import {
  Capabilities,
  CreateForm,
  CreatePlayroomMode,
  ImageEntry,
  PlayroomNameSource,
  PlayroomSize,
} from '../../../../shared/models';
import {
  NAME_RE,
  suggestPlayroomName,
  blankCreateForm,
  CapacityHint,
  describePlayroomCapacity,
  findImageEntry,
  firstFreePlayroomName,
  gitRepositoryHostAndPath,
  gitRepositoryProblem,
  parseGitRepository,
  pickRandomPlayroomName,
  portFixOf,
  portProblemOf,
  readCache,
  resourcesOfSize,
  sizeMatchingResources,
  suggestPlayroomNameFromRepository,
  tokenAcloudClonesWith,
  tokensAcceptedByHost,
  updateCache,
} from '../../../../shared/utils';

/** What Easy says about the image's API key; only the last three read the Mac, and only the last two know the answer. */
export interface ReviewRepository {
  path: string;
  /** The path up to its last slash, shown muted before the name. */
  group: string;
  name: string;
  source: RepositorySourceTag;
  ref: string;
  tokenPassed: boolean;
}

export type ApiKeyLineState =
  | 'not-passed'
  | 'set-in-this-form'
  | 'passed-from-your-mac'
  | 'passed-and-set-on-your-mac'
  | 'passed-but-not-set-on-your-mac';

export interface ApiKeyLine {
  key: ImageApiKey;
  state: ApiKeyLineState;
}

type ApiKeyPresence = 'unknown' | 'set' | 'not-set';

interface FormBeforeStartFrom {
  form: CreateForm;
  nameSource: PlayroomNameSource;
  step: number;
  notCopiedHint: string;
}

/** The key of the Last used choice, apart from the keys of saved templates. */
const LAST_USED_KEY = 'last-used';
/** Long enough to read the bar and reach Undo. */
const UNDO_BAR_DURATION_MS = 8000;

/** A random name is tried again this often before a numbered one is taken instead. */
const RANDOM_NAME_ATTEMPTS = 20;

/** What Easy mode shows, plus the playhouse it was opened in; every other input is an advanced option. */
const INPUT_FIELDS_SHOWN_IN_EASY_MODE: (keyof PlayroomCreateInput)[] = [
  'Name',
  'Playhouse',
  'Image',
  'GitRepos',
  'CPURequest',
  'CPULimit',
  'MemoryRequest',
  'MemoryLimit',
  'Storage',
];

/** Validation stays here; accepted commands outlive the drawer in the lifecycle service. */
@Component({
  selector: 'app-create-playroom-drawer',
  imports: [
    CommonModule,
    DialogModule,
    MenuModule,
    InfoTipComponent,
    IdleStopFieldComponent,
    CodingToolTilesComponent,
    SizeTilesComponent,
    SwitchRowComponent,
    EnvironmentListComponent,
    EnvironmentEditorComponent,
    HttpProxyCAComponent,
    HttpProxyFilesComponent,
    NeedsAcloudHintComponent,
    TokenListEditorComponent,
    GitRepositoryEditorComponent,
    FormsModule,
    SelectModule,
    DrawerModule,
    ButtonModule,
    InputTextModule,
    ToggleSwitchModule,
    CommandPreviewComponent,
    StringListEditorComponent,
    StepTabsComponent,
    OverlayFocusDirective,
    ResourceSliderComponent,
  ],
  templateUrl: './create-playroom-drawer.html',
  styleUrl: './create-playroom-drawer.css',
})
export class CreatePlayroomDrawerComponent implements OnChanges, DoCheck, OnDestroy {
  readonly templates = inject(PlayroomTemplatesService);
  templateName = '';
  templateSaved = false;
  private templateRevision = 0;

  /** The last submitted form as a choice of its own, offered until the first create has happened. */
  lastUsed: PlayroomTemplate | null = null;
  private appliedStartFrom: { key: string; fingerprint: string } | null = null;
  /** The form as it was before a choice replaced it; the Undo bar puts it back. */
  private undoSnapshot: FormBeforeStartFrom | null = null;
  /** What the Undo bar above the footer says; it hides itself after a while. */
  undoMessage = '';
  private undoBarTimer: ReturnType<typeof setTimeout> | undefined;

  /** Last used first, then the saved templates. */
  startFromChoices(): { key: string; template: PlayroomTemplate; isLastUsed: boolean }[] {
    return [
      ...(this.lastUsed ? [{ key: LAST_USED_KEY, template: this.lastUsed, isLastUsed: true }] : []),
      ...this.templates.templates().map((template) => ({
        key: `template:${template.name}`,
        template,
        isLastUsed: false,
      })),
    ];
  }

  /** Highlighted until the form changes, so it says what the form still is. */
  isStartFromApplied(key: string): boolean {
    return (
      this.appliedStartFrom?.key === key &&
      this.appliedStartFrom.fingerprint === JSON.stringify(this.form)
    );
  }

  applyStartFrom(choice: { key: string; template: PlayroomTemplate }): void {
    this.applyTemplate(choice.template, choice.key);
  }

  applyTemplate(template: PlayroomTemplate, key = `template:${template.name}`): void {
    const snapshot = {
      form: structuredClone(this.form),
      nameSource: this.nameSource,
      step: this.step,
      notCopiedHint: this.notCopiedHint,
    };
    this.templateRevision++;
    this.environmentCheckRevision++;
    this.checkingEnvironment = false;
    this.cancelMissingEnvironment();
    this.customSizeOpen = false;
    this.form = createFormFromTemplate(template, this.form);
    this.suggestNameWhenNotTyped();
    this.templateSaved = false;
    this.notCopiedHint = '';
    this.submitFailure = '';
    this.touched = false;
    this.step = 0;
    this.focusName();
    this.undoSnapshot = snapshot;
    this.appliedStartFrom = { key, fingerprint: JSON.stringify(this.form) };
    this.showUndoBar(
      `Applied “${template.name}”. Your previous repositories and size were replaced.`,
    );
  }

  /** The bar sits in the drawer, next to what it undoes; the copy stays until the drawer closes. */
  private showUndoBar(message: string): void {
    clearTimeout(this.undoBarTimer);
    this.undoMessage = message;
    this.undoBarTimer = setTimeout(() => {
      this.undoMessage = '';
      this.changeDetector.markForCheck();
    }, UNDO_BAR_DURATION_MS);
  }

  private hideUndoBar(): void {
    clearTimeout(this.undoBarTimer);
    this.undoMessage = '';
  }

  undoLastStartFrom(): void {
    if (this.undoSnapshot) this.undoTemplate(this.undoSnapshot);
  }

  /** Only the latest choice can be undone. */
  private undoTemplate(snapshot: FormBeforeStartFrom): void {
    if (this.undoSnapshot !== snapshot) return;
    this.hideUndoBar();
    this.templateRevision++;
    this.environmentCheckRevision++;
    this.checkingEnvironment = false;
    this.cancelMissingEnvironment();
    this.form = structuredClone(snapshot.form);
    this.nameSource = snapshot.nameSource;
    this.step = snapshot.step;
    this.notCopiedHint = snapshot.notCopiedHint;
    this.submitFailure = '';
    this.undoSnapshot = null;
    this.appliedStartFrom = null;
    this.changeDetector.markForCheck();
  }

  private dropUndo(): void {
    this.hideUndoBar();
    this.undoSnapshot = null;
    this.appliedStartFrom = null;
  }

  async saveTemplate(): Promise<void> {
    if (
      !this.templateName.trim() ||
      this.templates.busy() ||
      !this.templates.loaded() ||
      this.httpProxyFieldsProblem() ||
      this.idleTimeoutError()
    )
      return;
    this.templateSaved = await this.templates.saveTemplate(
      this.templateName,
      this.formForTemplate(this.form),
    );
    if (this.templateSaved) {
      this.saveTemplateDialogOpen = false;
      this.toast.toast('Template saved.');
    }
    this.changeDetector.markForCheck();
  }

  openSaveTemplateDialog(): void {
    this.templateName = '';
    this.templateSaved = false;
    this.saveTemplateDialogOpen = true;
  }

  // ── Footer ─────────────────────────────────────────────────────────────────

  @ViewChild(CommandPreviewComponent) private commandPreview?: CommandPreviewComponent;
  /** The command is built either way, so Copy command works while it is folded away. */
  commandShown = false;
  moreActionsOpen = false;
  moreActions: MenuItem[] = [];
  saveTemplateDialogOpen = false;
  /** Whether this opening came from a draft with changes, so the bar says so until the user picks. */
  draftRestored = false;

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
        label: 'Save as template…',
        icon: 'pi pi-bookmark',
        command: () => this.openSaveTemplateDialog(),
      },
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

  private readonly toast = inject(ToastService);
  private readonly state = inject(PlayroomStateService);
  private readonly actions = inject(PlayroomLifecycleService);
  private readonly connectWhenReadyService = inject(ConnectWhenReadyService);
  private readonly defaults = inject(PlayroomDefaultsService);
  private readonly imageCatalog = inject(ImageCatalogService);
  private readonly session = inject(UiSessionService);
  private readonly environment = inject(EnvironmentService);
  private readonly acloud = inject(AcloudSessionService);
  private readonly scope = inject(ScopeService);
  readonly httpProxyPrivilegedWarning = HTTP_PROXY_PRIVILEGED_WARNING;
  missingEnvironment: string[] = [];
  private pendingEnvironmentInput: Partial<PlayroomCreateInput> | null = null;
  checkingEnvironment = false;
  private environmentCheckRevision = 0;
  submitFailure = '';
  gitTokenPresence: GitTokenPresence[] = [];

  get submitting(): boolean {
    return !!this.actions.pendingOperation(this.form.name);
  }

  /**
   * The command preview comes from the backend, so what is shown is the arguments
   * that will actually run. It refreshes only when the form really changes.
   */
  readonly previewCreate = wailsApi.previewCreatePlayroom;

  images: ImageEntry[] = [];
  private nodePools: NodePoolDetails[] | null = null;
  readonly stepKeys: CreateStepKey[] = ['inside', 'resources', 'access', 'safety', 'review'];
  readonly stepLabels = CREATE_STEP_LABELS;

  /** The tabs, each with a dot while its values differ from your defaults. */
  stepTabs(): StepTab[] {
    const changedSteps = this.stepsDifferentFromDefaults();
    return this.stepKeys.map((key) => ({
      key,
      label: CREATE_STEP_LABELS[key],
      changed: changedSteps.includes(key as CreateStepWithSettings),
    }));
  }

  @Input() visible = false;
  @Output() visibleChange = new EventEmitter<boolean>();
  @Input() playhouse = '';
  @Input() initialForm: Partial<CreateForm> | null = null;
  @Input() notCopiedHint = '';
  /** Set by "Create your first playroom": opens on the one Easy screen whichever mode was remembered. */
  @Input() openInEasyMode = false;

  private readonly router = inject(Router);
  private destroyed = false;
  private readonly changeDetector = inject(ChangeDetectorRef);

  form: CreateForm = blankCreateForm('');
  /** Whether the name still follows the repositories; an older draft without it was typed. */
  nameSource: PlayroomNameSource = 'typed';
  touched = false;
  step = 0;
  /** Both modes edit the same form; only how much of it is on screen differs. */
  mode: CreatePlayroomMode = readCache().createPlayroomMode;
  /** The footer switch: open a terminal as soon as the new room is ready. */
  connectWhenReady = readCache().connectWhenReady;
  readonly optionTexts = PLAYROOM_OPTION_TEXTS;
  readonly sizeLabels = PLAYROOM_SIZE_LABELS;
  /** Set by "Go to Safety" on the image error, so the privileged toggle is in view on arrival. */
  advancedSecurityOpenedFromImageError = false;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['visible']) {
      this.gitTokenPresence = [];
      this.environmentCheckRevision++;
      this.checkingEnvironment = false;
      this.cancelMissingEnvironment();
    }
    if (changes['visible'] && this.visible) {
      this.customSizeOpen = false;
      const draft = this.initialForm
        ? undefined
        : this.session.recall<{
            form: CreateForm;
            step: number;
            notCopiedHint?: string;
            options?: boolean;
            nameSource?: PlayroomNameSource;
          }>('create');
      this.form = draft?.form ?? {
        ...blankCreateForm(this.playhouse, this.defaults),
        ...structuredClone(this.initialForm ?? {}),
      };
      this.nameSource = draft?.nameSource ?? 'typed';
      this.draftRestored = !!draft && this.draftHasChanges(draft.form);
      this.commandShown = false;
      this.suggestNameWhenEmpty();
      this.apiKeyCheckFingerprint = '';
      this.notCopiedHint = this.initialForm ? this.notCopiedHint : (draft?.notCopiedHint ?? '');
      if (this.initialForm) this.switchToAdvancedMode();
      else if (this.openInEasyMode) this.switchToEasyMode();
      this.touched = false;
      this.submitFailure = '';
      this.step = draft?.step ?? 0;
      this.advancedSecurityOpenedFromImageError = false;
      if (draft?.options) this.goToPrivilegedModeOnSafetyStep();
      this.dropUndo();
      this.lastUsed = lastUsedChoice();
      void this.templates.loadTemplates();
      this.templateSaved = false;
      void this.loadImages();
      void this.loadNodePools();
      if (!draft) void this.seedFromDefaults();
    }
  }

  /** The name is suggested on every opening, so it alone never makes a draft worth announcing. */
  private draftHasChanges(draftForm: CreateForm): boolean {
    const blank = blankCreateForm(this.playhouse, this.defaults);
    return JSON.stringify({ ...draftForm, name: '' }) !== JSON.stringify({ ...blank, name: '' });
  }

  /**
   * Re-seeds the form from the user's `playroom config` defaults once they
   * arrive, unless the user has already started typing.
   */
  private async seedFromDefaults(): Promise<void> {
    const opened = this.playhouse;
    const initialForm = structuredClone(this.initialForm ?? {});
    const pristine = JSON.stringify(this.form);
    const templateRevision = this.templateRevision;
    try {
      await this.defaults.loadConfiguredDefaultsOnce();
    } catch {
      // The built-in form defaults remain usable when the CLI is unavailable.
    }
    if (!this.visible || this.playhouse !== opened) return;
    if (this.templateRevision !== templateRevision || JSON.stringify(this.form) !== pristine)
      return;
    const suggestedName = this.nameSource === 'typed' ? '' : this.form.name;
    this.form = { ...blankCreateForm(opened, this.defaults), ...initialForm };
    if (suggestedName && !this.form.name) this.form.name = suggestedName;
    this.changeDetector.markForCheck();
  }

  /**
   * Loads the selectable playroom images from the backend. On failure the list
   * is empty and the editable select still takes a registry path by hand.
   */
  async loadImages(): Promise<void> {
    try {
      this.images = await this.imageCatalog.loadImageCatalogOnce();
    } catch {
      this.images = [];
    }
  }

  /** Read once per opening: the pools hardly change while a form is filled in, and a hint is not worth a poll. */
  async loadNodePools(): Promise<void> {
    const opened = this.playhouse;
    this.nodePools = null;
    try {
      const playhouse = findPlayhouse(opened, await wailsApi.listPlayhouses());
      if (!playhouse) return;
      const pools = await wailsApi.listPlayhouseNodePools(playhouse.Identity);
      if (this.visible && this.playhouse === opened) this.nodePools = pools;
    } catch {
      // Without pool details the hint stays away; it is never worth an error.
    }
    this.changeDetector.markForCheck();
  }

  /** Whether a room that is created now probably fits, from the pool settings and the rooms already there. */
  capacityHint(): CapacityHint | null {
    const roomsAreKnown = this.state.roomsLoadedFor() === this.form.playhouse;
    return describePlayroomCapacity(
      this.nodePools,
      roomsAreKnown ? this.state.rooms() : null,
      this.form.privileged,
    );
  }

  onVisibleChange(value: boolean): void {
    if (!value) {
      this.dropUndo();
      this.rememberDraft();
      this.environmentCheckRevision++;
      this.checkingEnvironment = false;
      this.cancelMissingEnvironment();
    }
    this.visible = value;
    this.visibleChange.emit(value);
  }

  close(): void {
    this.onVisibleChange(false);
  }

  private rememberDraft(): void {
    if (this.form.playhouse === this.state.playhouse())
      this.session.remember('create', {
        form: this.form,
        step: this.step,
        notCopiedHint: this.notCopiedHint,
        nameSource: this.nameSource,
      });
  }

  ngOnDestroy(): void {
    clearTimeout(this.undoBarTimer);
    this.environmentCheckRevision++;
    this.destroyed = true;
    if (this.visible) this.rememberDraft();
  }

  discardDraft(): void {
    if (this.submitting) return;
    this.session.forget('create');
    this.draftRestored = false;
    this.notCopiedHint = '';
    this.customSizeOpen = false;
    this.form = blankCreateForm(this.playhouse, this.defaults);
    this.nameSource = 'typed';
    this.suggestNameWhenEmpty();
    this.step = 0;
    this.touched = false;
    this.submitFailure = '';
  }

  private focusName(): void {
    setTimeout(() => document.getElementById('create-name')?.focus());
  }

  /** The same in both modes, so Easy sends exactly what Advanced would for this form. */
  toInput(): Partial<PlayroomCreateInput> {
    return {
      ...createInputFor(
        this.idleTimeoutDisabledHint() ? { ...this.form, idleTimeout: undefined } : this.form,
        this.defaultIdleTimeout(),
      ),
      ...(this.environment.passGitTokens() ? { PassGitTokens: true } : {}),
      ...(this.environment.readVariablesFromLoginShell()
        ? { ReadVariablesFromLoginShell: true }
        : {}),
    };
  }

  // ── Easy and Advanced ──────────────────────────────────────────────────────

  /** Lands on Inside, so the steps are walked from the start with everything filled in. */
  switchToAdvancedMode(): void {
    if (this.mode === 'advanced') return;
    this.rememberMode('advanced');
    this.step = 0;
  }

  /** Easy hides the other settings, so this opens Advanced on Review, which lists them. */
  showSettingsOutsideEasy(): void {
    this.switchToAdvancedMode();
    this.goStep(this.stepKeys.indexOf('review'));
  }

  switchToEasyMode(): void {
    if (this.mode === 'easy') return;
    this.rememberMode('easy');
  }

  private rememberMode(mode: CreatePlayroomMode): void {
    this.mode = mode;
    updateCache({ createPlayroomMode: mode });
  }

  /**
   * Off sends nothing, and acloud then adds NodePort SSH itself when the default
   * connection path (yours, else the playhouse's) is NodePort. Only yours is
   * readable here, so the playhouse's is described rather than named.
   */
  nodePortSSHHint(): string {
    if (this.form.exposure === 'nodeport') {
      return 'A NodePort playroom already has its SSH on a NodePort.';
    }
    const hint = this.optionTexts['nodeport-ssh'].hint;
    if (this.form.nodePortSSH) return hint;
    if (this.defaults.configuredText('via', '') === 'nodeport') {
      return `${hint} Your default connection path is NodePort, so acloud adds it anyway.`;
    }
    return `${hint} Left off, acloud still adds it when the playhouse connects via NodePort by default.`;
  }

  workspaceNamespaceHint(): string {
    return `Lets the agent deploy to playroom-${this.form.name || 'NAME'}, with its own kubeconfig, up to 20 pods and 4 CPU / 8 GiB. Without it, the playroom has no Kubernetes access.`;
  }

  httpProxyEnabled(): boolean {
    return createHttpProxyEnabled(this.form);
  }

  httpProxyCAMode() {
    return createHttpProxyCAMode(this.form);
  }

  private defaultIdleTimeout(): string {
    return this.defaults.configuredText('idle-timeout');
  }

  idleTimeout(): string | undefined {
    return this.form.idleTimeout ?? (this.defaultIdleTimeout() || undefined);
  }

  idleTimeoutDisabledHint(): string {
    const support = this.acloud.featureSupport('IdleStop');
    return support?.Available ? '' : support?.Hint || IDLE_TIMEOUT_SUPPORT_UNKNOWN;
  }

  idleTimeoutError(): string {
    return this.form.ephemeral || this.idleTimeoutDisabledHint()
      ? ''
      : idleTimeoutProblem(this.idleTimeout());
  }

  private formForTemplate(form: CreateForm): CreateForm {
    return {
      ...form,
      idleTimeout: form.idleTimeout ?? (this.defaultIdleTimeout() || undefined),
    };
  }

  httpProxyFeatureSupport() {
    return this.acloud.featureSupport('HTTPProxy');
  }

  selectedPlayhouse(): PlayhouseEntry | undefined {
    return findPlayhouse(this.form.playhouse, this.scope.playhouses());
  }

  httpProxyLayoutProblem(): string {
    return httpProxyLayoutProblem(this.selectedPlayhouse());
  }

  setHttpProxyEnabled(enabled: boolean): void {
    this.form.httpProxyEnabled = enabled || undefined;
    if (enabled) {
      this.form.workspaceNamespace = false;
    } else {
      this.form.httpProxyImage = '';
      this.form.httpProxyEnv = [''];
      this.form.httpProxyFiles = [''];
      this.form.httpProxyCAFile = '';
      this.form.httpProxyGenerateCADir = '';
      this.form.httpProxyCAMode = undefined;
    }
  }

  setHttpProxyCAMode(mode: HttpProxyCAAction): void {
    if (mode === 'keep' || mode === 'remove') return;
    this.form.httpProxyCAMode = mode;
    if (mode !== 'certificate') this.form.httpProxyCAFile = '';
    if (mode !== 'generate') this.form.httpProxyGenerateCADir = '';
  }

  httpProxyFieldsProblem(): string {
    if (!this.httpProxyEnabled()) return '';
    if (!this.form.httpProxyImage.trim()) return 'Enter a proxy image.';
    return (
      httpProxyFilesProblem(this.form.httpProxyFiles) ||
      httpProxyEnvironmentProblem(this.form.httpProxyEnv) ||
      httpProxyCAProblem(
        this.httpProxyCAMode(),
        this.form.httpProxyGenerateCADir,
        this.form.httpProxyCAFile,
      )
    );
  }

  httpProxyProblem(): string {
    if (!this.httpProxyEnabled()) return '';
    if (!this.httpProxyFeatureSupport()?.Available)
      return (
        this.httpProxyFeatureSupport()?.Hint || 'HTTP proxy support is not reported by acloud.'
      );
    return this.httpProxyLayoutProblem() || this.httpProxyFieldsProblem();
  }

  /** What the form was seeded with: the values the Defaults screen shows. */
  formFilledWithYourDefaults(): CreateForm {
    return blankCreateForm(this.form.playhouse, this.defaults);
  }

  /** Easy hides these, so it says how many will be sent differently from your defaults. */
  countAdvancedOptionsDifferentFromDefaults(): number {
    return this.inputFieldsDifferentFromDefaults().filter(
      (field) => !INPUT_FIELDS_SHOWN_IN_EASY_MODE.includes(field),
    ).length;
  }

  private inputFieldsDifferentFromDefaults(): (keyof PlayroomCreateInput)[] {
    return inputFieldsDifferentFromDefaults(
      this.toInput(),
      createInputFor(this.formFilledWithYourDefaults()),
    );
  }

  private stepsDifferentFromDefaults(): CreateStepWithSettings[] {
    return stepsWithFields(this.inputFieldsDifferentFromDefaults());
  }

  /** Review lists one row per step that differs, with what differs said in plain words. */
  reviewChangedSteps(): { key: CreateStepWithSettings; label: string; summary: string }[] {
    const changedFields = this.inputFieldsDifferentFromDefaults();
    return stepsWithFields(changedFields)
      .filter((key) => key !== 'inside')
      .map((key) => ({
        key,
        label: CREATE_STEP_LABELS[key],
        summary: describeStepChanges(key, this.form, changedFields).join(' · '),
      }));
  }

  /** Review's closing line, naming the steps whose values are still your defaults. */
  reviewDefaultsLine(): string {
    const changed = this.reviewChangedSteps().map((step) => step.key);
    const unchanged = (['resources', 'access', 'safety'] as const)
      .filter((key) => !changed.includes(key))
      .map((key) => CREATE_STEP_LABELS[key]);
    return describeStepsUsingDefaults(unchanged);
  }

  editStep(key: CreateStepKey): void {
    this.goStep(this.stepKeys.indexOf(key));
  }

  /** The next step's name, so the footer says where Next goes. */
  nextStepLabel(): string {
    return CREATE_STEP_LABELS[this.stepKeys[this.step + 1]] ?? '';
  }

  /** What Review lists under What's inside: the repositories with their branch, then keys and copy paths. */
  reviewRepositories(): ReviewRepository[] {
    const cloneToken = tokenAcloudClonesWith(this.form.env);
    return this.form.git.filter(Boolean).map((entry) => {
      const { url, ref } = parseGitRepository(entry);
      const address = gitRepositoryHostAndPath(url);
      const path = address?.path ?? url;
      const separator = address ? path.lastIndexOf('/') + 1 : 0;
      const acceptedTokens = address ? tokensAcceptedByHost(address.host) : [];
      // The same rule the repository cards use for their "Token passed" badge.
      const tokenPassed =
        !gitRepositoryProblem(entry) &&
        acceptedTokens.length > 0 &&
        (this.environment.passGitTokens() ||
          (cloneToken !== undefined && acceptedTokens.includes(cloneToken)));
      return {
        path,
        group: path.slice(0, separator),
        name: path.slice(separator),
        source: repositorySourceTag(address?.host),
        ref: ref || 'default branch',
        tokenPassed,
      };
    });
  }

  reviewCopyPaths(): string[] {
    return this.form.copy.filter(Boolean);
  }

  reviewHasNothingInside(): boolean {
    return (
      !this.reviewRepositories().length &&
      !this.reviewEnvironment().length &&
      !this.reviewCopyPaths().length
    );
  }

  reviewEnvironment(): { key: string; value: string }[] {
    return this.form.env.filter(Boolean).map((entry) => {
      const separator = entry.indexOf('=');
      return separator < 0
        ? { key: entry, value: 'from your Mac' }
        : { key: entry.slice(0, separator), value: entry.slice(separator + 1) };
    });
  }

  /** Waiting is one choice for the person, but two inputs for acloud: the timeout stays when Don't wait is chosen. */
  /** The same array while the timeout stays the same, so the open select keeps its options. */
  private waitChoiceCache?: { waitTimeout: string; choices: ReturnType<typeof waitChoices> };

  waitChoices() {
    const waitTimeout = this.form.waitTimeout;
    if (this.waitChoiceCache?.waitTimeout !== waitTimeout) {
      this.waitChoiceCache = { waitTimeout, choices: waitChoices(waitTimeout) };
    }
    return this.waitChoiceCache.choices;
  }

  waitChoice(): string {
    return this.form.noWait ? DONT_WAIT : this.form.waitTimeout.trim();
  }

  chooseWait(choice: string): void {
    this.form.noWait = choice === DONT_WAIT;
    if (choice !== DONT_WAIT) this.form.waitTimeout = choice;
  }

  readonly sizeOptions: PlayroomSize[] = ['defaults', 'small', 'medium', 'max', 'custom'];
  customSizeOpen = false;

  selectedSize(): PlayroomSize {
    return sizeMatchingResources(this.form, this.formFilledWithYourDefaults());
  }

  chooseSize(size: PlayroomSize): void {
    this.customSizeOpen = size === 'custom';
    if (size === 'custom') {
      if (this.mode === 'easy' && this.selectedSize() !== 'custom') {
        this.setEasyMaximum('CPU', this.form.cpuLim);
        this.setEasyMaximum('Memory', this.form.memLim);
      }
      return;
    }
    Object.assign(this.form, resourcesOfSize(size, this.formFilledWithYourDefaults()));
  }

  setEasyMaximum(resource: 'CPU' | 'Memory', maximum: string): void {
    this.customSizeOpen = true;
    const defaults = this.formFilledWithYourDefaults();
    const guaranteed = resource === 'CPU' ? defaults.cpuReq : defaults.memReq;
    const maximumQuantity = parseResourceQuantity(maximum);
    const guaranteedQuantity = parseResourceQuantity(guaranteed);
    const lowered =
      maximumQuantity !== null &&
      guaranteedQuantity !== null &&
      guaranteedQuantity > maximumQuantity;
    const request = lowered
      ? [...GUARANTEED_STOPS[resource]]
          .reverse()
          .find((stop) => (parseResourceQuantity(stop) ?? -1) <= maximumQuantity)!
      : guaranteed;
    if (resource === 'CPU') {
      this.form.cpuLim = maximum;
      this.form.cpuReq = request;
    } else {
      this.form.memLim = maximum;
      this.form.memReq = request;
    }
  }

  guaranteedLowered(): string {
    const defaults = this.formFilledWithYourDefaults();
    const lowered = (value: string, maximum: string, defaultValue: string): boolean => {
      const current = parseResourceQuantity(value);
      const limit = parseResourceQuantity(maximum);
      const configured = parseResourceQuantity(defaultValue);
      return (
        current !== null &&
        limit !== null &&
        configured !== null &&
        current <= limit &&
        limit < configured
      );
    };
    const values: string[] = [];
    if (lowered(this.form.cpuReq, this.form.cpuLim, defaults.cpuReq)) {
      values.push(resourceValueLabel('CPU', this.form.cpuReq));
    }
    if (lowered(this.form.memReq, this.form.memLim, defaults.memReq)) {
      values.push(resourceValueLabel('Memory', this.form.memReq) + ' memory');
    }
    return values.length ? `Guaranteed lowered to ${values.join(' and ')} to fit` : '';
  }

  easyGuaranteedHint(): string {
    const defaults = this.formFilledWithYourDefaults();
    return (
      this.guaranteedLowered() ||
      (this.form.cpuReq === defaults.cpuReq && this.form.memReq === defaults.memReq
        ? 'These set the maximum. Guaranteed stays at your default.'
        : 'Changing a maximum uses your default guaranteed value.')
    );
  }

  resourcesHint(): string {
    const { cpuReq, cpuLim, memReq, memLim } = this.form;
    if (
      (cpuReq === 'none' && parseResourceQuantity(cpuLim) !== null) ||
      (memReq === 'none' && parseResourceQuantity(memLim) !== null)
    ) {
      return 'With a maximum set, choose a guaranteed value.';
    }
    return 'Guaranteed is reserved. Maximum caps usage.';
  }

  sizeChoice(): PlayroomSize {
    return this.customSizeOpen ? 'custom' : this.selectedSize();
  }

  // ── Step navigation ────────────────────────────────────────────────────────

  stepKey(): CreateStepKey {
    return this.stepKeys[this.step] ?? 'inside';
  }

  goStep(index: number): void {
    if (index < this.step || this.canLeaveStep()) {
      this.step = Math.max(0, Math.min(index, this.stepKeys.length - 1));
    } else {
      this.touched = true;
      this.focusName();
    }
  }

  next(): void {
    this.touched = true;
    if (!this.canLeaveStep()) {
      this.focusName();
      return;
    }
    this.step = Math.min(this.step + 1, this.stepKeys.length - 1);
    this.touched = false;
  }

  previous(): void {
    this.step = Math.max(this.step - 1, 0);
    this.touched = false;
  }

  goToPrivilegedModeOnSafetyStep(): void {
    if (this.mode !== 'advanced') this.switchToAdvancedMode();
    this.advancedSecurityOpenedFromImageError = true;
    this.goStep(this.stepKeys.indexOf('safety'));
    setTimeout(() => {
      const target = document.getElementById('create-privileged');
      target?.scrollIntoView({ block: 'center', behavior: 'instant' });
      target?.focus({ preventScroll: true });
    });
  }

  canLeaveStep(): boolean {
    if (this.stepKey() === 'inside') return !this.nameInvalid();
    return true;
  }

  /** Whatever is stopping Create, so the Review step can say it out loud
   *  instead of leaving a disabled button with its reason on another step. */
  blockingError(): string {
    if (this.nameInvalid()) return this.nameError() || 'A name is required.';
    return (
      this.privilegedError() ||
      this.imageError() ||
      this.gitRepositoryError() ||
      this.httpProxyProblem() ||
      this.idleTimeoutError()
    );
  }

  canCreate(): boolean {
    return (
      !this.nameInvalid() &&
      !this.privilegedError() &&
      !this.imageError() &&
      !this.gitRepositoryError() &&
      !this.httpProxyProblem() &&
      !this.idleTimeoutError()
    );
  }

  /** acloud skips SSH remotes and refuses credentials in the URL, so a wrong entry is fixed before the room runs without it. */
  gitRepositoryError(): string {
    return this.form.git.some(gitRepositoryProblem) ? 'Fix the git repositories under Inside.' : '';
  }

  selectedImage(): ImageEntry | undefined {
    return findImageEntry(this.images, this.form.image);
  }

  /** acloud refuses an image like claude-code-dind outside privileged mode, so refuse it here first. */
  imageError(): string {
    const privilegedIsOn = this.form.privileged && this.form.acknowledgePrivileged;
    if (this.selectedImage()?.RequiresPrivileged && !privilegedIsOn) {
      return `${this.form.image} needs privileged mode. Turn it on under Safety.`;
    }
    return '';
  }

  /** Basics waits for Next; Easy has no Next, and its Create stays disabled until this is fixed. */
  imageErrorShown(): string {
    return this.touched || this.mode !== 'advanced' ? this.imageError() : '';
  }

  capAddCount(): number {
    return this.form.capAdd.filter((value) => value.trim().length > 0).length;
  }

  portCount(): number {
    return this.form.ports.filter((value) => value.trim().length > 0).length;
  }

  /**
   * `--privileged` grants every Linux capability and host device access, so it
   * takes a deliberate acknowledgement rather than a stray toggle.
   */
  privilegedError(): string {
    if (this.form.privileged && !this.form.acknowledgePrivileged) {
      return 'Confirm you understand what privileged mode grants.';
    }
    return '';
  }

  readonly exposureOptions = [...EXPOSURES];
  readonly capabilitiesOptions: { id: Capabilities; label: string; hint: string }[] = [
    {
      id: '',
      label: 'Your default',
      hint: 'Sends nothing, so your defaults or acloud decide',
    },
    ...CAPABILITIES,
  ];

  private nameInvalid(): boolean {
    return !this.form.name || !NAME_RE.test(this.form.name) || this.nameTaken();
  }

  private nameTaken(): boolean {
    return this.state
      .rooms()
      .some((room) => room.playhouse === this.form.playhouse && room.name === this.form.name);
  }

  /** Says where a suggested name came from; a typed name has no tag. */
  nameTag(): string {
    if (this.nameSource === 'first-repository') return 'from first repo';
    if (this.nameSource === 'random') return 'random';
    return '';
  }

  /** Typing is the user's own name, so the repositories stop suggesting one. */
  typeName(name: string): void {
    this.form.name = name;
    this.nameSource = 'typed';
  }

  /** The repositories decide the name until the user types one; every change of them lands here. */
  changeRepositories(repositories: string[]): void {
    this.form.git = repositories;
    this.suggestNameWhenNotTyped();
  }

  pickRandomName(): void {
    const takenNames = this.takenNames();
    let name = pickRandomPlayroomName();
    for (let attempt = 1; attempt < RANDOM_NAME_ATTEMPTS && takenNames.includes(name); attempt++) {
      name = pickRandomPlayroomName();
    }
    this.form.name = firstFreePlayroomName(name, takenNames);
    this.nameSource = 'random';
  }

  private suggestNameWhenEmpty(): void {
    if (!this.form.name.trim()) this.suggestName();
  }

  private suggestNameWhenNotTyped(): void {
    if (this.nameSource !== 'typed') this.suggestName();
  }

  /** The first repository that would clone names the playroom; without one a random name stays until a repository arrives. */
  private suggestName(): void {
    const repositoryName = this.form.git.map(suggestPlayroomNameFromRepository).find(Boolean);
    if (repositoryName) {
      this.form.name = firstFreePlayroomName(repositoryName, this.takenNames());
      this.nameSource = 'first-repository';
      return;
    }
    if (this.nameSource === 'random' && this.form.name) return;
    this.pickRandomName();
  }

  private takenNames(): string[] {
    return this.state
      .rooms()
      .filter((room) => room.playhouse === this.form.playhouse)
      .map((room) => room.name);
  }

  nameSuggestion(): string {
    if (!this.form.name || NAME_RE.test(this.form.name)) return '';
    const suggestion = suggestPlayroomName(this.form.name);
    return NAME_RE.test(suggestion) ? suggestion : '';
  }

  useNameSuggestion(): void {
    this.form.name = this.nameSuggestion();
    this.focusName();
  }

  nameError(): string {
    if (!this.form.name) return this.touched ? 'name is required' : '';
    if (!NAME_RE.test(this.form.name)) return 'lowercase letters, digits, dashes (DNS-1123)';
    if (this.nameTaken()) return 'Already used in this playhouse';
    return '';
  }

  // ── API key of the image ───────────────────────────────────────────────────

  private apiKeyPresence: ApiKeyPresence = 'unknown';
  private apiKeyCheckFingerprint = '';
  private apiKeyCheckRevision = 0;

  /** The last entry for the key wins, as it does on the command line. */
  private apiKeyEntryInEnvironment(key: ImageApiKey): 'missing' | 'bare' | 'with-value' {
    const entries = this.form.env.filter((entry) => entry.split('=')[0].trim() === key);
    const last = entries.at(-1);
    if (last === undefined) return 'missing';
    return last.includes('=') ? 'with-value' : 'bare';
  }

  /** One line under the repositories; an image with no known key has none. */
  apiKeyLine(): ApiKeyLine | undefined {
    const key = apiKeyOfImage(this.form.image);
    if (!key) return undefined;
    const entry = this.apiKeyEntryInEnvironment(key);
    if (entry === 'missing') return { key, state: 'not-passed' };
    if (entry === 'with-value') return { key, state: 'set-in-this-form' };
    if (this.apiKeyPresence === 'set') return { key, state: 'passed-and-set-on-your-mac' };
    if (this.apiKeyPresence === 'not-set') return { key, state: 'passed-but-not-set-on-your-mac' };
    return { key, state: 'passed-from-your-mac' };
  }

  /** The key the chosen image needs, for the tag on its row in the environment list. */
  imageApiKey(): ImageApiKey | undefined {
    return apiKeyOfImage(this.form.image);
  }

  imageApiKeyTag(): string {
    return this.imageApiKey() ? 'for Claude Code' : '';
  }

  readonly portProblemOf = portProblemOf;
  readonly portFixOf = portFixOf;

  /** The value of an unset key goes in the environment list, which only Advanced has. */
  addApiKeyValueUnderInside(): void {
    this.switchToAdvancedMode();
    this.goStep(this.stepKeys.indexOf('inside'));
  }

  /** Fills a blank row first, so the Advanced list does not keep an empty row beside the key. */
  passApiKeyFromYourMac(): void {
    const key = apiKeyOfImage(this.form.image);
    if (!key) return;
    const blankRow = this.form.env.findIndex((entry) => !entry.trim());
    this.form.env =
      blankRow < 0
        ? [...this.form.env, key]
        : this.form.env.map((entry, index) => (index === blankRow ? key : entry));
  }

  /** Checks again whenever the key, or whether the login shell is read, changes while Easy shows the line. */
  ngDoCheck(): void {
    const line =
      this.visible && (this.mode === 'easy' || this.stepKey() === 'inside')
        ? this.apiKeyLine()
        : undefined;
    const readShell = this.environment.readVariablesFromLoginShell();
    const checked =
      line && this.apiKeyEntryInEnvironment(line.key) === 'bare' ? `${line.key}|${readShell}` : '';
    if (checked === this.apiKeyCheckFingerprint) return;
    this.apiKeyCheckFingerprint = checked;
    this.apiKeyPresence = 'unknown';
    const revision = ++this.apiKeyCheckRevision;
    if (line && checked) void this.checkApiKeyPresence(line.key, readShell, revision);
  }

  /** A failed or outdated check leaves the answer unknown; it is never shown as set. */
  private async checkApiKeyPresence(
    key: ImageApiKey,
    readShell: boolean,
    revision: number,
  ): Promise<void> {
    let presence: ApiKeyPresence = 'unknown';
    try {
      const result = (await wailsApi.getEnvironmentPresence([key], readShell)).find(
        (item) => item.Key === key,
      );
      if (result) presence = result.Set ? 'set' : 'not-set';
    } catch (error) {
      console.warn(
        `Could not check whether ${key} is set; the key line shows it as unknown.`,
        error,
      );
      presence = 'unknown';
    }
    if (revision !== this.apiKeyCheckRevision) return;
    this.apiKeyPresence = presence;
    this.changeDetector.markForCheck();
  }

  // ── Create ─────────────────────────────────────────────────────────────────

  create(): void {
    if (this.submitting || this.checkingEnvironment || this.pendingEnvironmentInput) return;
    this.touched = true;
    if (!this.canCreate()) return;
    this.submitFailure = '';
    this.gitTokenPresence = [];
    const input = this.toInput();
    if (
      (input.PassGitTokens && input.GitRepos?.some((entry) => entry.trim())) ||
      [...(input.EnvVars ?? []), ...(input.HTTPProxyEnv ?? [])].some(
        (entry) => entry.trim() && !entry.includes('='),
      )
    ) {
      void this.checkEnvironment(input);
      return;
    }
    this.submitCreate(input);
  }

  private async checkEnvironment(input: Partial<PlayroomCreateInput>): Promise<void> {
    this.checkingEnvironment = true;
    const fingerprint = JSON.stringify(input);
    const revision = this.environmentCheckRevision;
    try {
      if (input.PassGitTokens) {
        const check = await wailsApi.checkGitTokens(input.GitRepos ?? [], input.EnvVars ?? []);
        if (
          revision !== this.environmentCheckRevision ||
          !this.visible ||
          JSON.stringify(this.toInput()) !== fingerprint
        )
          return;
        this.gitTokenPresence = check.Presence;
        if (check.Problem) {
          this.submitFailure = check.Problem;
          return;
        }
      }
      const presence = await wailsApi.getEnvironmentPresence(
        [...(input.EnvVars ?? []), ...(input.HTTPProxyEnv ?? [])],
        !!input.ReadVariablesFromLoginShell,
      );
      if (
        revision !== this.environmentCheckRevision ||
        !this.visible ||
        JSON.stringify(this.toInput()) !== fingerprint
      )
        return;
      this.missingEnvironment = [
        ...new Set(presence.filter((item) => !item.Set).map((item) => item.Key)),
      ];
      if (this.missingEnvironment.length) this.pendingEnvironmentInput = input;
      else this.submitCreate(input);
    } catch {
      if (revision === this.environmentCheckRevision && this.visible)
        this.submitFailure =
          'Could not check environment variables or Git tokens. Check your login shell setting and glab/gh login, then try again.';
    } finally {
      if (revision === this.environmentCheckRevision) {
        this.checkingEnvironment = false;
        this.changeDetector.markForCheck();
      }
    }
  }

  cancelMissingEnvironment(): void {
    this.missingEnvironment = [];
    this.pendingEnvironmentInput = null;
  }

  confirmMissingEnvironment(): void {
    const input = this.pendingEnvironmentInput;
    const confirmed = [...this.missingEnvironment];
    this.cancelMissingEnvironment();
    if (!input || !this.visible || JSON.stringify(input) !== JSON.stringify(this.toInput())) return;
    this.submitCreate({ ...input, MissingEnvironmentConfirmed: confirmed });
  }

  private submitCreate(input: Partial<PlayroomCreateInput>): void {
    this.rememberDraft();
    const submittedForm = structuredClone(this.form);
    const submittedNameSource = this.nameSource;
    if (
      !this.actions.startCreate(this.form, input, () => {
        this.session.remember('create', {
          form: submittedForm,
          step: this.stepKeys.indexOf('safety'),
          options: true,
          nameSource: submittedNameSource,
        });
        if (this.destroyed) {
          void this.router.navigate(['/rooms'], { queryParams: { create: true } });
          return;
        }
        this.form = structuredClone(submittedForm);
        this.nameSource = submittedNameSource;
        this.visible = true;
        this.visibleChange.emit(true);
        this.goToPrivilegedModeOnSafetyStep();
        this.changeDetector.markForCheck();
      })
    ) {
      this.submitFailure = 'This room is already being changed, or the selected playhouse changed.';
      return;
    }
    updateCache({
      lastUsedCreate: templateFromCreateForm('Last used', this.formForTemplate(submittedForm))
        .options,
      connectWhenReady: this.connectWhenReady,
    });
    if (this.connectWhenReady) this.connectWhenReadyService.wait(submittedForm.name);
    this.visible = false;
    this.visibleChange.emit(false);
  }
}

/** The Last used choice from the cache; none until a create has been submitted. */
function lastUsedChoice(): PlayroomTemplate | null {
  const options = readCache().lastUsedCreate;
  return options ? { name: 'Last used', options: structuredClone(options) } : null;
}
