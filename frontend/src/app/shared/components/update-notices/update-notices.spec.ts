import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { IdleStopNotice, IdleStopWarningService } from '../../../core/services/idle-stop-warning';
import { UpdatesService } from '../../../core/services/updates';
import { wailsApi } from '../../../core/services/wails-api';
import { updateCache } from '../../utils/cache';
import { UpdateNoticesComponent } from './update-notices';

describe('UpdateNoticesComponent', () => {
  const reminders = signal<IdleStopNotice[]>([]);
  beforeEach(() => {
    localStorage.clear();
    reminders.set([]);
    TestBed.configureTestingModule({
      providers: [{ provide: IdleStopWarningService, useValue: { notices: reminders } }],
    });
    vi.spyOn(wailsApi, 'getAppVersion').mockResolvedValue('1.0.0');
    vi.spyOn(wailsApi, 'checkUpdates').mockResolvedValue({
      AppVersion: '1.1.0',
      AcloudVersion: '0.41.0',
      AcloudChannel: 'stable',
    });
    vi.spyOn(wailsApi, 'openUrlInDefaultBrowser').mockResolvedValue();
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  async function renderNotices(placement: 'sidebar' | 'strip' | 'page' = 'sidebar') {
    const fixture = TestBed.createComponent(UpdateNoticesComponent);
    fixture.componentRef.setInput('placement', placement);
    await TestBed.inject(UpdatesService).start();
    fixture.detectChanges();
    return fixture;
  }

  async function openDetails(fixture: Awaited<ReturnType<typeof renderNotices>>) {
    fixture.nativeElement.querySelector('button').click();
    fixture.detectChanges();
    await fixture.whenStable();
    return document.querySelector('.update-details') as HTMLElement;
  }

  it('keeps updates behind one sidebar entry, opens details, copies and dismisses each update', async () => {
    const fixture = await renderNotices();
    expect(fixture.nativeElement.textContent).toContain('Update 1.1.0 available');
    expect(fixture.nativeElement.querySelector('section')).toBeNull();
    const details = await openDetails(fixture);
    expect(details.textContent).toContain('Version 1.1.0 is available');
    expect(details.textContent).toContain('according to Homebrew');
    const app = details.querySelector('section')!;
    const buttons = () => Array.from(app.querySelectorAll('button'));
    buttons()
      .find((button) => button.textContent?.includes('Copy upgrade command'))!
      .click();
    await fixture.whenStable();
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      'brew upgrade --cask acloud-playrooms',
    );
    expect(app.textContent).toContain('Copied');
    const link = app.querySelector('a')!;
    expect(link.href).toBe('https://github.com/avisi-cloud/acloud-playrooms/releases/tag/v1.1.0');
    link.click();
    expect(wailsApi.openUrlInDefaultBrowser).toHaveBeenCalledWith(link.href);
    buttons()
      .find((button) => button.textContent?.includes('Dismiss'))!
      .click();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('acloud 0.41.0 available');
    expect(details.querySelectorAll('section')).toHaveLength(1);
    Array.from(details.querySelectorAll('button'))
      .find((button) => button.textContent?.includes('Dismiss'))!
      .click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.sidebar-update')).toBeNull();
  });

  it('is an icon with a dot and an accessible name in the collapsed strip, with the same details', async () => {
    const fixture = await renderNotices('strip');
    const button = fixture.nativeElement.querySelector('button.strip-update') as HTMLButtonElement;
    expect(button.getAttribute('aria-label')).toBe('Update 1.1.0 available');
    expect(button.textContent?.trim()).toBe('');
    expect(fixture.nativeElement.querySelector('.sidebar-update')).toBeNull();
    const details = await openDetails(fixture);
    expect(details.textContent).toContain('Version 1.1.0 is available');
  });

  it('draws nothing in the strip while there is no update', async () => {
    vi.mocked(wailsApi.checkUpdates).mockResolvedValue({
      AppVersion: '',
      AcloudVersion: '',
      AcloudChannel: 'stable',
    });
    const fixture = await renderNotices('strip');
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
  });

  it('shows the beta channel in the notice and how to switch, without a way to run it', async () => {
    vi.mocked(wailsApi.checkUpdates).mockResolvedValue({
      AppVersion: '',
      AcloudVersion: '0.42.0-beta.2',
      AcloudChannel: 'beta',
    });
    const fixture = await renderNotices();
    expect(fixture.nativeElement.textContent).toContain('acloud-beta 0.42.0-beta.2 available');
    const details = await openDetails(fixture);
    const notice = details.querySelector('section')!;
    expect(notice.textContent).toContain('acloud-beta 0.42.0-beta.2 is available');
    expect(notice.querySelector('summary')?.textContent).toContain('How to switch to stable');
    const codes = Array.from(notice.querySelectorAll('code')).map((code) => code.textContent);
    expect(codes).toEqual([
      'brew upgrade --cask avisi-cloud/tools/acloud-beta',
      'brew uninstall --cask acloud-beta && brew install --cask avisi-cloud/tools/acloud',
    ]);
    expect(
      Array.from(notice.querySelectorAll('button')).map((button) => button.textContent),
    ).toEqual([
      expect.stringContaining('Copy upgrade command'),
      expect.stringContaining('Dismiss'),
    ]);
  });

  it("shows only What's new at page level and defers it while a playroom reminder is visible", async () => {
    updateCache({ lastSeenAppVersion: '0.9.0' });
    const fixture = await renderNotices('page');
    expect(fixture.nativeElement.querySelectorAll('section')).toHaveLength(1);
    expect(fixture.nativeElement.textContent).toContain("What's new in 1.0.0");
    expect(fixture.nativeElement.textContent).not.toContain('brew upgrade');
    reminders.set([{ id: 'reminder' } as IdleStopNotice]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('section')).toBeNull();
    reminders.set([]);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('button').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('section')).toBeNull();
  });

  it('leaves the command selectable when the clipboard fails', async () => {
    vi.mocked(navigator.clipboard.writeText).mockRejectedValue(new Error('clipboard unavailable'));
    const fixture = await renderNotices();
    const details = await openDetails(fixture);
    await fixture.componentInstance.copyCommand(
      TestBed.inject(UpdatesService).availableUpdates()[0],
    );
    fixture.detectChanges();
    expect(details.querySelector('[role="alert"]')?.textContent).toContain('Select the text above');
    expect(details.querySelector('code')?.textContent).toBe('brew upgrade --cask acloud-playrooms');
  });

  it('shows a recovery message when the browser cannot open', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.mocked(wailsApi.openUrlInDefaultBrowser).mockRejectedValue(new Error('browser unavailable'));
    const fixture = await renderNotices();
    const details = await openDetails(fixture);
    await fixture.componentInstance.openReleaseNotes(
      new Event('click'),
      TestBed.inject(UpdatesService).availableUpdates()[0],
    );
    fixture.detectChanges();
    expect(details.querySelector('[role="alert"]')?.textContent).toContain('Copy the link address');
  });
});
