import { TestBed } from '@angular/core/testing';
import { ToastService } from '../../../../core/services/toast';
import { wailsApi } from '../../../../core/services/wails-api';
import { GeneralSettingsComponent } from './general';

describe('Open at login setting', () => {
  const notify = { failure: vi.fn() };

  async function render() {
    const fixture = TestBed.createComponent(GeneralSettingsComponent);
    await fixture.whenStable();
    return fixture;
  }

  beforeEach(() => {
    notify.failure.mockClear();
    vi.spyOn(wailsApi, 'getOpenAtLogin').mockResolvedValue(true);
    vi.spyOn(wailsApi, 'setKeepRunningInMenuBar').mockResolvedValue();
    vi.spyOn(wailsApi, 'setMenuBarRooms').mockResolvedValue();
    TestBed.configureTestingModule({
      imports: [GeneralSettingsComponent],
      providers: [{ provide: ToastService, useValue: notify }],
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it('shows the state macOS reports when the page opens', async () => {
    const fixture = await render();
    const input = fixture.nativeElement.querySelector('#open-at-login') as HTMLInputElement;
    expect(fixture.componentInstance.openAtLogin()).toBe(true);
    expect(input.checked).toBe(true);
    expect(input.disabled).toBe(false);
    expect(fixture.nativeElement.textContent).toContain(
      'Starts Acloud Playrooms in the menu bar when you log in.',
    );
  });

  it('turns it on and reads the state back from macOS', async () => {
    vi.mocked(wailsApi.getOpenAtLogin).mockResolvedValue(false);
    const set = vi.spyOn(wailsApi, 'setOpenAtLogin').mockResolvedValue();
    const component = (await render()).componentInstance;
    vi.mocked(wailsApi.getOpenAtLogin).mockResolvedValue(true);
    await component.setOpenAtLogin(true);
    expect(set).toHaveBeenCalledWith(true);
    expect(wailsApi.getOpenAtLogin).toHaveBeenCalledTimes(2);
    expect(component.openAtLogin()).toBe(true);
    expect(component.savingOpenAtLogin()).toBe(false);
    expect(notify.failure).not.toHaveBeenCalled();
  });

  it('reports a failure and keeps the real state', async () => {
    const error = new Error('launchctl failed');
    vi.spyOn(wailsApi, 'setOpenAtLogin').mockRejectedValue(error);
    const component = (await render()).componentInstance;
    await component.setOpenAtLogin(false);
    expect(notify.failure).toHaveBeenCalledWith('Could not turn off Open at login', error);
    expect(component.openAtLogin()).toBe(true);
    expect(component.savingOpenAtLogin()).toBe(false);
  });

  it('leaves the state unknown and the switch disabled when macOS cannot be read', async () => {
    const error = new Error('open at login is unavailable');
    vi.mocked(wailsApi.getOpenAtLogin).mockRejectedValue(error);
    const fixture = await render();
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('#open-at-login') as HTMLInputElement;
    expect(notify.failure).toHaveBeenCalledWith('Could not read Open at login', error);
    expect(fixture.componentInstance.openAtLoginLabel()).toBe('Not reported');
    expect(input.disabled).toBe(true);
  });
});
