import {
  Component,
  EventEmitter,
  Injector,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Dialog, DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { ListboxModule } from 'primeng/listbox';
import { TagModule } from 'primeng/tag';
import { MessageModule } from 'primeng/message';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { ContextLoginDialogService } from '../../../../core/services/context-login-dialog';
import { ScopeService, ScopeSwitchResult } from '../../../../core/services/scope';
import { PlayroomStateService } from '../../../../core/services/playroom-state';
import { TerminalPlayhouseService } from '../../../../core/services/terminal-playhouse';
import { AcloudSessionService } from '../../../../core/services/acloud-session';
import {
  ContextEntry,
  OrganisationEntry,
  PlayhouseEntry,
  wailsApi,
} from '../../../../core/services/wails-api';
import { OverlayFocusDirective } from '../../../../shared/directives';
import { describeError } from '../../../../shared/utils/cli-error';
import {
  describePlayhouseScope,
  isChosenPlayhouse,
  playhouseReference,
} from '../../../../shared/utils/playhouse-reference';
import { PlayhouseFactsService } from './playhouse-facts';

/** The field of the chooser that gets focus when it opens. */
export type PlayhouseChooserField = 'context' | 'organisation';

const FIELD_FOCUS_SELECTORS: Record<PlayhouseChooserField, string> = {
  context: '#chooser-context',
  organisation: '#chooser-organisations [role="listbox"]',
};

@Component({
  selector: 'app-playhouse-chooser',
  host: { '(document:keydown.escape)': 'closeFromEscape($event)' },
  imports: [
    FormsModule,
    RouterLink,
    DialogModule,
    ButtonModule,
    InputTextModule,
    SelectModule,
    ListboxModule,
    TagModule,
    MessageModule,
    IconFieldModule,
    InputIconModule,
    OverlayFocusDirective,
  ],
  templateUrl: './playhouse-chooser.html',
  styleUrl: './playhouse-chooser.css',
})
export class PlayhouseChooserComponent implements OnChanges, OnDestroy {
  readonly scope = inject(ScopeService);
  readonly state = inject(PlayroomStateService);
  private readonly terminalPlayhouse = inject(TerminalPlayhouseService);
  readonly facts = inject(PlayhouseFactsService);
  private readonly injector = inject(Injector);
  private readonly contextLogin = inject(ContextLoginDialogService);
  readonly session = inject(AcloudSessionService);
  private readonly router = inject(Router);

  @ViewChild(Dialog) private dialog?: Dialog;

  @Input() visible = false;
  @Input() initialField: PlayhouseChooserField = 'context';
  @Output() visibleChange = new EventEmitter<boolean>();

  get initialFieldSelector(): string {
    return FIELD_FOCUS_SELECTORS[this.initialField];
  }

  readonly contexts = signal<ContextEntry[]>([]);
  readonly organisations = signal<OrganisationEntry[]>([]);
  readonly playhouses = signal<PlayhouseEntry[]>([]);
  /** The `PlayhouseEntry` chosen in the list, as a reference that stays unique across environments. */
  readonly selectedReference = signal('');
  readonly query = signal('');
  readonly loading = signal(false);
  readonly loadingScopes = signal(false);
  readonly changingScope = signal(false);
  readonly failure = signal('');
  readonly scopeFailure = signal('');
  readonly switchFailure = signal('');
  private listSequence = 0;
  private scopeSequence = 0;
  private destroyed = false;

  readonly organisationOptions = computed(() =>
    this.organisations().map((organisation) => ({
      ...organisation,
      displayName: organisation.Name || organisation.Slug,
    })),
  );

  readonly currentOrganisationName = computed(() => {
    const slug = this.scope.currentOrganisation();
    return this.organisations().find((organisation) => organisation.Slug === slug)?.Name || slug;
  });
  readonly filteredPlayhouses = computed(() => {
    const query = this.query().trim().toLowerCase();
    return this.playhouses()
      .filter((playhouse) =>
        `${playhouse.Slug} ${playhouse.Region} ${playhouse.Environment} ${playhouse.CloudAccount}`
          .toLowerCase()
          .includes(query),
      )
      .sort(
        (first, second) =>
          Number(this.isCurrent(second)) - Number(this.isCurrent(first)) ||
          first.Slug.localeCompare(second.Slug) ||
          first.Environment.localeCompare(second.Environment),
      );
  });
  readonly selectedPlayhouse = computed(() =>
    this.playhouses().find((playhouse) => this.isSelected(playhouse)),
  );
  readonly describeScope = describePlayhouseScope;

  isCurrent(playhouse: PlayhouseEntry): boolean {
    return isChosenPlayhouse(playhouse, this.state.playhouse(), this.playhouses());
  }

  isSelected(playhouse: PlayhouseEntry): boolean {
    return isChosenPlayhouse(playhouse, this.selectedReference(), this.playhouses());
  }

  select(playhouse: PlayhouseEntry): void {
    this.selectedReference.set(playhouseReference(playhouse, this.playhouses()));
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['visible']) return;
    if (this.visible) {
      this.query.set('');
      this.selectedReference.set(this.state.playhouse());
      this.switchFailure.set('');
      void this.loadScopeChoices().then(() => this.focusInitialField());
      void this.refreshPlayhouses();
    } else {
      this.listSequence++;
      this.scopeSequence++;
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.listSequence++;
    this.scopeSequence++;
  }

  /** The fields only exist once the choices are loaded, so the dialog's own first-field focus can miss them. */
  private focusInitialField(): void {
    if (this.destroyed || !this.visible) return;
    afterNextRender(() => document.querySelector<HTMLElement>(this.initialFieldSelector)?.focus(), {
      injector: this.injector,
    });
  }

  async loadScopeChoices(): Promise<void> {
    const sequence = ++this.scopeSequence;
    const revision = this.state.scopeRevision();
    this.loadingScopes.set(true);
    this.scopeFailure.set('');
    this.contexts.set([]);
    this.organisations.set([]);
    try {
      const [contexts, organisations] = await Promise.all([
        wailsApi.listContexts(),
        wailsApi.listOrganisations(),
      ]);
      if (
        this.destroyed ||
        sequence !== this.scopeSequence ||
        revision !== this.state.scopeRevision()
      )
        return;
      this.contexts.set(contexts);
      this.organisations.set(organisations);
    } catch (error) {
      if (
        !this.destroyed &&
        sequence === this.scopeSequence &&
        revision === this.state.scopeRevision()
      )
        this.scopeFailure.set(describeError(error));
    } finally {
      if (!this.destroyed && sequence === this.scopeSequence) this.loadingScopes.set(false);
    }
  }

  async refreshPlayhouses(refreshFacts = false): Promise<void> {
    const sequence = ++this.listSequence;
    const revision = this.state.scopeRevision();
    this.loading.set(true);
    this.failure.set('');
    this.playhouses.set([]);
    try {
      const playhouses = await wailsApi.listPlayhouses();
      if (
        this.destroyed ||
        sequence !== this.listSequence ||
        revision !== this.state.scopeRevision()
      )
        return;
      this.playhouses.set(playhouses);
      if (
        !playhouses.some((playhouse) =>
          isChosenPlayhouse(playhouse, this.selectedReference(), playhouses),
        )
      )
        this.selectedReference.set('');
      afterNextRender(
        () =>
          void this.facts.loadPlayhouseFacts(
            playhouses,
            () =>
              this.visible &&
              sequence === this.listSequence &&
              revision === this.state.scopeRevision(),
            refreshFacts,
          ),
        { injector: this.injector },
      );
    } catch (error) {
      if (
        !this.destroyed &&
        sequence === this.listSequence &&
        revision === this.state.scopeRevision()
      )
        this.failure.set(describeError(error));
    } finally {
      if (!this.destroyed && sequence === this.listSequence) this.loading.set(false);
    }
  }

  async switchOrganisation(slug: string): Promise<void> {
    if (!slug || slug === this.scope.currentOrganisation()) return;
    await this.changeScope(() => this.scope.switchToOrganisation(slug));
  }

  async switchContext(name: string): Promise<void> {
    if (!name || name === this.scope.currentContext()) return;
    await this.changeScope(() => this.scope.switchToContext(name));
  }

  private async changeScope(switchScope: () => Promise<ScopeSwitchResult | null>): Promise<void> {
    if (this.changingScope() || this.scope.switching()) return;
    this.changingScope.set(true);
    this.switchFailure.set('');
    this.listSequence++;
    this.scopeSequence++;
    try {
      const result = await switchScope();
      if (!result || !result.succeeded) {
        if (result) this.switchFailure.set(describeError(result.errorMessage));
        if (!this.destroyed) await Promise.all([this.loadScopeChoices(), this.refreshPlayhouses()]);
        return;
      }
      this.selectedReference.set('');
      this.query.set('');
      this.playhouses.set([]);
      await this.router.navigate(['/playhouse']);
      if (this.destroyed) return;
      void this.session.refreshSignedInUser();
      await Promise.all([this.loadScopeChoices(), this.refreshPlayhouses()]);
    } catch (error) {
      if (!this.destroyed) this.switchFailure.set(describeError(error));
    } finally {
      if (!this.destroyed) {
        this.changingScope.set(false);
        this.loading.set(false);
        this.loadingScopes.set(false);
      }
    }
  }

  closeFromEscape(event: Event): void {
    // PrimeNG omits its Escape listener when a custom header hides its close button.
    if (
      !this.visible ||
      event.defaultPrevented ||
      !(event.target instanceof Node) ||
      !this.dialog?.container()?.contains(event.target)
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    this.close();
  }

  close(): void {
    if (this.changingScope()) return;
    this.listSequence++;
    this.scopeSequence++;
    this.visible = false;
    this.visibleChange.emit(false);
  }

  addContext(): void {
    if (this.changingScope() || this.scope.switching() || this.session.signingInOrOut()) return;
    this.close();
    this.contextLogin.request.set({ kind: 'add' });
  }

  openPlayhouse(): void {
    const selected = this.selectedPlayhouse();
    if (!selected || this.loading() || this.changingScope() || this.scope.switching()) return;
    void this.terminalPlayhouse.choose(playhouseReference(selected, this.playhouses()));
    this.close();
    void this.router.navigate(['/rooms']);
  }

  managePlayhouses(): void {
    if (this.changingScope()) return;
    this.close();
    void this.router.navigate(['/playhouse']);
  }
}
