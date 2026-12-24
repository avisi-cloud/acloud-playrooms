import { templateFromCreateForm } from '../../../../shared/utils/playroom-template';
import { allFeaturesAvailable, featuresNeedingAcloud042 } from '../../../../core/dummy/fixtures';
import { blankCreateForm } from '../../../../shared/utils/forms';
import { DesktopNotificationsService } from '../../../../core/services/desktop-notifications';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MessageService } from 'primeng/api';
import { wailsApi } from '../../../../core/services/wails-api';
import { routes } from '../../../../app.routes';
import { SettingsPageComponent } from './settings';
import { DeepLinksService } from '../../../../core/services/deep-links';
import { AcloudSessionService } from '../../../../core/services/acloud-session';
import { FavouriteGitRepositoriesService } from '../../../../core/services/favourite-git-repositories';
import { SettingsFileService } from '../../../../core/services/settings-file';
import { GeneralSettingsComponent } from '../general/general';
import { NotificationsSettingsComponent } from '../notifications/notifications';
import { PlayroomsSettingsComponent } from '../playrooms/playrooms';
import { ToolsSettingsComponent } from '../tools/tools';
import { PlayroomStateService } from '../../../../core/services/playroom-state';
import { readCache, updateCache } from '../../../../shared/utils';
import { dummyDefaults } from '../../../../core/dummy/fixtures';
import { DEFAULT_FIELDS } from '../../../defaults/pages/defaults/defaults';
import { SETTINGS_CATEGORIES } from '../../settings-categories';
import { SETTINGS_SEARCH_ENTRIES } from '../../settings-search';

describe('Settings page', () => {
  beforeEach(async () => {
    localStorage.clear();
    vi.spyOn(wailsApi, 'getAcloudBinaryStatus').mockResolvedValue({
      Path: '',
      Source: 'none',
      Found: false,
      Version: '',
      Message: 'Acloud not found',
      ConfiguredPath: '',
      EnvironmentOverride: false,
    });
    vi.spyOn(wailsApi, 'getAcloudVersion').mockResolvedValue('');
    vi.spyOn(wailsApi, 'getAcloudCompatibility').mockResolvedValue({
      RunningVersion: '',
      VerifiedVersion: '0.39.0',
      MinimumVersion: '0.39.0',
      RunningVersionIsNewerThanVerified: false,
      RunningVersionIsOlderThanMinimum: false,
      ConfigHasCredentialStoreItemsForNewerAcloud: false,
      Features: allFeaturesAvailable,
      Explanation: '',
    });
    vi.spyOn(wailsApi, 'getToolStatuses').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'getTailscaleBinaryStatus').mockResolvedValue({
      Path: '/opt/homebrew/bin/tailscale',
      Source: 'known-location',
      Found: true,
      Version: '1.104.2',
      Message: '',
      ConfiguredPath: '',
    });
    vi.spyOn(wailsApi, 'getT3CodePathStatus').mockResolvedValue({
      Path: '/Applications/T3 Code (Beta).app',
      Source: 'known-location',
      Found: true,
      Version: '0.1.2',
      Message: '',
      ConfiguredPath: '',
      IsApplication: true,
    });
    vi.spyOn(wailsApi, 'getPlayroomDefaults').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'checkHealth').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'getOpenAtLogin').mockResolvedValue('off');
    await TestBed.configureTestingModule({
      providers: [MessageService, provideRouter(routes)],
    }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('removes a favourite from Playrooms settings without opening the picker', async () => {
    const favourites = TestBed.inject(FavouriteGitRepositoriesService);
    const url = 'https://github.com/org/tool.git';
    favourites.save([url]);
    const harness = await RouterTestingHarness.create('/settings/playrooms');
    const remove = harness.routeNativeElement?.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove favourite ' + url + '"]',
    );
    expect(remove).not.toBeNull();
    remove!.click();
    harness.detectChanges();
    expect(favourites.favouriteGitRepositories()).toEqual([]);
    expect(harness.routeNativeElement?.textContent).toContain('No favourite repositories yet.');
  });

  it('redirects old routes and keeps query parameters and fragments', async () => {
    const harness = await RouterTestingHarness.create('/settings?updates=available#theme');
    const router = TestBed.inject(Router);
    expect(router.url).toBe('/settings/general?updates=available#theme');
    expect(
      harness.routeNativeElement?.querySelector('[aria-current="location"]')?.textContent?.trim(),
    ).toBe('General');

    await harness.navigateByUrl('/defaults');
    expect(router.url).toBe('/settings/playrooms');
    expect(harness.routeNativeElement?.querySelector('app-defaults-page')).not.toBeNull();

    await harness.navigateByUrl('/settings/health');
    expect(router.url).toBe('/settings/tools/health');
    expect(harness.routeNativeElement?.querySelector('app-health-check-page')).not.toBeNull();
    expect(
      harness.routeNativeElement?.querySelector('[aria-current="location"]')?.textContent?.trim(),
    ).toBe('Tools & environment');
  });

  it('opens both a Settings category and an old path from desktop links without reading playhouses', async () => {
    await RouterTestingHarness.create('/settings');
    const links = TestBed.inject(DeepLinksService);
    const router = TestBed.inject(Router);
    const playhouses = vi.spyOn(wailsApi, 'listPlayhouses');
    await links.open('acloud-playrooms://settings/about');
    expect(router.url).toBe('/settings/about');
    await links.open('acloud-playrooms://defaults');
    expect(router.url).toBe('/settings/playrooms');
    expect(playhouses).not.toHaveBeenCalled();
  });

  it('renders every search target in its indexed category and covers the rendered defaults', async () => {
    vi.spyOn(wailsApi, 'getPlayroomDefaults').mockResolvedValue(dummyDefaults);
    vi.spyOn(wailsApi, 'getAcloudVersion').mockResolvedValue('0.41.0');
    await TestBed.inject(AcloudSessionService).loadInstallationFacts();
    const harness = await RouterTestingHarness.create();

    for (const path of Object.keys(SETTINGS_CATEGORIES)) {
      await harness.navigateByUrl('/settings/' + path);
      await harness.fixture.whenStable();
      const entries = SETTINGS_SEARCH_ENTRIES.filter((entry) => entry.path === path);
      for (const { id, fallbackId } of entries) {
        expect(harness.routeNativeElement?.querySelector('#' + id), path + '#' + id).not.toBeNull();
        if (fallbackId) {
          expect(harness.routeNativeElement?.querySelector('#' + fallbackId)).not.toBeNull();
        }
      }
      if (path === 'playrooms') {
        const defaultTargets = harness.routeNativeElement!.querySelectorAll('[id^="default-"]');
        expect([...defaultTargets].map((target) => target.id).sort()).toEqual(
          entries
            .filter(({ id }) => id.startsWith('default-'))
            .map(({ id }) => id)
            .sort(),
        );
        expect(entries.map(({ id }) => id)).toEqual(
          expect.arrayContaining(DEFAULT_FIELDS.map(({ key }) => 'default-' + key)),
        );
      }
    }
  });

  it('focuses a default when its control renders after navigation', async () => {
    let resolveDefaults!: (entries: typeof dummyDefaults) => void;
    const defaults = new Promise<typeof dummyDefaults>((resolve) => (resolveDefaults = resolve));
    vi.spyOn(wailsApi, 'getPlayroomDefaults').mockReturnValue(defaults);
    const harness = await RouterTestingHarness.create('/settings/general');
    const page = harness.routeDebugElement!.componentInstance as SettingsPageComponent;
    page.searchQuery.set('Maximum memory');
    await page.openSearchResult(page.searchResults()[0]);
    harness.detectChanges();
    expect(document.activeElement?.id).toBe('defaults-title');
    resolveDefaults(dummyDefaults);
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('default-memory-limit'));
  });

  it('refreshes installation facts when an import changes a tool path', async () => {
    const settingsFile = TestBed.inject(SettingsFileService);
    const apply = vi.spyOn(settingsFile, 'applyPendingImport').mockResolvedValue();
    const refresh = vi
      .spyOn(TestBed.inject(AcloudSessionService), 'loadInstallationFacts')
      .mockResolvedValue();
    const exportSettings = vi.spyOn(wailsApi, 'exportSettings').mockResolvedValue();
    const fixture = TestBed.createComponent(SettingsPageComponent);
    await fixture.whenStable();
    await settingsFile.exportSettings();
    const file = JSON.parse(exportSettings.mock.calls[0][0]);
    file.toolPaths.acloud = '/bin/acloud';
    vi.spyOn(wailsApi, 'readSettingsToImport').mockResolvedValue(JSON.stringify(file));
    await settingsFile.chooseSettingsToImport();
    expect(fixture.componentInstance.applyLabel()).toBe('Apply 1 change');
    await fixture.componentInstance.applyImport();
    expect(apply).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('edits a template name only after Rename, cancels with Escape and saves with Enter', async () => {
    vi.spyOn(wailsApi, 'getPlayroomTemplates').mockResolvedValue([
      templateFromCreateForm('Web', blankCreateForm('')),
    ]);
    const save = vi.spyOn(wailsApi, 'savePlayroomTemplates').mockResolvedValue();
    const fixture = TestBed.createComponent(PlayroomsSettingsComponent);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const row = () => root.querySelector<HTMLElement>('.template-row')!;
    const rename = () =>
      Array.from(row().querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === 'Rename',
      )!;
    expect(row().querySelector('input')).toBeNull();
    rename().click();
    await fixture.whenStable();
    let input = row().querySelector<HTMLInputElement>('input')!;
    input.value = 'Cancelled';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    expect(row().querySelector('input')).toBeNull();
    expect(row().querySelector('.template-name')?.textContent).toBe('Web');
    expect(save).not.toHaveBeenCalled();
    rename().click();
    await fixture.whenStable();
    input = row().querySelector<HTMLInputElement>('input')!;
    input.value = 'Shared';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await fixture.whenStable();
    expect(save).toHaveBeenCalledWith([expect.objectContaining({ name: 'Shared' })]);
    expect(row().querySelector('input')).toBeNull();
    expect(row().querySelector('.template-name')?.textContent).toBe('Shared');
  });

  it('keeps the rename input and entered name when saving fails', async () => {
    vi.spyOn(wailsApi, 'getPlayroomTemplates').mockResolvedValue([
      templateFromCreateForm('Web', blankCreateForm('')),
    ]);
    vi.spyOn(wailsApi, 'savePlayroomTemplates').mockRejectedValue(new Error('Disk full'));
    const fixture = TestBed.createComponent(PlayroomsSettingsComponent);
    await fixture.whenStable();
    const component = fixture.componentInstance;
    const template = component.templates.templates()[0];
    component.beginTemplateRename(template);
    component.templateName.set('Shared');
    await component.saveTemplateName(template);
    await fixture.whenStable();
    expect(component.renamingTemplate()).toBe('Web');
    expect(component.templateName()).toBe('Shared');
    expect(component.templates.error()).toContain('Disk full');
    expect(
      (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('#rename-template')
        ?.value,
    ).toBe('Shared');
  });

  it('turns the idle stop warning off and on, on by default', async () => {
    const fixture = TestBed.createComponent(NotificationsSettingsComponent);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const toggle = root.querySelector<HTMLInputElement>('#warn-before-idle-stop')!;
    expect(toggle.checked).toBe(true);
    expect(root.querySelector('label[for="warn-before-idle-stop"]')?.textContent).toBe(
      'Warn before idle stops',
    );
    toggle.click();
    await fixture.whenStable();
    expect(readCache().warnBeforeIdleStop).toBe(false);
    expect(root.querySelector('#evening-stop-title')).toBeNull();
    expect(root.querySelector('#idle-stop-missing-hint')).toBeNull();
  });

  it('says to update acloud when it has no idle stop', async () => {
    vi.spyOn(wailsApi, 'getAcloudCompatibility').mockResolvedValue({
      RunningVersion: '0.41.0',
      VerifiedVersion: '0.42.0',
      MinimumVersion: '0.39.0',
      RunningVersionIsNewerThanVerified: false,
      RunningVersionIsOlderThanMinimum: false,
      ConfigHasCredentialStoreItemsForNewerAcloud: false,
      Features: featuresNeedingAcloud042,
      Explanation: '',
    });
    await TestBed.inject(AcloudSessionService).loadInstallationFacts();
    const fixture = TestBed.createComponent(NotificationsSettingsComponent);
    await fixture.whenStable();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('#idle-stop-missing-hint')?.textContent,
    ).toContain('Update acloud to let idle playrooms stop by themselves.');
  });

  it('offers notification and Dock badge preferences and saves them', async () => {
    const fixture = TestBed.createComponent(NotificationsSettingsComponent);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const toggle = root.querySelector<HTMLInputElement>('#desktop-notifications')!;
    expect(toggle.checked).toBe(true);
    toggle.click();
    await fixture.whenStable();
    expect(readCache().notifications).toBe(false);
    expect(root.querySelector('label[for="dock-badge"]')?.textContent).toBe('Dock badge');
    expect(root.querySelector('#dock-badge')?.getAttribute('aria-label')).toBe('Dock badge');
    expect(fixture.componentInstance.dockBadgeOptions.map((option) => option.label)).toEqual([
      'Failed rooms',
      'Running rooms',
      'Off',
    ]);
    TestBed.inject(DesktopNotificationsService).setDockBadge('off');
    expect(readCache().dockBadge).toBe('off');
  });

  it('keeps running in the menu bar off by default, and saves and sends the switch', async () => {
    const send = vi.spyOn(wailsApi, 'setKeepRunningInMenuBar').mockResolvedValue();
    const fixture = TestBed.createComponent(GeneralSettingsComponent);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('label[for="keep-running-in-menu-bar"]')?.textContent).toBe(
      'Keep running in the menu bar',
    );
    const toggle = root.querySelector<HTMLInputElement>('#keep-running-in-menu-bar')!;
    expect(toggle.checked).toBe(false);
    toggle.click();
    await fixture.whenStable();
    expect(readCache().keepRunningInMenuBar).toBe(true);
    expect(send).toHaveBeenLastCalledWith(true, true);
  });

  it('offers three theme tiles and saves a single selection when a tile is clicked', async () => {
    const fixture = TestBed.createComponent(GeneralSettingsComponent);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.theme-field legend')?.textContent).toBe('Theme');
    const tiles = [...root.querySelectorAll<HTMLLabelElement>('.theme-option')];
    expect(tiles.map((tile) => tile.textContent?.trim())).toEqual(['Light', 'Dark', 'System']);
    expect(root.querySelector<HTMLInputElement>('input[name="theme"]:checked')?.value).toBe('dark');

    for (const themeLabel of ['System', 'Light', 'Dark']) {
      tiles.find((tile) => tile.textContent?.trim() === themeLabel)!.click();
      await fixture.whenStable();

      const checked = root.querySelectorAll<HTMLInputElement>('input[name="theme"]:checked');
      expect(checked).toHaveLength(1);
      expect(checked[0].value).toBe(themeLabel.toLowerCase());
      expect(root.querySelectorAll('.theme-option.is-selected')).toHaveLength(1);
      expect(root.querySelector('.theme-option.is-selected')?.textContent?.trim()).toBe(themeLabel);
      expect(readCache().lastTheme).toBe(themeLabel.toLowerCase());
    }
  });

  it('keeps the selected tile in sync with the theme preference', async () => {
    updateCache({ lastTheme: 'system' });
    const fixture = TestBed.createComponent(GeneralSettingsComponent);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector<HTMLInputElement>('input[name="theme"]:checked')?.value).toBe(
      'system',
    );

    fixture.componentInstance.state.setThemePreference('dark');
    await fixture.whenStable();

    const checked = root.querySelector<HTMLInputElement>('input[name="theme"]:checked');
    expect(checked?.value).toBe(fixture.componentInstance.state.themePreference());
    expect(root.querySelector('.theme-option.is-selected input')).toBe(checked);
  });

  it('enables background grain by default and labels the switch', async () => {
    const fixture = TestBed.createComponent(GeneralSettingsComponent);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const toggle = root.querySelector<HTMLInputElement>('#background-grain')!;

    expect(toggle.checked).toBe(true);
    expect(root.querySelector('label[for="background-grain"]')?.textContent).toBe(
      'Background grain',
    );
    expect(root.querySelector('.appearance-toggle')?.textContent?.trim()).toBe('On');
  });

  it('applies background grain changes immediately and saves both switch states', async () => {
    const fixture = TestBed.createComponent(GeneralSettingsComponent);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const toggle = root.querySelector<HTMLInputElement>('#background-grain')!;

    toggle.click();
    await fixture.whenStable();

    expect(TestBed.inject(PlayroomStateService).backgroundGrain()).toBe(false);
    expect(readCache().backgroundGrain).toBe(false);
    expect(root.querySelector('.appearance-toggle')?.textContent?.trim()).toBe('Off');

    toggle.click();
    await fixture.whenStable();

    expect(TestBed.inject(PlayroomStateService).backgroundGrain()).toBe(true);
    expect(readCache().backgroundGrain).toBe(true);
    expect(root.querySelector('.appearance-toggle')?.textContent?.trim()).toBe('On');
  });

  it('restores a saved preference with background grain turned off', async () => {
    updateCache({ backgroundGrain: false });
    const fixture = TestBed.createComponent(GeneralSettingsComponent);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('#background-grain').checked).toBe(false);
    expect(fixture.componentInstance.state.backgroundGrain()).toBe(false);
  });

  it('keeps all local path controls usable even when Acloud is missing', async () => {
    const fixture = TestBed.createComponent(ToolsSettingsComponent);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('app-acloud-binary')).not.toBeNull();
    expect(root.querySelector('app-tailscale-binary')).not.toBeNull();
    expect(root.querySelector('app-t3-code-path')).not.toBeNull();
    expect(root.querySelector('a[href="/setup"]')?.textContent).toContain('Run setup again');
  });

  it('defaults AME Robot to on and saves both switch states', async () => {
    const fixture = TestBed.createComponent(GeneralSettingsComponent);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const toggle = root.querySelector<HTMLInputElement>('#ame-robot')!;
    expect(root.querySelector('label[for="ame-robot"]')?.textContent).toBe('AME Robot');
    expect(toggle.checked).toBe(true);

    for (const enabled of [false, true]) {
      toggle.click();
      await fixture.whenStable();
      expect(fixture.componentInstance.state.ameRobot()).toBe(enabled);
      expect(readCache().ameRobot).toBe(enabled);
      expect(toggle.checked).toBe(enabled);
      expect(toggle.closest('.appearance-toggle')?.textContent?.trim()).toBe(
        enabled ? 'On' : 'Off',
      );
    }
  });

  it('restores a saved preference with AME Robot turned off', async () => {
    updateCache({ ameRobot: false });
    const fixture = TestBed.createComponent(GeneralSettingsComponent);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('#ame-robot').checked).toBe(false);
    expect(fixture.componentInstance.state.ameRobot()).toBe(false);
  });

  it('no longer offers a preferred action for room cards', async () => {
    const fixture = TestBed.createComponent(GeneralSettingsComponent);
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('#preferred-action')).toBeNull();
    expect(fixture.nativeElement.querySelector('.room-card-settings')).toBeNull();
  });
});
