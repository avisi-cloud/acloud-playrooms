import { TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { ToastService } from '../../../../core/services/toast';
import { wailsApi } from '../../../../core/services/wails-api';
import { RELEASE_STAGE } from '../../../../shared/data';
import { AboutSettingsComponent } from './about';

async function render(): Promise<HTMLElement> {
  const fixture = TestBed.createComponent(AboutSettingsComponent);
  await fixture.whenStable();
  return fixture.nativeElement;
}

describe('About settings', () => {
  beforeEach(() => {
    vi.spyOn(wailsApi, 'getAppVersion').mockResolvedValue('1.2.3');
    TestBed.configureTestingModule({
      imports: [AboutSettingsComponent],
      providers: [MessageService],
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it('shows the app version and leaves missing installation details unknown', async () => {
    const about = await render();
    const details = Array.from(about.querySelectorAll('dd'), (entry) => entry.textContent?.trim());
    expect(details).toEqual(['1.2.3', 'Not reported', 'Not reported', RELEASE_STAGE.label]);
    expect(about.textContent).toContain(RELEASE_STAGE.explanation);
  });

  it('leaves the app version unknown when the read fails', async () => {
    vi.mocked(wailsApi.getAppVersion).mockRejectedValue(new Error('version unavailable'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const about = await render();
    expect(about.querySelector('dd')?.textContent?.trim()).toBe('Not reported');
  });

  it('opens GitHub in the default browser', async () => {
    const openUrl = vi.spyOn(wailsApi, 'openUrlInDefaultBrowser').mockResolvedValue();
    const about = await render();
    about.querySelector<HTMLAnchorElement>('.feedback-link')!.click();
    expect(openUrl).toHaveBeenCalledWith(RELEASE_STAGE.feedbackUrl);
  });

  it('reports a failure to open GitHub', async () => {
    const failure = new Error('no browser');
    vi.spyOn(wailsApi, 'openUrlInDefaultBrowser').mockRejectedValue(failure);
    const reportFailure = vi.spyOn(TestBed.inject(ToastService), 'failure');
    const about = await render();
    about.querySelector<HTMLAnchorElement>('.feedback-link')!.click();
    await vi.waitFor(() =>
      expect(reportFailure).toHaveBeenCalledWith('Could not open GitHub', failure),
    );
  });
});
