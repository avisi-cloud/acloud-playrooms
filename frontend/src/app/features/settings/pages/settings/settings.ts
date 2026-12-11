import {
  Component,
  ElementRef,
  Injector,
  afterEveryRender,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputTextModule } from 'primeng/inputtext';
import { AcloudSessionService } from '../../../../core/services/acloud-session';
import { SettingsFileService } from '../../../../core/services/settings-file';
import { OverlayFocusDirective } from '../../../../shared/directives';
import { SETTINGS_CATEGORIES } from '../../settings-categories';
import { searchSettings, type SettingsSearchEntry } from '../../settings-search';

@Component({
  selector: 'app-settings-page',
  imports: [
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    ButtonModule,
    DialogModule,
    IconFieldModule,
    InputIconModule,
    InputTextModule,
    OverlayFocusDirective,
  ],
  templateUrl: './settings.html',
  styleUrl: './settings.css',
})
export class SettingsPageComponent {
  private readonly session = inject(AcloudSessionService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly categoryContent = viewChild.required<ElementRef<HTMLElement>>('categoryContent');
  private pendingFocus: { entry: SettingsSearchEntry; fallback: HTMLElement } | null = null;
  readonly categoryLabels = SETTINGS_CATEGORIES;
  readonly searchQuery = signal('');
  readonly searchActive = computed(() => !!this.searchQuery().trim());
  readonly searchResults = computed(() => searchSettings(this.searchQuery()));
  readonly categories = Object.entries(SETTINGS_CATEGORIES).map(([path, label]) => ({
    path,
    label,
  }));
  readonly settingsFile = inject(SettingsFileService);
  readonly applyLabel = computed(() => {
    const count = this.settingsFile.pendingImport()?.changes.length ?? 0;
    return count === 1 ? 'Apply 1 change' : `Apply ${count} changes`;
  });

  constructor() {
    afterEveryRender(() => {
      if (!this.pendingFocus) return;
      const { entry, fallback } = this.pendingFocus;
      if (fallback.ownerDocument.activeElement !== fallback) {
        this.pendingFocus = null;
      } else if (this.focusSearchTarget(entry.id)) {
        this.pendingFocus = null;
      }
    });
  }

  async openSearchResult(entry: SettingsSearchEntry): Promise<void> {
    const query = this.searchQuery();
    const targetUrl = this.router.createUrlTree(['/settings', entry.path], { fragment: entry.id });
    await this.router.navigateByUrl(targetUrl);
    if (this.router.url !== this.router.serializeUrl(targetUrl) || this.searchQuery() !== query) {
      return;
    }

    this.searchQuery.set('');
    afterNextRender(
      () => {
        if (this.searchActive() || this.router.url !== this.router.serializeUrl(targetUrl)) return;
        this.pendingFocus = null;
        if (this.focusSearchTarget(entry.id) || !entry.fallbackId) return;
        const fallback = this.focusSearchTarget(entry.fallbackId);
        if (fallback) this.pendingFocus = { entry, fallback };
      },
      { injector: this.injector },
    );
  }

  private focusSearchTarget(id: string): HTMLElement | null {
    const target = this.categoryContent().nativeElement.querySelector<HTMLElement>('#' + id);
    if (!target) return null;
    if (target.tabIndex < 0 && !target.hasAttribute('tabindex')) target.tabIndex = -1;
    target.scrollIntoView?.({ block: 'center', inline: 'nearest' });
    target.focus({ preventScroll: true });
    return target.ownerDocument.activeElement === target ? target : null;
  }

  async applyImport(): Promise<void> {
    const toolPathsChanged = this.settingsFile
      .pendingImport()
      ?.changes.some(({ section }) => section === 'Tool paths');
    await this.settingsFile.applyPendingImport();
    if (toolPathsChanged) await this.session.loadInstallationFacts();
  }
}
